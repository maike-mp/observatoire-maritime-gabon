# -*- coding: utf-8 -*-
"""
Connecteur WebSocket Temps Réel AISStream.io + Flux Boursiers Live (Brent / USD-XAF)
Observatoire Numérique du Gabon — Mission N°2
Écoute en continu wss://stream.aisstream.io/v0/stream sur la Zone Économique Exclusive du Gabon
(Estuaire du Komo / Owendo, Port-Gentil / Cap Lopez, Gamba, Mayumba & Golfe de Guinée)
et synchronise en simultané la base de données Django (AISVesselCall).
"""

import asyncio
import json
import math
import os
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, Optional

import requests
import websockets

# Lecture automatique de la clé API depuis .env ou les variables d'environnement
def load_env_file() -> Dict[str, str]:
    env_vars: Dict[str, str] = {}
    env_path = Path(__file__).resolve().parent.parent.parent / ".env"
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env_vars[k.strip()] = v.strip().strip('"').strip("'")
    return env_vars


def get_aisstream_api_key() -> str:
    env_vars = load_env_file()
    return os.environ.get("AISSTREAM_API_KEY") or env_vars.get("AISSTREAM_API_KEY", "")


# État global partagé en mémoire du connecteur AISStream WebSocket
AIS_LIVE_STREAM_STATE: Dict[str, Any] = {
    "worker_started": False,
    "ws_connected": False,
    "api_key_configured": False,
    "messages_received_count": 0,
    "live_vessels_updated_count": 0,
    "last_message_utc": None,
    "last_vessel_name": None,
    "last_vessel_mmsi": None,
    "connection_status": "En attente de connexion WebSocket AISStream.io",
    "brent_live_usd": None,
    "last_brent_fetch_ts": 0.0,
}

# Table de décodage du pavillon à partir du MID (3 premiers chiffres du MMSI)
MID_TO_FLAG: Dict[str, str] = {
    "627": "Gabon",
    "636": "Liberia",
    "538": "Marshall Islands",
    "351": "Panama",
    "352": "Panama",
    "353": "Panama",
    "354": "Panama",
    "355": "Panama",
    "356": "Panama",
    "357": "Panama",
    "370": "Panama",
    "371": "Panama",
    "372": "Panama",
    "563": "Singapour",
    "564": "Singapour",
    "565": "Singapour",
    "566": "Singapour",
    "248": "Malte",
    "249": "Malte",
    "256": "Malte",
    "311": "Bahamas",
    "477": "Hong Kong (Chine)",
    "412": "Chine",
    "413": "Chine",
    "226": "France",
    "227": "France",
    "228": "France",
    "209": "Chypre",
    "210": "Chypre",
    "212": "Chypre",
    "244": "Pays-Bas",
    "245": "Pays-Bas",
    "246": "Pays-Bas",
    "257": "Norvège",
    "258": "Norvège",
    "259": "Norvège",
    "657": "Nigeria",
    "613": "Cameroun",
    "615": "Congo",
}


def infer_flag_from_mmsi(mmsi: str) -> str:
    if len(mmsi) >= 3:
        return MID_TO_FLAG.get(mmsi[:3], f"International (MID {mmsi[:3]})")
    return "International"


def infer_vessel_type_from_ais_code(ais_type_code: int, name: str) -> str:
    upper_name = name.upper()
    if "KPS" in upper_name or "POWERSHIP" in upper_name or "SULTAN" in upper_name or "KORAY" in upper_name:
        return "Centrale Flottante (Powership Karpowership)"
    if 80 <= ais_type_code <= 89 or any(k in upper_name for k in ("MT ", "TANKER", "LNG", "LPG", "SPIRIT", "CRUDE")):
        return "Pétrolier (Crude Oil Tanker)"
    if any(k in upper_name for k in ("CMA CGM", "MSC ", "MAERSK", "COSCO", "CONTAINER", "TRADER", "EXPRESS")):
        return "Porte-conteneurs (Container Ship)"
    if 30 <= ais_type_code <= 59 or any(k in upper_name for k in ("BOURBON", "PSV", "AHTS", "TUG", "REMORQUEUR", "SURF", "PESCHAUD")):
        return "Ravitailleur Offshore (PSV/AHTS)"
    if 70 <= ais_type_code <= 79:
        return "Minéralier (Bulk Carrier)"
    return "Minéralier (Bulk Carrier)"


def infer_nav_status_label(nav_code: Optional[int], speed_knots: float) -> str:
    if nav_code == 5 or speed_knots < 0.2:
        return "À quai - En chargement"
    if nav_code == 1 or speed_knots < 1.2:
        return "Au mouillage (Rade)"
    return "En approche (Chenal)"


def fetch_live_brent_crude_price(default_brent: float = 77.5) -> float:
    """
    Récupère en temps réel le cours mondial du baril de Pétrole Brent (BZ=F)
    via le flux public Yahoo Finance (actualisé toutes les 60 secondes).
    """
    now = time.time()
    if (
        now - AIS_LIVE_STREAM_STATE["last_brent_fetch_ts"] < 60
        and AIS_LIVE_STREAM_STATE["brent_live_usd"] is not None
    ):
        return float(AIS_LIVE_STREAM_STATE["brent_live_usd"])

    AIS_LIVE_STREAM_STATE["last_brent_fetch_ts"] = now
    try:
        headers = {"User-Agent": "Mozilla/5.0 (ObservatoireNumeriqueGabon/2.0)"}
        url = "https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?interval=1m&range=1d"
        resp = requests.get(url, headers=headers, timeout=2.2)
        if resp.status_code == 200:
            data = resp.json()
            meta = data.get("chart", {}).get("result", [{}])[0].get("meta", {})
            price = meta.get("regularMarketPrice")
            if price and float(price) > 20.0:
                AIS_LIVE_STREAM_STATE["brent_live_usd"] = round(float(price), 2)
                return float(AIS_LIVE_STREAM_STATE["brent_live_usd"])
    except Exception:
        pass

    if AIS_LIVE_STREAM_STATE["brent_live_usd"] is None:
        AIS_LIVE_STREAM_STATE["brent_live_usd"] = default_brent
    return float(AIS_LIVE_STREAM_STATE["brent_live_usd"])


def upsert_live_ais_message_to_db(msg: Dict[str, Any]) -> None:
    """
    Traite un paquet JSON reçu en direct de wss://stream.aisstream.io/v0/stream
    et met à jour en simultané la table AISVesselCall de Django.
    """
    from .models import AISVesselCall

    meta = msg.get("MetaData", {})
    mmsi_raw = meta.get("MMSI")
    if not mmsi_raw:
        return

    mmsi = str(mmsi_raw).strip()
    ship_name = (meta.get("ShipName") or "").strip() or f"NAVIRE AIS {mmsi}"
    lat = meta.get("latitude")
    lon = meta.get("longitude")
    if lat is None or lon is None:
        return

    lat = round(float(lat), 5)
    lon = round(float(lon), 5)

    msg_type = msg.get("MessageType", "")
    body = msg.get("Message", {}).get(msg_type, {})

    existing = AISVesselCall.objects.filter(mmsi=mmsi).first()

    # Détermination du Hub Gabonais selon la latitude (Nord = Owendo/Estuaire Komo, Sud = Port-Gentil/Cap Lopez)
    hub = "Owendo" if lat >= -0.15 else "Port-Gentil"
    terminal_id = (
        existing.terminal_id
        if existing
        else ("OWD-RADE" if hub == "Owendo" else "POG-CAPLOPEZ")
    )

    speed_knots = existing.speed_knots if existing else 0.0
    heading_deg = existing.heading_deg if existing else 90
    status_ais = existing.status_ais if existing else "Au mouillage (Rade)"

    if msg_type in ("PositionReport", "StandardClassBPositionReport"):
        sog = body.get("Sog")
        if sog is not None:
            speed_knots = round(float(sog), 1)
        true_hdg = body.get("TrueHeading")
        cog = body.get("Cog")
        if true_hdg is not None and int(true_hdg) != 511:
            heading_deg = int(true_hdg) % 360
        elif cog is not None:
            heading_deg = int(round(float(cog))) % 360
        nav_status = body.get("NavigationalStatus")
        status_ais = infer_nav_status_label(nav_status, speed_knots)

    imo = existing.imo if existing else str(body.get("ImoNumber") or "9800000")
    vessel_type = (
        existing.vessel_type
        if existing
        else infer_vessel_type_from_ais_code(int(body.get("Type") or 70), ship_name)
    )
    length_m = existing.length_m if existing else 199.0
    beam_m = existing.beam_m if existing else 32.2
    draft_dep = existing.draft_departure_m if existing else 11.5
    draft_arr = existing.draft_arrival_m if existing else 6.2
    destination = existing.destination if existing else "Export International (AIS Live)"

    if msg_type == "ShipStaticData":
        if body.get("ImoNumber"):
            imo = str(body["ImoNumber"])
        if body.get("Type"):
            vessel_type = infer_vessel_type_from_ais_code(int(body["Type"]), ship_name)
        dim = body.get("Dimension") or {}
        dim_a = float(dim.get("A") or 0)
        dim_b = float(dim.get("B") or 0)
        dim_c = float(dim.get("C") or 0)
        dim_d = float(dim.get("D") or 0)
        if (dim_a + dim_b) >= 25.0:
            length_m = round(dim_a + dim_b, 1)
        if (dim_c + dim_d) >= 6.0:
            beam_m = round(dim_c + dim_d, 1)
        static_draught = body.get("MaximumStaticDraught")
        if static_draught and float(static_draught) > 2.0:
            draft_dep = round(float(static_draught), 2)
            draft_arr = round(max(3.5, draft_dep * 0.58), 2)
        dest_raw = (body.get("Destination") or "").strip()
        if dest_raw:
            destination = dest_raw

    # Recalcul hydrostatique ΔDraft × TPC sur les dimensions réelles du navire AIS
    c_wp_map = {
        "Minéralier (Bulk Carrier)": 0.86,
        "Pétrolier (Crude Oil Tanker)": 0.88,
        "Porte-conteneurs (Container Ship)": 0.76,
        "Ravitailleur Offshore (PSV/AHTS)": 0.79,
        "Centrale Flottante (Powership Karpowership)": 0.85,
    }
    c_wp = c_wp_map.get(vessel_type, 0.84)
    water_rho = 1.018 if hub == "Owendo" else 1.025
    tpc = round((length_m * beam_m * c_wp * water_rho) / 100.0, 2)
    delta_draft = round(max(0.5, draft_dep - draft_arr), 2)
    gross_tonnes = (delta_draft * 100.0) * tpc * (water_rho / 1.025)
    net_cargo_tonnes = round(gross_tonnes * 0.965, 0)

    # Valorisation de la cargaison au cours en direct
    brent_live = AIS_LIVE_STREAM_STATE.get("brent_live_usd") or 77.5
    if "Pétrolier" in vessel_type:
        unit_usd = (brent_live - 1.1) * 7.42
        cargo_subtype = "Pétrole Brut & Hydrocarbures (AIS Temps Réel)"
    elif "Minéralier" in vessel_type:
        unit_usd = 222.0
        cargo_subtype = "Minerai de Manganèse 44% Mn (AIS Temps Réel)"
    elif "Porte-conteneurs" in vessel_type:
        unit_usd = 980.0
        cargo_subtype = "Conteneurs & Bois Transformé ZES Nkok (AIS Temps Réel)"
    elif "Karpowership" in vessel_type:
        unit_usd = 450.0
        cargo_subtype = "Centrale Électrique Flottante SEEG (AIS Temps Réel)"
    else:
        unit_usd = 420.0
        cargo_subtype = "Logistique & Support Offshore (AIS Temps Réel)"

    if existing and existing.cargo_subtype:
        cargo_subtype = existing.cargo_subtype

    cargo_val_musd = round((net_cargo_tonnes * unit_usd) / 1e6, 2)
    cargo_val_bn_xaf = round((cargo_val_musd * 1e6 * 605.0) / 1e9, 2)

    dest_region = existing.destination_region if existing else "Chine"
    dest_up = destination.upper()
    if any(k in dest_up for k in ("EUR", "ROTTERDAM", "HAVRE", "ANTWERP", "ANVERS", "FRANCE", "SPAIN")):
        dest_region = "Europe"
    elif any(k in dest_up for k in ("IND", "MUNDRA", "VIZAG", "HALDIA")):
        dest_region = "Inde"
    elif any(k in dest_up for k in ("GABON", "OWENDO", "LIBREVILLE", "GENTIL", "LOPEZ", "DOUALA", "POINTE", "LOME", "AFR")):
        dest_region = "Afrique"

    AISVesselCall.objects.update_or_create(
        mmsi=mmsi,
        defaults={
            "imo": imo,
            "vessel_name": ship_name,
            "flag": existing.flag if existing else infer_flag_from_mmsi(mmsi),
            "vessel_type": vessel_type,
            "status_ais": status_ais,
            "hub": hub,
            "terminal_id": terminal_id,
            "cargo_subtype": cargo_subtype,
            "destination": destination,
            "destination_region": dest_region,
            "length_m": length_m,
            "beam_m": beam_m,
            "dwt_tonnes": existing.dwt_tonnes if existing else round(net_cargo_tonnes * 1.35, 0),
            "draft_arrival_m": draft_arr,
            "draft_departure_m": draft_dep,
            "delta_draft_m": delta_draft,
            "tpc_tonnes_per_cm": tpc,
            "estimated_cargo_tonnes": net_cargo_tonnes,
            "cargo_value_musd": cargo_val_musd,
            "cargo_value_bn_xaf": cargo_val_bn_xaf,
            "wait_hours": existing.wait_hours if existing else 16.0,
            "berth_hours": existing.berth_hours if existing else 28.0,
            "speed_knots": speed_knots,
            "heading_deg": heading_deg,
            "lat": lat,
            "lon": lon,
        },
    )

    AIS_LIVE_STREAM_STATE["messages_received_count"] += 1
    AIS_LIVE_STREAM_STATE["live_vessels_updated_count"] = AISVesselCall.objects.count()
    AIS_LIVE_STREAM_STATE["last_message_utc"] = datetime.now(timezone.utc).strftime(
        "%H:%M:%S UTC"
    )
    AIS_LIVE_STREAM_STATE["last_vessel_name"] = ship_name
    AIS_LIVE_STREAM_STATE["last_vessel_mmsi"] = mmsi


async def _aisstream_websocket_loop(api_key: str) -> None:
    """
    Boucle asynchrone permanente connectée à wss://stream.aisstream.io/v0/stream
    avec reconnexion automatique.
    Couvre la façade maritime du Gabon et le Golfe de Guinée adjacent.
    """
    url = "wss://stream.aisstream.io/v0/stream"
    subscription_payload = {
        "APIKey": api_key,
        "BoundingBoxes": [
            # Façade maritime du Gabon (Estuaire du Komo / Owendo, Cap Lopez / Port-Gentil, Gamba, Mayumba) & Golfe de Guinée
            [[-5.0, 5.5], [3.5, 11.5]],
        ],
        "FilterMessageTypes": [
            "PositionReport",
            "ShipStaticData",
            "StandardClassBPositionReport",
        ],
    }

    while True:
        try:
            AIS_LIVE_STREAM_STATE["connection_status"] = (
                "Connexion au flux WebSocket AISStream.io (Gabon / Golfe de Guinée)..."
            )
            async with websockets.connect(url, ping_interval=20, ping_timeout=20) as ws:
                await ws.send(json.dumps(subscription_payload))
                AIS_LIVE_STREAM_STATE["ws_connected"] = True
                AIS_LIVE_STREAM_STATE["connection_status"] = (
                    "Connecté en direct à wss://stream.aisstream.io/v0/stream (AIS Gabon Temps Réel)"
                )

                async for raw_msg in ws:
                    try:
                        data = json.loads(raw_msg)
                        if "error" in data or "Error" in data:
                            AIS_LIVE_STREAM_STATE["connection_status"] = (
                                f"Erreur AISStream : {data.get('error') or data.get('Error')}"
                            )
                            continue
                        await asyncio.to_thread(upsert_live_ais_message_to_db, data)
                    except Exception:
                        continue
        except Exception as exc:
            AIS_LIVE_STREAM_STATE["ws_connected"] = False
            AIS_LIVE_STREAM_STATE["connection_status"] = (
                f"Reconnexion WebSocket AISStream en cours ({type(exc).__name__})..."
            )
            await asyncio.sleep(5)


def start_aisstream_background_worker() -> Dict[str, Any]:
    """
    Démarre une seule fois le thread démon WebSocket AISStream.io au sein du processus Django.
    """
    api_key = get_aisstream_api_key()
    AIS_LIVE_STREAM_STATE["api_key_configured"] = bool(
        api_key and api_key != "votre_cle_aisstream_io_ici"
    )

    if not AIS_LIVE_STREAM_STATE["api_key_configured"]:
        AIS_LIVE_STREAM_STATE["connection_status"] = "Clé AISSTREAM_API_KEY absente de .env"
        return AIS_LIVE_STREAM_STATE

    if AIS_LIVE_STREAM_STATE["worker_started"]:
        return AIS_LIVE_STREAM_STATE

    AIS_LIVE_STREAM_STATE["worker_started"] = True

    def _thread_target():
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        loop.run_until_complete(_aisstream_websocket_loop(api_key))

    thread = threading.Thread(target=_thread_target, name="AISStreamGabonWorker", daemon=True)
    thread.start()
    return AIS_LIVE_STREAM_STATE
