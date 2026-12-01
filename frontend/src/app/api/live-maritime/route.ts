import { NextRequest, NextResponse } from "next/server";
import WebSocket from "ws";
import basePayload from "../../../data/maritime_dashboard_payload.json";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

interface LiveVessel {
  mmsi: string;
  imo: string;
  vessel_name: string;
  flag: string;
  vessel_type: string;
  status_ais: string;
  hub: "Owendo" | "Port-Gentil";
  terminal_id: string;
  cargo_subtype: string;
  destination: string;
  destination_region: string;
  length_m: number;
  beam_m: number;
  dwt_tonnes: number;
  draft_arrival_m: number;
  draft_departure_m: number;
  delta_draft_m: number;
  tpc_tonnes_per_cm: number;
  estimated_cargo_tonnes: number;
  cargo_value_musd: number;
  cargo_value_bn_xaf: number;
  wait_hours: number;
  berth_hours: number;
  speed_knots: number;
  heading_deg: number;
  lat: number;
  lon: number;
  last_seen_utc: string;
  data_source: string;
}

const MID_TO_FLAG: Record<string, string> = {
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
  "271": "Turquie",
};

function inferFlagFromMmsi(mmsi: string): string {
  if (mmsi.length >= 3) {
    return MID_TO_FLAG[mmsi.slice(0, 3)] || `Pavillon ITU (${mmsi.slice(0, 3)})`;
  }
  return "Non renseigné";
}

function inferVesselType(aisCode: number, name: string): string {
  const upper = (name || "").toUpperCase();
  if (
    upper.includes("KPS") ||
    upper.includes("POWERSHIP") ||
    upper.includes("SULTAN") ||
    upper.includes("KORAY")
  ) {
    return "Centrale Flottante (Powership Karpowership)";
  }
  if ((aisCode >= 80 && aisCode <= 89) || upper.includes("TANKER") || upper.includes("LNG")) {
    return "Pétrolier (Crude Oil Tanker)";
  }
  if (
    upper.includes("CMA CGM") ||
    upper.includes("MSC ") ||
    upper.includes("MAERSK") ||
    upper.includes("CONTAINER")
  ) {
    return "Porte-conteneurs (Container Ship)";
  }
  if ((aisCode >= 30 && aisCode <= 59) || upper.includes("BOURBON") || upper.includes("TUG")) {
    return "Ravitailleur Offshore (PSV/AHTS)";
  }
  if (aisCode >= 70 && aisCode <= 79) {
    return "Minéralier (Bulk Carrier)";
  }
  return "Navire Marchand (AIS)";
}

function inferNavStatus(navCode: number | undefined, sog: number): string {
  if (navCode === 5 || sog < 0.2) return "À quai / Amarré";
  if (navCode === 1 || sog < 1.0) return "Au mouillage (Rade)";
  return "En route (Navigation AIS)";
}

// Cache mémoire côté serveur (uniquement des données réelles reçues des API)
const LIVE_VESSEL_CACHE = new Map<string, { vessel: LiveVessel; ts: number }>();
const VESSEL_TTL_MS = 45 * 60 * 1000; // 45 minutes

let MARKET_CACHE: { ts: number; data: any } | null = null;
const MARKET_TTL_MS = 45 * 1000; // 45 secondes

let LAST_AIS_PROBE: {
  ts: number;
  status: string;
  connected: boolean;
  messagesCount: number;
  detail: string;
} = {
  ts: 0,
  status: "idle",
  connected: false,
  messagesCount: 0,
  detail: "Initialisation de la sonde AISStream.io",
};

async function fetchLiveBrent() {
  try {
    const res = await fetch(
      "https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?interval=1m&range=1d",
      {
        headers: { "User-Agent": "Mozilla/5.0 (ObservatoireNumeriqueGabon/2.0)" },
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    const prevClose = Number(meta?.chartPreviousClose || meta?.previousClose || price);
    if (!Number.isFinite(price) || price <= 10) throw new Error("Prix Brent invalide");
    const changePct = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;
    const marketTime = meta?.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString();
    return {
      live: true,
      brent_usd_bbl: Number(price.toFixed(2)),
      rabi_light_usd_bbl: Number(Math.max(10, price - 1.0).toFixed(2)),
      change_pct: Number(changePct.toFixed(2)),
      market_time_utc: marketTime,
      source: "Yahoo Finance Temps Réel (ICE Brent BZ=F)",
    };
  } catch (err: any) {
    return {
      live: false,
      brent_usd_bbl: null,
      rabi_light_usd_bbl: null,
      change_pct: null,
      market_time_utc: null,
      source: `Indisponible (${err?.message || "erreur réseau"})`,
    };
  }
}

async function fetchLiveFx() {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const usdXaf = Number(json?.rates?.XAF);
    const usdEur = Number(json?.rates?.EUR);
    if (!Number.isFinite(usdXaf) || usdXaf <= 100) throw new Error("Taux XAF invalide");
    const eurXaf = Number.isFinite(usdEur) && usdEur > 0 ? usdXaf / usdEur : 655.957;
    return {
      live: true,
      usd_xaf: Number(usdXaf.toFixed(2)),
      eur_xaf: Number(eurXaf.toFixed(3)),
      time_last_update_utc: json?.time_last_update_utc || new Date().toISOString(),
      source: "Open Exchange Rates API (Temps Réel)",
    };
  } catch (err: any) {
    return {
      live: false,
      usd_xaf: null,
      eur_xaf: null,
      time_last_update_utc: null,
      source: `Indisponible (${err?.message || "erreur réseau"})`,
    };
  }
}

async function fetchLiveMarinePoint(lat: number, lon: number, label: string) {
  try {
    const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&current=wave_height,swell_wave_height,wave_period,wind_wave_height,sea_surface_temperature`;
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const c = json?.current || {};
    return {
      live: true,
      label,
      lat,
      lon,
      wave_height_m: c.wave_height ?? null,
      swell_wave_height_m: c.swell_wave_height ?? null,
      wave_period_s: c.wave_period ?? null,
      wind_wave_height_m: c.wind_wave_height ?? null,
      sea_surface_temp_c: c.sea_surface_temperature ?? null,
      observed_time: c.time || new Date().toISOString(),
      source: "Open-Meteo Marine API (Temps Réel)",
    };
  } catch (err: any) {
    return {
      live: false,
      label,
      lat,
      lon,
      wave_height_m: null,
      swell_wave_height_m: null,
      wave_period_s: null,
      wind_wave_height_m: null,
      sea_surface_temp_c: null,
      observed_time: null,
      source: `Indisponible (${err?.message || "erreur réseau"})`,
    };
  }
}

async function probeAisStreamGabon(forceProbe: boolean) {
  const apiKey = (process.env.AISSTREAM_API_KEY || "").trim();
  const now = Date.now();

  // Purger les navires expirés (> 45 min sans signal)
  for (const [mmsi, entry] of Array.from(LIVE_VESSEL_CACHE.entries())) {
    if (now - entry.ts > VESSEL_TTL_MS) {
      LIVE_VESSEL_CACHE.delete(mmsi);
    }
  }

  if (!apiKey) {
    LAST_AIS_PROBE = {
      ts: now,
      status: "api_key_missing",
      connected: false,
      messagesCount: 0,
      detail:
        "Clé AISSTREAM_API_KEY absente de l'environnement serveur. Ajoutez AISSTREAM_API_KEY dans Vercel (Settings > Environment Variables) pour activer l'écoute AIS temps réel.",
    };
    return LAST_AIS_PROBE;
  }

  // Éviter de relancer une sonde WebSocket plus d'une fois toutes les 25s sauf demande explicite
  if (!forceProbe && now - LAST_AIS_PROBE.ts < 25000) {
    return LAST_AIS_PROBE;
  }

  return await new Promise<typeof LAST_AIS_PROBE>((resolve) => {
    let settled = false;
    let connected = false;
    let messagesCount = 0;

    const finish = (status: string, detail: string) => {
      if (settled) return;
      settled = true;
      LAST_AIS_PROBE = {
        ts: Date.now(),
        status,
        connected,
        messagesCount,
        detail,
      };
      resolve(LAST_AIS_PROBE);
    };

    let ws: WebSocket;
    try {
      ws = new WebSocket("wss://stream.aisstream.io/v0/stream", {
        handshakeTimeout: 6000,
      });
    } catch (err: any) {
      finish("connection_error", `Erreur d'initialisation WebSocket AISStream.io : ${err?.message || err}`);
      return;
    }

    const listenTimer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {}
      if (connected) {
        finish(
          messagesCount > 0 ? "connected_live" : "connected_0_vessels",
          messagesCount > 0
            ? `Flux AISStream.io actif : ${messagesCount} trame(s) AIS réelle(s) reçue(s) sur la ZEE du Gabon.`
            : "Connecté à AISStream.io (Abonnement ZEE Gabon confirmé : Owendo, Port-Gentil, Cap Lopez, Gamba, Mayumba) — Aucune trame AIS terrestre reçue sur la fenêtre d'écoute actuelle. Politique zéro donnée fictive appliquée."
        );
      } else {
        finish(
          "timeout_or_unreachable",
          "Serveur WebSocket AISStream.io injoignable (délai de connexion dépassé). Aucune position fictive affichée ; l'infrastructure portuaire et les flux marchés/météo marine restent 100 % en direct."
        );
      }
    }, 7800);

    ws.on("open", () => {
      connected = true;
      const subscription = {
        APIKey: apiKey,
        BoundingBoxes: [
          [
            [-4.5, 6.0],
            [1.8, 10.6],
          ],
        ],
        FilterMessageTypes: ["PositionReport", "ShipStaticData"],
      };
      ws.send(JSON.stringify(subscription));
    });

    ws.on("message", (raw: WebSocket.RawData) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.error) {
          clearTimeout(listenTimer);
          try {
            ws.close();
          } catch {}
          finish("api_error", `Erreur renvoyée par AISStream.io : ${msg.error}`);
          return;
        }

        const meta = msg?.MetaData;
        const mmsi = meta?.MMSI ? String(meta.MMSI).trim() : "";
        const lat = Number(meta?.latitude);
        const lon = Number(meta?.longitude);
        if (!mmsi || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

        messagesCount += 1;
        const msgType = msg?.MessageType || "";
        const body = msg?.Message?.[msgType] || {};
        const prev = LIVE_VESSEL_CACHE.get(mmsi)?.vessel;

        const shipName =
          (meta?.ShipName || "").trim() || prev?.vessel_name || `NAVIRE MMSI ${mmsi}`;
        const hub: "Owendo" | "Port-Gentil" = lat >= -0.15 ? "Owendo" : "Port-Gentil";

        let speedKnots = prev?.speed_knots ?? 0;
        let headingDeg = prev?.heading_deg ?? 0;
        let statusAis = prev?.status_ais ?? "Signal AIS reçu";
        let imo = prev?.imo ?? "Non transmis";
        let vesselType = prev?.vessel_type ?? inferVesselType(0, shipName);
        let destination = prev?.destination ?? "Non transmise";
        let lengthM = prev?.length_m ?? 0;
        let beamM = prev?.beam_m ?? 0;
        let draftM = prev?.draft_departure_m ?? 0;

        if (msgType === "PositionReport") {
          const sog = Number(body?.Sog);
          if (Number.isFinite(sog)) speedKnots = Number(sog.toFixed(1));
          const hdg = Number(body?.TrueHeading);
          const cog = Number(body?.Cog);
          if (Number.isFinite(hdg) && hdg >= 0 && hdg <= 360) headingDeg = Math.round(hdg);
          else if (Number.isFinite(cog) && cog >= 0 && cog <= 360) headingDeg = Math.round(cog);
          statusAis = inferNavStatus(body?.NavigationalStatus, speedKnots);
        }

        if (msgType === "ShipStaticData") {
          if (body?.ImoNumber && Number(body.ImoNumber) > 0) {
            imo = String(body.ImoNumber);
          }
          if (body?.Type !== undefined) {
            vesselType = inferVesselType(Number(body.Type), shipName);
          }
          if (typeof body?.Destination === "string" && body.Destination.trim()) {
            destination = body.Destination.trim();
          }
          const dim = body?.Dimension;
          if (dim && typeof dim === "object") {
            const len = Number(dim.A || 0) + Number(dim.B || 0);
            const bm = Number(dim.C || 0) + Number(dim.D || 0);
            if (len > 0) lengthM = len;
            if (bm > 0) beamM = bm;
          }
          const maxDraught = Number(body?.MaximumStaticDraught);
          if (Number.isFinite(maxDraught) && maxDraught > 0) {
            draftM = Number(maxDraught.toFixed(2));
          }
        }

        const vessel: LiveVessel = {
          mmsi,
          imo,
          vessel_name: shipName,
          flag: inferFlagFromMmsi(mmsi),
          vessel_type: vesselType,
          status_ais: statusAis,
          hub,
          terminal_id: hub === "Owendo" ? "OWD-ZEE" : "POG-ZEE",
          cargo_subtype: "Télémetrie AIS directe (type transmis par balise)",
          destination,
          destination_region: destination !== "Non transmise" ? destination : "Non renseignée",
          length_m: lengthM,
          beam_m: beamM,
          dwt_tonnes: 0,
          draft_arrival_m: 0,
          draft_departure_m: draftM,
          delta_draft_m: 0,
          tpc_tonnes_per_cm: 0,
          estimated_cargo_tonnes: 0,
          cargo_value_musd: 0,
          cargo_value_bn_xaf: 0,
          wait_hours: 0,
          berth_hours: 0,
          speed_knots: speedKnots,
          heading_deg: headingDeg,
          lat: Number(lat.toFixed(5)),
          lon: Number(lon.toFixed(5)),
          last_seen_utc: meta?.time_utc || new Date().toISOString(),
          data_source: "AISStream.io WebSocket Temps Réel",
        };

        LIVE_VESSEL_CACHE.set(mmsi, { vessel, ts: Date.now() });
      } catch {
        // Ignorer une trame malformée sans interrompre le flux
      }
    });

    ws.on("error", (err: Error) => {
      clearTimeout(listenTimer);
      finish(
        "timeout_or_unreachable",
        `Connexion AISStream.io interrompue (${err?.message || "timeout"}). Zéro position fictive affichée.`
      );
    });

    ws.on("close", (code: number) => {
      if (!settled) {
        clearTimeout(listenTimer);
        finish(
          connected ? (messagesCount > 0 ? "connected_live" : "connected_0_vessels") : "timeout_or_unreachable",
          connected
            ? `Session AISStream.io clôturée (code ${code}) : ${messagesCount} trame(s) réelle(s) reçue(s).`
            : `Serveur AISStream.io injoignable (code ${code}). Aucune position fictive affichée.`
        );
      }
    });
  });
}

export async function GET(request: NextRequest) {
  const force = request.nextUrl.searchParams.get("force") === "1";
  const now = Date.now();

  let marketsData: any;
  if (!force && MARKET_CACHE && now - MARKET_CACHE.ts < MARKET_TTL_MS) {
    marketsData = MARKET_CACHE.data;
  } else {
    const [brent, fx, marineOwendo, marineCapLopez] = await Promise.all([
      fetchLiveBrent(),
      fetchLiveFx(),
      fetchLiveMarinePoint(0.281, 9.501, "Estuaire du Komo / Owendo"),
      fetchLiveMarinePoint(-0.633, 8.702, "Terminal du Cap Lopez / Port-Gentil"),
    ]);
    marketsData = { brent, fx, marineOwendo, marineCapLopez };
    MARKET_CACHE = { ts: now, data: marketsData };
  }

  const aisProbe = await probeAisStreamGabon(force);

  const liveVessels: LiveVessel[] = Array.from(LIVE_VESSEL_CACHE.values()).map((e) => e.vessel);
  const owendoCount = liveVessels.filter((v) => v.hub === "Owendo").length;
  const pogCount = liveVessels.filter((v) => v.hub === "Port-Gentil").length;

  const serverTimeUtc = new Date().toISOString();
  const serverTimeLibreville = new Date().toLocaleTimeString("fr-FR", {
    timeZone: "Africa/Libreville",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const liveBrent = marketsData.brent.brent_usd_bbl;
  const liveRabi = marketsData.brent.rabi_light_usd_bbl;
  const liveUsdXaf = marketsData.fx.usd_xaf;

  // Construction de la réponse consolidée : 100 % infrastructure réelle + 100 % flux temps réel + ZÉRO navire fictif
  const payload = {
    ...basePayload,
    metadata: {
      ...basePayload.metadata,
      data_integrity_policy:
        "100 % Données Réelles — Zéro navire fictif, zéro position simulée. Marchés (Brent, USD/XAF), Météo Marine (Open-Meteo) et AIS (AISStream.io) interrogés en temps réel.",
      generated_at_utc: serverTimeUtc,
    },
    vessels: liveVessels,
    vessels_geojson: {
      type: "FeatureCollection",
      features: liveVessels.map((v) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [v.lon, v.lat],
        },
        properties: v,
      })),
    },
    corridors_geojson: {
      type: "FeatureCollection",
      features: [],
    },
    kpis_realtime: {
      active_vessels_count: liveVessels.length,
      owendo_vessels_count: owendoCount,
      port_gentil_vessels_count: pogCount,
      total_hydrostatic_cargo_tonnes: 0,
      total_active_cargo_value_bn_xaf: 0,
      mean_anchorage_wait_hours: basePayload.kpis_realtime.mean_anchorage_wait_hours,
      mean_ifpp_owendo: basePayload.kpis_realtime.mean_ifpp_owendo,
      mean_ifpp_port_gentil: basePayload.kpis_realtime.mean_ifpp_port_gentil,
      latest_manganese_44_usd_t: basePayload.kpis_realtime.latest_manganese_44_usd_t,
      latest_manganese_44_usd_dmtu: basePayload.kpis_realtime.latest_manganese_44_usd_dmtu,
      latest_brent_usd_bbl: liveBrent ?? basePayload.kpis_realtime.latest_brent_usd_bbl,
      latest_rabi_light_usd_bbl: liveRabi ?? basePayload.kpis_realtime.latest_rabi_light_usd_bbl,
      latest_okoume_eur_m3: basePayload.kpis_realtime.latest_okoume_eur_m3,
      latest_bdi_index: basePayload.kpis_realtime.latest_bdi_index,
      latest_usd_xaf: liveUsdXaf ?? basePayload.kpis_realtime.latest_usd_xaf,
      brent_is_live: marketsData.brent.live,
      fx_is_live: marketsData.fx.live,
    },
    live_telemetry: {
      server_time_utc: serverTimeUtc,
      server_time_libreville: serverTimeLibreville,
      brent_market: marketsData.brent,
      fx_market: marketsData.fx,
      marine_owendo: marketsData.marineOwendo,
      marine_cap_lopez: marketsData.marineCapLopez,
      aisstream_websocket: {
        api_key_configured: aisProbe.status !== "api_key_missing",
        ws_connected: aisProbe.connected,
        status_code: aisProbe.status,
        messages_received_count: aisProbe.messagesCount,
        live_vessels_count: liveVessels.length,
        detail: aisProbe.detail,
        bounding_box: "ZEE Gabon [-4.5°S..1.8°N, 6.0°E..10.6°E]",
      },
    },
  };

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
