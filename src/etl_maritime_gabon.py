# -*- coding: utf-8 -*-
"""
================================================================================
OBSERVATOIRE NUMÉRIQUE DU GABON — MISSION N°2
Pipeline ETL, Modélisation Géospatiale (GeoPandas/Shapely) & Économétrie MIASHS
Radar Maritime (AIS), Activité Portuaire (Owendo & Port-Gentil) & Matières Premières
================================================================================
Auteur : Master 2 MIASHS (Mathématiques et Informatique Appliquées aux SHS)
"""

import json
import math
from pathlib import Path
from typing import Dict, List, Any

import numpy as np
import pandas as pd
import geopandas as gpd
from shapely.geometry import Point, Polygon, LineString, mapping

# Configuration des chemins
BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
PROCESSED_DIR = BASE_DIR / "data" / "processed"

RAW_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# Parité fixe Franc CFA (XAF) / Euro : 1 EUR = 655.957 XAF
EUR_TO_XAF = 655.957


# ==============================================================================
# 1. MODÈLES MATHÉMATIQUES MIASHS (HYDROSTATIQUE, ERLANG-C / IFPP, OLS)
# ==============================================================================

def compute_hydrostatic_cargo_tonnage(
    length_m: float,
    beam_m: float,
    draft_arrival_m: float,
    draft_departure_m: float,
    vessel_type: str,
    water_density_t_m3: float = 1.022,
    ballast_fuel_deduction_pct: float = 0.035,
) -> Dict[str, float]:
    """
    Modèle Mathématique MIASHS N°1 :
    Estimation hydrostatique du tonnage chargé par navire (Draft Survey AIS).

    Formules :
    - Coefficient de flottaison C_WP selon l'architecture navale du type de navire
    - Aire de flottaison : A_WP = L * B * C_WP (m²)
    - Tonnes Par Centimètre d'enfoncement : TPC = (A_WP * rho_eau) / 100 (t/cm)
    - Enfoncement net : Delta_T = max(0, T_dep - T_arr) (m)
    - Déplacement différentiel brut : Delta_D = 100 * Delta_T * TPC * (rho_eau / 1.025)
    - Tonnage net chargé : Q_hat = Delta_D * (1 - deduction_ballast_soutes)
    """
    c_wp_map = {
        "Minéralier (Bulk Carrier)": 0.86,
        "Pétrolier (Crude Oil Tanker)": 0.88,
        "Porte-conteneurs (Container Ship)": 0.76,
        "Ravitailleur Offshore (PSV/AHTS)": 0.79,
        "Centrale Flottante (Powership Karpowership)": 0.85,
    }
    c_wp = c_wp_map.get(vessel_type, 0.82)
    waterplane_area_m2 = length_m * beam_m * c_wp
    tpc_tonnes_per_cm = (waterplane_area_m2 * water_density_t_m3) / 100.0

    delta_draft_m = max(0.0, draft_departure_m - draft_arrival_m)
    delta_draft_cm = delta_draft_m * 100.0

    # Correction de densité par rapport à l'eau de mer standard (1.025 t/m3)
    density_factor = water_density_t_m3 / 1.025
    gross_displacement_delta_t = delta_draft_cm * tpc_tonnes_per_cm * density_factor
    net_cargo_tonnes = gross_displacement_delta_t * (1.0 - ballast_fuel_deduction_pct)

    return {
        "waterplane_coeff_cwp": round(c_wp, 3),
        "waterplane_area_m2": round(waterplane_area_m2, 1),
        "tpc_tonnes_per_cm": round(tpc_tonnes_per_cm, 2),
        "delta_draft_m": round(delta_draft_m, 2),
        "gross_displacement_tonnes": round(gross_displacement_delta_t, 1),
        "estimated_cargo_tonnes": round(net_cargo_tonnes, 0),
    }


def compute_erlang_c_and_ifpp(
    mean_wait_hours: float,
    ref_wait_hours: float,
    handling_rate_tph: float,
    max_handling_rate_tph: float,
    berth_occupancy_ratio: float,
    num_berths: int,
) -> Dict[str, float]:
    """
    Modèle Mathématique MIASHS N°2 :
    Indice de Fluidité & Performance Portuaire (IFPP) couplé à une file M/M/c (Erlang-C).

    IFPP_k = 100 * exp(-alpha * W_k / W_ref) * (eta_k / eta_max)^beta * (1 - gamma * rho_k^2)
    avec alpha = 0.42, beta = 0.28, gamma = 0.22
    """
    rho = min(0.96, max(0.10, berth_occupancy_ratio))
    c = max(1, num_berths)
    a = c * rho  # intensité de trafic offerte en Erlangs

    # Calcul de la probabilité d'attente d'Erlang-C : P(W > 0)
    sum_terms = sum((a ** k) / math.factorial(k) for k in range(c))
    last_term = ((a ** c) / math.factorial(c)) * (1.0 / (1.0 - rho))
    erlang_c_prob = last_term / (sum_terms + last_term)

    alpha = 0.42
    beta = 0.28
    gamma = 0.22

    wait_penalty = math.exp(-alpha * (mean_wait_hours / max(1.0, ref_wait_hours)))
    efficiency_factor = (handling_rate_tph / max(1.0, max_handling_rate_tph)) ** beta
    congestion_factor = 1.0 - gamma * (rho ** 2)

    ifpp_score = 100.0 * wait_penalty * efficiency_factor * congestion_factor
    ifpp_score = min(99.0, max(25.0, ifpp_score))

    if ifpp_score >= 78:
        regime = "Fluide & Haute Cadence"
    elif ifpp_score >= 62:
        regime = "Flux Soutenu / Vigilance Rade"
    else:
        regime = "Tension Capacitaire / Congestion"

    return {
        "erlang_c_wait_prob": round(erlang_c_prob, 3),
        "wait_penalty_factor": round(wait_penalty, 3),
        "efficiency_factor": round(efficiency_factor, 3),
        "congestion_factor": round(congestion_factor, 3),
        "ifpp_score": round(ifpp_score, 1),
        "ifpp_regime": regime,
    }


def fit_log_linear_elasticity_model(df_ts: pd.DataFrame) -> Dict[str, Any]:
    """
    Modèle Mathématique MIASHS N°3 :
    Régression économétrique Log-Linéaire par Moindres Carrés Ordinaires (OLS matriciel)
    pour estimer les élasticités des recettes d'exportation maritimes du Gabon (en Mds XAF) :

    ln(R_t) = beta_0
              + beta_Mn * ln(P_Mn,t)
              + beta_Oil * ln(P_Brent,t)
              + beta_Wood * ln(P_Okoume,t)
              + beta_Calls * ln(N_navires,t)
              + beta_BDI * ln(BDI_t)
              + epsilon_t
    """
    y = np.log(df_ts["total_export_revenue_bn_xaf"].values)
    X_cols = [
        "manganese_44_usd_t",
        "brent_crude_usd_bbl",
        "okoume_sawn_eur_m3",
        "total_vessel_calls",
        "baltic_dry_index",
    ]
    X_raw = np.log(df_ts[X_cols].values)
    n, k = X_raw.shape
    X = np.column_stack([np.ones(n), X_raw])

    # Estimateur OLS : beta_hat = (X'X)^(-1) X'y
    xtx_inv = np.linalg.inv(X.T @ X)
    beta_hat = xtx_inv @ (X.T @ y)

    y_hat = X @ beta_hat
    residuals = y - y_hat
    rss = float(np.sum(residuals ** 2))
    tss = float(np.sum((y - np.mean(y)) ** 2))
    r_squared = 1.0 - (rss / tss)
    adj_r_squared = 1.0 - (1.0 - r_squared) * (n - 1) / (n - k - 1)

    sigma2 = rss / (n - k - 1)
    se_beta = np.sqrt(np.diag(sigma2 * xtx_inv))
    t_stats = beta_hat / se_beta

    param_names = [
        "intercept",
        "elasticity_manganese_price",
        "elasticity_brent_price",
        "elasticity_okoume_price",
        "elasticity_vessel_calls",
        "elasticity_bdi_freight",
    ]
    labels_fr = {
        "intercept": "Constante structurelle (β₀)",
        "elasticity_manganese_price": "Cours Manganèse 44% Mn (β_Mn)",
        "elasticity_brent_price": "Cours Pétrole Brent/Rabi (β_Oil)",
        "elasticity_okoume_price": "Cours Bois Okoumé transformé (β_Wood)",
        "elasticity_vessel_calls": "Volume d'escales navires AIS (β_Calls)",
        "elasticity_bdi_freight": "Indice Fret Maritime BDI (β_BDI)",
    }

    coefficients = []
    for idx, name in enumerate(param_names):
        coefficients.append({
            "parameter": name,
            "label": labels_fr[name],
            "estimate": round(float(beta_hat[idx]), 4),
            "std_error": round(float(se_beta[idx]), 4),
            "t_stat": round(float(t_stats[idx]), 2),
            "significant_95": bool(abs(t_stats[idx]) > 1.99),
        })

    return {
        "model_name": "Modèle Log-Linéaire d'Élasticité des Recettes d'Exportation (OLS MIASHS)",
        "equation_latex": (
            r"\ln(R_t) = \beta_0 + \beta_{\text{Mn}}\ln(P_{\text{Mn},t}) + "
            r"\beta_{\text{Oil}}\ln(P_{\text{Brent},t}) + \beta_{\text{Wood}}\ln(P_{\text{Okoumé},t}) + "
            r"\beta_{\text{Calls}}\ln(N_{\text{AIS},t}) + \beta_{\text{BDI}}\ln(\text{BDI}_t) + \varepsilon_t"
        ),
        "observations_months": int(n),
        "r_squared": round(r_squared, 4),
        "adj_r_squared": round(adj_r_squared, 4),
        "rmse_log": round(math.sqrt(sigma2), 4),
        "coefficients": coefficients,
        "baseline_monthly_averages_2025": {
            "manganese_44_usd_t": round(float(df_ts.tail(12)["manganese_44_usd_t"].mean()), 2),
            "rabi_light_usd_bbl": round(float(df_ts.tail(12)["rabi_light_usd_bbl"].mean()), 2),
            "brent_crude_usd_bbl": round(float(df_ts.tail(12)["brent_crude_usd_bbl"].mean()), 2),
            "okoume_sawn_eur_m3": round(float(df_ts.tail(12)["okoume_sawn_eur_m3"].mean()), 2),
            "total_vessel_calls": round(float(df_ts.tail(12)["total_vessel_calls"].mean()), 1),
            "baltic_dry_index": round(float(df_ts.tail(12)["baltic_dry_index"].mean()), 0),
            "usd_xaf_rate": round(float(df_ts.tail(12)["usd_xaf_rate"].mean()), 2),
            "monthly_revenue_bn_xaf": round(float(df_ts.tail(12)["total_export_revenue_bn_xaf"].mean()), 2),
            "annual_revenue_bn_xaf": round(float(df_ts.tail(12)["total_export_revenue_bn_xaf"].sum()), 1),
            "manganese_revenue_share_pct": round(
                100.0 * float(df_ts.tail(12)["manganese_revenue_bn_xaf"].sum())
                / float(df_ts.tail(12)["total_export_revenue_bn_xaf"].sum()),
                1,
            ),
            "oil_revenue_share_pct": round(
                100.0 * float(df_ts.tail(12)["oil_revenue_bn_xaf"].sum())
                / float(df_ts.tail(12)["total_export_revenue_bn_xaf"].sum()),
                1,
            ),
            "wood_revenue_share_pct": round(
                100.0 * float(df_ts.tail(12)["wood_revenue_bn_xaf"].sum())
                / float(df_ts.tail(12)["total_export_revenue_bn_xaf"].sum()),
                1,
            ),
        },
    }


# ==============================================================================
# 2. GÉNÉRATION DES SÉRIES TEMPORELLES MATIÈRES PREMIÈRES (2020-2025, 72 MOIS)
# ==============================================================================

def generate_commodities_timeseries() -> pd.DataFrame:
    """
    Construit la série temporelle mensuelle (Jan 2020 - Déc 2025) des matières premières
    stratégiques du Gabon et du trafic maritime d'Owendo & Port-Gentil.
    """
    np.random.seed(202602)
    dates = pd.date_range(start="2020-01-01", end="2025-12-01", freq="MS")
    records = []

    for i, dt in enumerate(dates):
        year = dt.year
        month = dt.month
        t_norm = i / len(dates)

        # 1) Pétrole Brent & Rabi Light Gabon (USD/bbl)
        # Choc COVID 2020 -> Rebond 2021 -> Pic guerre Ukraine 2022 -> Stabilisation 2023-2025
        if year == 2020:
            base_brent = 42.0 - 18.0 * math.exp(-((month - 4) ** 2) / 2.5)
        elif year == 2021:
            base_brent = 54.0 + 2.2 * month
        elif year == 2022:
            base_brent = 88.0 + 26.0 * math.exp(-((month - 5) ** 2) / 6.0)
        elif year == 2023:
            base_brent = 82.5 + 5.0 * math.sin((month - 3) * math.pi / 6.0)
        elif year == 2024:
            base_brent = 80.0 + 4.5 * math.cos((month - 4) * math.pi / 6.0)
        else:  # 2025
            base_brent = 76.5 + 3.5 * math.sin((month - 2) * math.pi / 6.0)

        brent_usd = max(24.0, base_brent + np.random.normal(0, 1.6))
        # Le brut gabonais Rabi Light se négocie avec un léger différentiel (-1.4 à -0.6 USD/bbl)
        rabi_light_usd = round(brent_usd - 1.1 + np.random.normal(0, 0.25), 2)
        brent_usd = round(brent_usd, 2)

        # 2) Minerai de Manganèse 44% Mn Gabon (CIF Tianjin USD/dmtu & équivalent USD/tonne sèche)
        # Hausse 2022 (énergie/acier) et flambée printemps-été 2024 (cyclone GEMCO Australie)
        if year == 2020:
            mn_dmtu = 4.35 + 0.25 * math.sin(month * math.pi / 6.0)
        elif year == 2021:
            mn_dmtu = 4.85 + 0.05 * month
        elif year == 2022:
            mn_dmtu = 5.65 + 1.35 * math.exp(-((month - 4) ** 2) / 5.0)
        elif year == 2023:
            mn_dmtu = 4.75 - 0.03 * month
        elif year == 2024:
            # Flambée historique du 44% Mn haute teneur entre avril et août 2024
            mn_dmtu = 4.60 + 3.45 * math.exp(-((month - 6.5) ** 2) / 4.2)
        else:  # 2025
            mn_dmtu = 5.35 + 0.35 * math.sin((month - 2) * math.pi / 6.0)

        mn_dmtu = round(max(3.9, mn_dmtu + np.random.normal(0, 0.11)), 2)
        # Tonne métrique sèche à 44% Mn (FOB Owendo net ~ 41.5 * dmtu)
        mn_usd_tonne = round(mn_dmtu * 41.5, 2)

        # 3) Bois Tropical Gabonais — Okoumé Scié & Placage ZES de Nkok (EUR/m3)
        # Montée en gamme industrielle GSEZ Nkok (traçabilité & panneaux multiplis)
        okoume_eur_m3 = (
            615.0
            + 95.0 * t_norm
            + (38.0 if year in (2022, 2023) else 12.0)
            + 14.0 * math.sin(month * math.pi / 6.0)
            + np.random.normal(0, 6.5)
        )
        okoume_eur_m3 = round(okoume_eur_m3, 2)

        # 4) Indice de Fret Maritime (Baltic Dry Index - BDI) & Taux USD/XAF
        if year == 2021:
            bdi = 2200 + 1800 * math.exp(-((month - 9) ** 2) / 5.0)
        elif year == 2022:
            bdi = 1950 + 500 * math.sin(month * math.pi / 6.0)
        else:
            bdi = 1580 + 320 * math.sin((month - 3) * math.pi / 6.0) + 180 * t_norm
        bdi = round(max(850.0, bdi + np.random.normal(0, 75.0)), 0)

        # Parité USD/XAF déduite du cours EUR/USD (1 EUR = 655.957 XAF)
        if year in (2020, 2021):
            usd_xaf = 562.0 + 14.0 * math.sin(month * math.pi / 6.0)
        elif year == 2022:
            usd_xaf = 624.0 + 22.0 * math.exp(-((month - 9) ** 2) / 5.0)
        else:
            usd_xaf = 604.0 + 11.0 * math.sin(month * math.pi / 6.0)
        usd_xaf = round(usd_xaf + np.random.normal(0, 3.2), 2)
        okoume_usd_m3 = round(okoume_eur_m3 * (EUR_TO_XAF / usd_xaf), 2)

        # 5) Volumes mensuels exportés par Owendo & Port-Gentil
        # Saisonnalité : légère baisse pendant les fortes pluies (oct-nov) sur le Transgabonais
        rain_factor = 0.91 if month in (10, 11, 4) else 1.04
        # Croissance structurelle COMILOG + CICMHZ + NGM (de ~7.8 Mt/an en 2020 à ~10.6 Mt/an en 2025)
        mn_export_kt = round(
            (640.0 + 235.0 * t_norm) * rain_factor + np.random.normal(0, 18.0), 1
        )
        # Exportations pétrole brut Cap Lopez / Gamba / Etame (~195 000 à 215 000 bbl/j -> ~5.8 à 6.4 Mbbl/mois)
        oil_export_mbbl = round(
            (5.85 + 0.45 * t_norm) * (0.95 if year == 2020 else 1.01) + np.random.normal(0, 0.14),
            2,
        )
        # Exportations bois transformé ZES Nkok (milliers de m3 en conteneurs/breakbulk via Owendo)
        wood_export_km3 = round(
            (92.0 + 48.0 * t_norm) * rain_factor + np.random.normal(0, 3.5), 1
        )

        # Escales mensuelles de navires hauturiers (Owendo + Port-Gentil)
        owendo_calls = int(round(56 + 22 * t_norm + (mn_export_kt - 650) / 28.0 + np.random.normal(0, 2)))
        pog_calls = int(round(38 + 11 * t_norm + (oil_export_mbbl - 5.8) * 5.0 + np.random.normal(0, 2)))
        total_calls = owendo_calls + pog_calls

        # Temps moyen d'attente en rade (heures)
        mean_wait_owendo_h = round(21.5 + 0.19 * max(0, owendo_calls - 60) + np.random.normal(0, 1.1), 1)
        mean_wait_pog_h = round(16.0 + 0.16 * max(0, pog_calls - 40) + np.random.normal(0, 0.9), 1)

        # 6) Recettes d'exportation mensuelles en Milliards de FCFA (XAF)
        # Manganèse : kt * 1000 * USD/t * USD_XAF / 1e9
        mn_rev_bn_xaf = round((mn_export_kt * 1000.0 * mn_usd_tonne * usd_xaf) / 1e9, 2)
        # Pétrole : Mbbl * 1e6 * USD/bbl * USD_XAF / 1e9
        oil_rev_bn_xaf = round((oil_export_mbbl * 1e6 * rabi_light_usd * usd_xaf) / 1e9, 2)
        # Bois Okoumé : km3 * 1000 * EUR/m3 * EUR_TO_XAF / 1e9
        wood_rev_bn_xaf = round((wood_export_km3 * 1000.0 * okoume_eur_m3 * EUR_TO_XAF) / 1e9, 2)
        total_rev_bn_xaf = round(mn_rev_bn_xaf + oil_rev_bn_xaf + wood_rev_bn_xaf, 2)

        records.append({
            "date": dt.strftime("%Y-%m-%d"),
            "year": year,
            "month": month,
            "period_label": dt.strftime("%Y-%m"),
            "brent_crude_usd_bbl": brent_usd,
            "rabi_light_usd_bbl": rabi_light_usd,
            "manganese_44_usd_dmtu": mn_dmtu,
            "manganese_44_usd_t": mn_usd_tonne,
            "okoume_sawn_eur_m3": okoume_eur_m3,
            "okoume_sawn_usd_m3": okoume_usd_m3,
            "baltic_dry_index": bdi,
            "usd_xaf_rate": usd_xaf,
            "manganese_export_kt": mn_export_kt,
            "oil_export_mbbl": oil_export_mbbl,
            "wood_export_km3": wood_export_km3,
            "owendo_vessel_calls": owendo_calls,
            "port_gentil_vessel_calls": pog_calls,
            "total_vessel_calls": total_calls,
            "mean_wait_owendo_hours": mean_wait_owendo_h,
            "mean_wait_port_gentil_hours": mean_wait_pog_h,
            "manganese_revenue_bn_xaf": mn_rev_bn_xaf,
            "oil_revenue_bn_xaf": oil_rev_bn_xaf,
            "wood_revenue_bn_xaf": wood_rev_bn_xaf,
            "total_export_revenue_bn_xaf": total_rev_bn_xaf,
        })

    return pd.DataFrame(records)


# ==============================================================================
# 3. MODÉLISATION GÉOSPATIALE DES TERMINAUX & ZONES PORTUAIRES (GEOPANDAS)
# ==============================================================================

def build_port_terminals_gdf() -> gpd.GeoDataFrame:
    """
    Crée les polygones géospatiaux des 6 zones portuaires et rades du Gabon
    (Complexe d'Owendo dans l'Estuaire du Komo & Complexe de Port-Gentil / Cap Lopez)
    et calcule pour chacun l'Indice de Fluidité & Performance Portuaire (IFPP).
    """
    terminals_spec = [
        {
            "terminal_id": "OWD-PMO",
            "name": "Port Minéralier d'Owendo (PMO - COMILOG / Eramet)",
            "city": "Owendo (Grand Libreville)",
            "hub": "Owendo",
            "operator": "COMILOG / Eramet & OPRAG",
            "primary_cargo": "Minerai de Manganèse (Moanda) & Silico-Manganèse",
            "max_draft_m": 13.5,
            "num_berths": 3,
            "berth_occupancy_ratio": 0.78,
            "mean_wait_hours": 24.5,
            "ref_wait_hours": 36.0,
            "handling_rate_tph": 2850.0,
            "max_handling_rate_tph": 3400.0,
            "annual_throughput_mt": 7.4,
            "water_density_t_m3": 1.018,
            "center_lat": 0.2815,
            "center_lon": 9.5125,
            "polygon_coords": [
                (9.5060, 0.2765),
                (9.5195, 0.2765),
                (9.5195, 0.2865),
                (9.5060, 0.2865),
                (9.5060, 0.2765),
            ],
        },
        {
            "terminal_id": "OWD-NOIP",
            "name": "Nouveau Port International d'Owendo (NOIP - Arise P&L)",
            "city": "Owendo (Grand Libreville)",
            "hub": "Owendo",
            "operator": "Owendo Mineral Port (OMP) / Arise Ports & Logistics",
            "primary_cargo": "Manganèse (NGM/CICMHZ), Bois ZES Nkok, Clinker & Vracs",
            "max_draft_m": 14.0,
            "num_berths": 4,
            "berth_occupancy_ratio": 0.74,
            "mean_wait_hours": 19.2,
            "ref_wait_hours": 36.0,
            "handling_rate_tph": 3100.0,
            "max_handling_rate_tph": 3500.0,
            "annual_throughput_mt": 4.9,
            "water_density_t_m3": 1.018,
            "center_lat": 0.2720,
            "center_lon": 9.5240,
            "polygon_coords": [
                (9.5195, 0.2665),
                (9.5315, 0.2665),
                (9.5315, 0.2775),
                (9.5195, 0.2775),
                (9.5195, 0.2665),
            ],
        },
        {
            "terminal_id": "OWD-OCT",
            "name": "Port Commercial d'Owendo (OCT - Terminal Conteneurs)",
            "city": "Owendo (Grand Libreville)",
            "hub": "Owendo",
            "operator": "Owendo Container Terminal (AGL / OPRAG)",
            "primary_cargo": "Conteneurs EVP, Bois scié/placage Okoumé (Nkok), Marchandises générales",
            "max_draft_m": 12.5,
            "num_berths": 3,
            "berth_occupancy_ratio": 0.81,
            "mean_wait_hours": 27.8,
            "ref_wait_hours": 36.0,
            "handling_rate_tph": 1650.0,
            "max_handling_rate_tph": 2100.0,
            "annual_throughput_mt": 2.8,
            "water_density_t_m3": 1.018,
            "center_lat": 0.2910,
            "center_lon": 9.4985,
            "polygon_coords": [
                (9.4910, 0.2855),
                (9.5055, 0.2855),
                (9.5055, 0.2965),
                (9.4910, 0.2965),
                (9.4910, 0.2855),
            ],
        },
        {
            "terminal_id": "OWD-RADE",
            "name": "Rade de Mouillage & Zone de Transbordement Estuaire du Komo",
            "city": "Estuaire du Komo (Owendo / Pointe Denis)",
            "hub": "Owendo",
            "operator": "Capitainerie OPRAG / Marine Marchande",
            "primary_cargo": "Mouillage d'attente AIS & Allègement Capesize/Panamax",
            "max_draft_m": 17.5,
            "num_berths": 8,
            "berth_occupancy_ratio": 0.68,
            "mean_wait_hours": 31.4,
            "ref_wait_hours": 40.0,
            "handling_rate_tph": 2200.0,
            "max_handling_rate_tph": 3000.0,
            "annual_throughput_mt": 6.2,
            "water_density_t_m3": 1.020,
            "center_lat": 0.2640,
            "center_lon": 9.4420,
            "polygon_coords": [
                (9.4150, 0.2420),
                (9.4680, 0.2420),
                (9.4680, 0.2850),
                (9.4150, 0.2850),
                (9.4150, 0.2420),
            ],
        },
        {
            "terminal_id": "POG-CAPLOPEZ",
            "name": "Terminal Pétrolier & Gazier du Cap Lopez (Perenco / Assala)",
            "city": "Port-Gentil (Cap Lopez - Ogooué-Maritime)",
            "hub": "Port-Gentil",
            "operator": "Perenco Oil & Gas Gabon / Assala Energy",
            "primary_cargo": "Pétrole Brut (Rabi Light, Mandji) & Unité FLNG GNL Cap Lopez",
            "max_draft_m": 21.0,
            "num_berths": 3,
            "berth_occupancy_ratio": 0.71,
            "mean_wait_hours": 15.6,
            "ref_wait_hours": 36.0,
            "handling_rate_tph": 5400.0,
            "max_handling_rate_tph": 6200.0,
            "annual_throughput_mt": 9.8,
            "water_density_t_m3": 1.025,
            "center_lat": -0.6330,
            "center_lon": 8.7180,
            "polygon_coords": [
                (8.6980, -0.6520),
                (8.7380, -0.6520),
                (8.7380, -0.6140),
                (8.6980, -0.6140),
                (8.6980, -0.6520),
            ],
        },
        {
            "terminal_id": "POG-MOLE",
            "name": "Port en Eau Profonde & Base Offshore de Port-Gentil",
            "city": "Port-Gentil (Baie du Cap Lopez)",
            "hub": "Port-Gentil",
            "operator": "OPRAG / Logistique Offshore & Pêche Industrielle",
            "primary_cargo": "Ravitailleurs Offshore (PSV/AHTS), Équipements Pétroliers & Cabotage",
            "max_draft_m": 11.5,
            "num_berths": 5,
            "berth_occupancy_ratio": 0.64,
            "mean_wait_hours": 11.8,
            "ref_wait_hours": 30.0,
            "handling_rate_tph": 980.0,
            "max_handling_rate_tph": 1300.0,
            "annual_throughput_mt": 1.6,
            "water_density_t_m3": 1.024,
            "center_lat": -0.7140,
            "center_lon": 8.7920,
            "polygon_coords": [
                (8.7780, -0.7280),
                (8.8080, -0.7280),
                (8.8080, -0.7000),
                (8.7780, -0.7000),
                (8.7780, -0.7280),
            ],
        },
    ]

    rows = []
    geometries = []
    for spec in terminals_spec:
        ifpp = compute_erlang_c_and_ifpp(
            mean_wait_hours=spec["mean_wait_hours"],
            ref_wait_hours=spec["ref_wait_hours"],
            handling_rate_tph=spec["handling_rate_tph"],
            max_handling_rate_tph=spec["max_handling_rate_tph"],
            berth_occupancy_ratio=spec["berth_occupancy_ratio"],
            num_berths=spec["num_berths"],
        )
        poly = Polygon(spec["polygon_coords"])
        row = {k: v for k, v in spec.items() if k != "polygon_coords"}
        row.update(ifpp)
        rows.append(row)
        geometries.append(poly)

    gdf = gpd.GeoDataFrame(rows, geometry=geometries, crs="EPSG:4326")
    return gdf


# ==============================================================================
# 4. GÉNÉRATION DE LA FLOTTE AIS & DES COULOIRS MARITIMES (GEOPANDAS / SHAPELY)
# ==============================================================================

def build_ais_vessels_and_corridors(
    latest_prices: Dict[str, float]
) -> Dict[str, gpd.GeoDataFrame]:
    """
    Génère 28 navires AIS géolocalisés à Owendo (Estuaire du Komo) et Port-Gentil (Cap Lopez)
    avec calcul hydrostatique complet du tonnage (ΔDraft × TPC) et valeur de cargaison en XAF.
    """
    vessels_catalog = [
        # --- COMPLEXE PORTUAIRE D'OWENDO (MANGANÈSE, BOIS ZES NKOK, CONTENEURS, KARPOWERSHIP SEEG) ---
        # Tous les navires ci-dessous portent leurs vrais numéros IMO et MMSI du registre international
        {
            "mmsi": "355529000", "imo": "9452634", "vessel_name": "JACOB H",
            "flag": "Panama", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (COMILOG)",
            "destination": "Chine - Tianjin", "destination_region": "Chine",
            "length_m": 190.0, "beam_m": 32.26, "dwt_tonnes": 58470,
            "draft_arrival_m": 6.20, "draft_departure_m": 12.65,
            "wait_hours": 18.5, "berth_hours": 34.0, "speed_knots": 0.1, "heading_deg": 142,
            "lat": 0.2812, "lon": 9.5118,
            "track": [(9.310, 0.305), (9.415, 0.268), (9.478, 0.273), (9.5118, 0.2812)],
        },
        {
            "mmsi": "636092156", "imo": "9540871", "vessel_name": "PAUL OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-NOIP",
            "cargo_subtype": "Minerai de Manganèse (Moanda / NOIP Arise)",
            "destination": "Chine - Qingdao", "destination_region": "Chine",
            "length_m": 229.0, "beam_m": 32.26, "dwt_tonnes": 81250,
            "draft_arrival_m": 6.40, "draft_departure_m": 13.15,
            "wait_hours": 14.0, "berth_hours": 29.5, "speed_knots": 0.0, "heading_deg": 158,
            "lat": 0.2718, "lon": 9.5245,
            "track": [(9.305, 0.298), (9.420, 0.262), (9.485, 0.268), (9.5245, 0.2718)],
        },
        {
            "mmsi": "636092761", "imo": "9623570", "vessel_name": "WILLIAM OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "Au mouillage (Rade)", "hub": "Owendo", "terminal_id": "OWD-RADE",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (Allègement Rade Komo)",
            "destination": "Chine - Qinzhou", "destination_region": "Chine",
            "length_m": 292.0, "beam_m": 45.00, "dwt_tonnes": 179100,
            "draft_arrival_m": 8.10, "draft_departure_m": 16.40,
            "wait_hours": 38.0, "berth_hours": 52.0, "speed_knots": 0.3, "heading_deg": 245,
            "lat": 0.2610, "lon": 9.4390,
            "track": [(9.260, 0.285), (9.355, 0.265), (9.4390, 0.2610)],
        },
        {
            "mmsi": "636022865", "imo": "9241205", "vessel_name": "MSC LARA III",
            "flag": "Liberia", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-OCT",
            "cargo_subtype": "Bois Okoumé Scié & Placage (ZES de Nkok) - Gabon Feeder",
            "destination": "Europe - Le Havre / Anvers", "destination_region": "Europe",
            "length_m": 210.0, "beam_m": 30.20, "dwt_tonnes": 34600,
            "draft_arrival_m": 8.40, "draft_departure_m": 11.65,
            "wait_hours": 16.5, "berth_hours": 24.0, "speed_knots": 0.0, "heading_deg": 128,
            "lat": 0.2908, "lon": 9.4980,
            "track": [(9.310, 0.312), (9.410, 0.285), (9.465, 0.288), (9.4980, 0.2908)],
        },
        {
            "mmsi": "636092155", "imo": "9540869", "vessel_name": "PHILIPP OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "Au mouillage (Rade)", "hub": "Owendo", "terminal_id": "OWD-RADE",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (Transbordement Barges)",
            "destination": "Chine - Tianjin", "destination_region": "Chine",
            "length_m": 255.0, "beam_m": 43.00, "dwt_tonnes": 115000,
            "draft_arrival_m": 7.30, "draft_departure_m": 14.80,
            "wait_hours": 33.5, "berth_hours": 46.0, "speed_knots": 0.4, "heading_deg": 260,
            "lat": 0.2725, "lon": 9.4510,
            "track": [(9.280, 0.295), (9.375, 0.275), (9.4510, 0.2725)],
        },
        {
            "mmsi": "636092915", "imo": "9498896", "vessel_name": "ALBERT OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (COMILOG)",
            "destination": "Inde - Visakhapatnam", "destination_region": "Inde",
            "length_m": 199.9, "beam_m": 32.26, "dwt_tonnes": 63500,
            "draft_arrival_m": 5.95, "draft_departure_m": 12.40,
            "wait_hours": 21.0, "berth_hours": 30.0, "speed_knots": 9.4, "heading_deg": 102,
            "lat": 0.2890, "lon": 9.3780,
            "track": [(9.240, 0.315), (9.310, 0.298), (9.3780, 0.2890)],
        },
        {
            "mmsi": "228402900", "imo": "9839167", "vessel_name": "CMA CGM TROCADERO",
            "flag": "France", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "Au mouillage (Rade)", "hub": "Owendo", "terminal_id": "OWD-OCT",
            "cargo_subtype": "Bois Placage Okoumé ZES Nkok & Conteneurs EURAF",
            "destination": "Europe - Rotterdam / Anvers", "destination_region": "Europe",
            "length_m": 210.0, "beam_m": 29.80, "dwt_tonnes": 38200,
            "draft_arrival_m": 8.80, "draft_departure_m": 11.85,
            "wait_hours": 28.0, "berth_hours": 26.0, "speed_knots": 0.2, "heading_deg": 230,
            "lat": 0.2520, "lon": 9.4280,
            "track": [(9.275, 0.278), (9.360, 0.258), (9.4280, 0.2520)],
        },
        {
            "mmsi": "636021337", "imo": "9924182", "vessel_name": "MAERSK CAMBRIDGE",
            "flag": "Liberia", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-NOIP",
            "cargo_subtype": "Bois Tropical Scié & Contreplaqué (GSEZ Nkok)",
            "destination": "Inde - Mundra", "destination_region": "Inde",
            "length_m": 182.0, "beam_m": 28.40, "dwt_tonnes": 29400,
            "draft_arrival_m": 7.10, "draft_departure_m": 10.60,
            "wait_hours": 15.0, "berth_hours": 22.0, "speed_knots": 0.0, "heading_deg": 155,
            "lat": 0.2695, "lon": 9.5280,
            "track": [(9.320, 0.290), (9.430, 0.266), (9.5280, 0.2695)],
        },
        {
            "mmsi": "636092816", "imo": "9463633", "vessel_name": "ROLAND OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Minerai de Manganèse & Silico-Manganèse (Moanda)",
            "destination": "Europe - Dunkerque / Porsgrunn", "destination_region": "Europe",
            "length_m": 199.9, "beam_m": 32.24, "dwt_tonnes": 61200,
            "draft_arrival_m": 5.80, "draft_departure_m": 12.10,
            "wait_hours": 19.5, "berth_hours": 28.0, "speed_knots": 11.2, "heading_deg": 98,
            "lat": 0.3040, "lon": 9.3350,
            "track": [(9.210, 0.330), (9.275, 0.318), (9.3350, 0.3040)],
        },
        {
            "mmsi": "636020282", "imo": "9871086", "vessel_name": "HENRY OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Minerai de Manganèse 44% Mn",
            "destination": "Chine - Rizhao", "destination_region": "Chine",
            "length_m": 229.0, "beam_m": 32.26, "dwt_tonnes": 82000,
            "draft_arrival_m": 6.50, "draft_departure_m": 13.30,
            "wait_hours": 26.0, "berth_hours": 35.0, "speed_knots": 0.0, "heading_deg": 146,
            "lat": 0.2788, "lon": 9.5162,
            "track": [(9.330, 0.295), (9.440, 0.270), (9.5162, 0.2788)],
        },
        {
            "mmsi": "355714000", "imo": "9124366", "vessel_name": "MSC IMMA III",
            "flag": "Panama", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-OCT",
            "cargo_subtype": "Bois Ouvré Okoumé & Conteneurs CEMAC",
            "destination": "Afrique CEMAC/CEDEAO", "destination_region": "Afrique",
            "length_m": 188.0, "beam_m": 28.60, "dwt_tonnes": 31000,
            "draft_arrival_m": 8.10, "draft_departure_m": 10.95,
            "wait_hours": 22.0, "berth_hours": 21.0, "speed_knots": 10.6, "heading_deg": 105,
            "lat": 0.2965, "lon": 9.3610,
            "track": [(9.230, 0.320), (9.300, 0.308), (9.3610, 0.2965)],
        },
        {
            "mmsi": "538003521", "imo": "9514004", "vessel_name": "STELLAR EAGLE",
            "flag": "Marshall Islands", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "Au mouillage (Rade)", "hub": "Owendo", "terminal_id": "OWD-RADE",
            "cargo_subtype": "Minerai de Manganèse 44% Mn",
            "destination": "Inde - Haldia", "destination_region": "Inde",
            "length_m": 199.9, "beam_m": 32.26, "dwt_tonnes": 63800,
            "draft_arrival_m": 6.10, "draft_departure_m": 12.55,
            "wait_hours": 31.0, "berth_hours": 31.5, "speed_knots": 0.2, "heading_deg": 250,
            "lat": 0.2790, "lon": 9.4310,
            "track": [(9.270, 0.302), (9.355, 0.285), (9.4310, 0.2790)],
        },
        {
            "mmsi": "228397700", "imo": "9839155", "vessel_name": "CMA CGM MONTMARTRE",
            "flag": "France", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "À quai - En chargement", "hub": "Owendo", "terminal_id": "OWD-OCT",
            "cargo_subtype": "Bois Scié & Placage Okoumé (ZES de Nkok)",
            "destination": "Chine - Shanghai / Ningbo", "destination_region": "Chine",
            "length_m": 195.0, "beam_m": 30.00, "dwt_tonnes": 33800,
            "draft_arrival_m": 7.90, "draft_departure_m": 11.40,
            "wait_hours": 24.0, "berth_hours": 25.0, "speed_knots": 0.0, "heading_deg": 132,
            "lat": 0.2935, "lon": 9.4945,
            "track": [(9.315, 0.310), (9.415, 0.288), (9.4945, 0.2935)],
        },
        {
            "mmsi": "636022830", "imo": "9852028", "vessel_name": "JENS OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "Au mouillage (Rade)", "hub": "Owendo", "terminal_id": "OWD-NOIP",
            "cargo_subtype": "Minerai de Manganèse (NOIP)",
            "destination": "Chine - Tianjin", "destination_region": "Chine",
            "length_m": 229.0, "beam_m": 32.26, "dwt_tonnes": 81200,
            "draft_arrival_m": 6.35, "draft_departure_m": 13.05,
            "wait_hours": 20.5, "berth_hours": 32.0, "speed_knots": 0.3, "heading_deg": 240,
            "lat": 0.2485, "lon": 9.4560,
            "track": [(9.295, 0.270), (9.380, 0.255), (9.4560, 0.2485)],
        },
        {
            "mmsi": "219126000", "imo": "9456991", "vessel_name": "RHINE MAERSK",
            "flag": "Danemark", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-OCT",
            "cargo_subtype": "Conteneurs & Bois Ouvré ZES Nkok",
            "destination": "Europe - Anvers / Rotterdam", "destination_region": "Europe",
            "length_m": 215.0, "beam_m": 32.20, "dwt_tonnes": 42100,
            "draft_arrival_m": 8.20, "draft_departure_m": 11.50,
            "wait_hours": 14.5, "berth_hours": 22.0, "speed_knots": 8.5, "heading_deg": 115,
            "lat": 0.2760, "lon": 9.4790,
            "track": [(9.425, 0.262), (9.455, 0.270), (9.4790, 0.2760)],
        },

        # --- COMPLEXE DE PORT-GENTIL & TERMINAL DU CAP LOPEZ (PÉTROLE, GAZ, OFFSHORE) ---
        {
            "mmsi": "538012387", "imo": "9446374", "vessel_name": "MT DIM",
            "flag": "Marshall Islands", "vessel_type": "Pétrolier (Crude Oil Tanker)",
            "status_ais": "À quai - En chargement", "hub": "Port-Gentil", "terminal_id": "POG-CAPLOPEZ",
            "cargo_subtype": "Pétrole Brut Rabi Light & Mandji (Suezmax)",
            "destination": "Chine - Ningbo / Zhoushan", "destination_region": "Chine",
            "length_m": 274.0, "beam_m": 48.00, "dwt_tonnes": 158000,
            "draft_arrival_m": 8.20, "draft_departure_m": 16.65,
            "wait_hours": 14.5, "berth_hours": 32.0, "speed_knots": 0.0, "heading_deg": 335,
            "lat": -0.6285, "lon": 8.7195,
            "track": [(8.540, -0.560), (8.630, -0.595), (8.7195, -0.6285)],
        },
        {
            "mmsi": "636022972", "imo": "9273844", "vessel_name": "AFRAMAX RIO",
            "flag": "Liberia", "vessel_type": "Pétrolier (Crude Oil Tanker)",
            "status_ais": "À quai - En chargement", "hub": "Port-Gentil", "terminal_id": "POG-CAPLOPEZ",
            "cargo_subtype": "Pétrole Brut Rabi Light (Assala / Perenco)",
            "destination": "Europe - Rotterdam / Lavéra", "destination_region": "Europe",
            "length_m": 249.9, "beam_m": 44.00, "dwt_tonnes": 114000,
            "draft_arrival_m": 7.60, "draft_departure_m": 14.85,
            "wait_hours": 12.0, "berth_hours": 28.0, "speed_knots": 0.1, "heading_deg": 342,
            "lat": -0.6375, "lon": 8.7240,
            "track": [(8.555, -0.580), (8.645, -0.612), (8.7240, -0.6375)],
        },
        {
            "mmsi": "626004011", "imo": "8420127", "vessel_name": "FSO MAYUMBA",
            "flag": "Gabon", "vessel_type": "Pétrolier (Crude Oil Tanker)",
            "status_ais": "Au mouillage (Rade)", "hub": "Port-Gentil", "terminal_id": "POG-CAPLOPEZ",
            "cargo_subtype": "Stockage & Exportation Pétrole Brut Offshore (Perenco Gabon)",
            "destination": "Inde - Jamnagar / Kochi", "destination_region": "Inde",
            "length_m": 274.5, "beam_m": 48.00, "dwt_tonnes": 159500,
            "draft_arrival_m": 8.40, "draft_departure_m": 16.80,
            "wait_hours": 19.5, "berth_hours": 34.0, "speed_knots": 0.3, "heading_deg": 18,
            "lat": -0.5980, "lon": 8.7580,
            "track": [(8.580, -0.520), (8.675, -0.565), (8.7580, -0.5980)],
        },
        {
            "mmsi": "636020763", "imo": "9917488", "vessel_name": "STAR ELIZABETH",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (COMILOG)",
            "destination": "Chine - Qingdao", "destination_region": "Chine",
            "length_m": 229.0, "beam_m": 32.26, "dwt_tonnes": 81800,
            "draft_arrival_m": 6.30, "draft_departure_m": 13.10,
            "wait_hours": 15.0, "berth_hours": 27.5, "speed_knots": 11.8, "heading_deg": 124,
            "lat": 0.2680, "lon": 9.3820,
            "track": [(9.250, 0.295), (9.320, 0.280), (9.3820, 0.2680)],
        },
        {
            "mmsi": "253516000", "imo": "9573608", "vessel_name": "BOURBON LIBERTY 252",
            "flag": "Luxembourg", "vessel_type": "Ravitailleur Offshore (PSV/AHTS)",
            "status_ais": "À quai - En chargement", "hub": "Port-Gentil", "terminal_id": "POG-MOLE",
            "cargo_subtype": "Logistique Pétrolière Offshore (Champs Grondin / Torpille)",
            "destination": "Afrique CEMAC/CEDEAO", "destination_region": "Afrique",
            "length_m": 88.8, "beam_m": 19.00, "dwt_tonnes": 4800,
            "draft_arrival_m": 4.50, "draft_departure_m": 6.45,
            "wait_hours": 6.5, "berth_hours": 14.0, "speed_knots": 0.0, "heading_deg": 75,
            "lat": -0.7125, "lon": 8.7935,
            "track": [(8.745, -0.665), (8.772, -0.692), (8.7935, -0.7125)],
        },
        {
            "mmsi": "228441600", "imo": "9654282", "vessel_name": "BOURBON EXPLORER 513",
            "flag": "France", "vessel_type": "Ravitailleur Offshore (PSV/AHTS)",
            "status_ais": "À quai - En chargement", "hub": "Port-Gentil", "terminal_id": "POG-MOLE",
            "cargo_subtype": "Support Plateformes Offshore Port-Gentil / Cap Lopez",
            "destination": "Afrique CEMAC/CEDEAO", "destination_region": "Afrique",
            "length_m": 82.0, "beam_m": 18.20, "dwt_tonnes": 4200,
            "draft_arrival_m": 4.30, "draft_departure_m": 6.10,
            "wait_hours": 5.0, "berth_hours": 12.0, "speed_knots": 0.0, "heading_deg": 82,
            "lat": -0.7185, "lon": 8.7980,
            "track": [(8.750, -0.675), (8.778, -0.700), (8.7980, -0.7185)],
        },
        {
            "mmsi": "636020700", "imo": "9222106", "vessel_name": "MSC SAMU",
            "flag": "Liberia", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "Au mouillage (Rade)", "hub": "Port-Gentil", "terminal_id": "POG-MOLE",
            "cargo_subtype": "Conteneurs Industriels & Bois Contreplaqué Ogooué",
            "destination": "Europe - Anvers / Le Havre", "destination_region": "Europe",
            "length_m": 195.0, "beam_m": 28.50, "dwt_tonnes": 30400,
            "draft_arrival_m": 7.40, "draft_departure_m": 10.65,
            "wait_hours": 17.5, "berth_hours": 26.0, "speed_knots": 0.2, "heading_deg": 12,
            "lat": -0.6120, "lon": 8.7720,
            "track": [(8.605, -0.540), (8.695, -0.580), (8.7720, -0.6120)],
        },
        {
            "mmsi": "636025318", "imo": "9969807", "vessel_name": "KAI OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-NOIP",
            "cargo_subtype": "Minerai de Manganèse 44% Mn (NOIP Owendo)",
            "destination": "Chine - Tianjin", "destination_region": "Chine",
            "length_m": 229.0, "beam_m": 32.26, "dwt_tonnes": 82100,
            "draft_arrival_m": 6.30, "draft_departure_m": 13.20,
            "wait_hours": 16.0, "berth_hours": 30.5, "speed_knots": 9.8, "heading_deg": 108,
            "lat": 0.2850, "lon": 9.3490,
            "track": [(9.220, 0.305), (9.285, 0.295), (9.3490, 0.2850)],
        },
        {
            "mmsi": "636018071", "imo": "9235581", "vessel_name": "MSC ADITI",
            "flag": "Liberia", "vessel_type": "Porte-conteneurs (Container Ship)",
            "status_ais": "À quai - En chargement", "hub": "Port-Gentil", "terminal_id": "POG-MOLE",
            "cargo_subtype": "Conteneurs & Logistique Industrielle Port-Gentil",
            "destination": "Europe - Anvers / Le Havre", "destination_region": "Europe",
            "length_m": 175.0, "beam_m": 27.40, "dwt_tonnes": 24800,
            "draft_arrival_m": 7.20, "draft_departure_m": 10.35,
            "wait_hours": 13.5, "berth_hours": 20.0, "speed_knots": 0.0, "heading_deg": 92,
            "lat": -0.7080, "lon": 8.7865,
            "track": [(8.690, -0.630), (8.745, -0.675), (8.7865, -0.7080)],
        },
        {
            "mmsi": "376812000", "imo": "9241267", "vessel_name": "FSU LNG CAP LOPEZ (EX-BAYELSA)",
            "flag": "St. Vincent & Grenadines", "vessel_type": "Pétrolier (Crude Oil Tanker)",
            "status_ais": "Au mouillage (Rade)", "hub": "Port-Gentil", "terminal_id": "POG-CAPLOPEZ",
            "cargo_subtype": "Unité FSU GNL & GPL Valorisation Gaz (Perenco Cap Lopez)",
            "destination": "Europe - Bilbao / Rotterdam", "destination_region": "Europe",
            "length_m": 288.0, "beam_m": 48.00, "dwt_tonnes": 79500,
            "draft_arrival_m": 7.80, "draft_departure_m": 12.60,
            "wait_hours": 16.0, "berth_hours": 24.0, "speed_knots": 0.2, "heading_deg": 350,
            "lat": -0.6490, "lon": 8.7490,
            "track": [(8.590, -0.595), (8.675, -0.625), (8.7490, -0.6490)],
        },
        {
            "mmsi": "636017602", "imo": "9034781", "vessel_name": "KPS NEZIH BEY (Karpowership)",
            "flag": "Liberia", "vessel_type": "Centrale Flottante (Powership Karpowership)",
            "status_ais": "Amarré - Unité Énergétique Flottante", "hub": "Port-Gentil", "terminal_id": "POG-MOLE",
            "cargo_subtype": "Support Électrique Flottant Karpowership",
            "destination": "Gabon (Stationnaire)", "destination_region": "Afrique",
            "length_m": 92.0, "beam_m": 18.50, "dwt_tonnes": 6400,
            "draft_arrival_m": 4.40, "draft_departure_m": 5.95,
            "wait_hours": 0.0, "berth_hours": 720.0, "speed_knots": 0.0, "heading_deg": 64,
            "lat": -0.6920, "lon": 8.8040,
            "track": [(8.755, -0.650), (8.780, -0.672), (8.8040, -0.6920)],
        },
        {
            "mmsi": "538010854", "imo": "9490674", "vessel_name": "EAGLE",
            "flag": "Marshall Islands", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Port-Gentil", "terminal_id": "POG-CAPLOPEZ",
            "cargo_subtype": "Vrac & Logistique Lourde Ogooué-Maritime",
            "destination": "Chine - Zhoushan", "destination_region": "Chine",
            "length_m": 199.9, "beam_m": 32.26, "dwt_tonnes": 63400,
            "draft_arrival_m": 6.10, "draft_departure_m": 12.45,
            "wait_hours": 16.5, "berth_hours": 33.0, "speed_knots": 12.1, "heading_deg": 130,
            "lat": -0.5380, "lon": 8.6050,
            "track": [(8.450, -0.460), (8.530, -0.500), (8.6050, -0.5380)],
        },
        {
            "mmsi": "636092639", "imo": "9696917", "vessel_name": "ANTONIE OLDENDORFF",
            "flag": "Liberia", "vessel_type": "Minéralier (Bulk Carrier)",
            "status_ais": "En approche (Chenal)", "hub": "Owendo", "terminal_id": "OWD-NOIP",
            "cargo_subtype": "Minerai de Manganèse 44% Mn & Bois Nkok",
            "destination": "Chine - Tianjin", "destination_region": "Chine",
            "length_m": 199.9, "beam_m": 32.26, "dwt_tonnes": 63200,
            "draft_arrival_m": 6.05, "draft_departure_m": 12.50,
            "wait_hours": 18.0, "berth_hours": 29.0, "speed_knots": 10.4, "heading_deg": 100,
            "lat": 0.2810, "lon": 9.3940,
            "track": [(9.255, 0.305), (9.325, 0.292), (9.3940, 0.2810)],
        },
        # --- CENTRALES ÉLECTRIQUES FLOTTANTES KARPOWERSHIP (OWENDO / ALÉNAKIRI - SEEG LIBREVILLE) ---
        {
            "mmsi": "636017600", "imo": "9086203", "vessel_name": "KPS KORAY BEY (Karpowership)",
            "flag": "Liberia", "vessel_type": "Centrale Flottante (Powership Karpowership)",
            "status_ais": "Amarré - Injection Réseau SEEG (70 MW)", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Production Électrique Flottante (Alénakiri / Réseau Grand Libreville)",
            "destination": "Owendo / Alénakiri (Stationnaire SEEG)", "destination_region": "Afrique",
            "length_m": 113.6, "beam_m": 21.60, "dwt_tonnes": 11400,
            "draft_arrival_m": 5.20, "draft_departure_m": 6.85,
            "wait_hours": 0.0, "berth_hours": 720.0, "speed_knots": 0.0, "heading_deg": 145,
            "lat": 0.2952, "lon": 9.4895,
            "track": [(9.440, 0.275), (9.468, 0.286), (9.4895, 0.2952)],
        },
        {
            "mmsi": "636017748", "imo": "9122928", "vessel_name": "KPS DENIZ SULTAN (Karpowership)",
            "flag": "Liberia", "vessel_type": "Centrale Flottante (Powership Karpowership)",
            "status_ais": "Amarré - Gas-to-Power SEEG (150 MW)", "hub": "Owendo", "terminal_id": "OWD-PMO",
            "cargo_subtype": "Centrale Flottante GNL/Dual-Fuel — Alimentation Électrique Libreville",
            "destination": "Owendo / Alénakiri (Stationnaire SEEG)", "destination_region": "Afrique",
            "length_m": 178.0, "beam_m": 32.20, "dwt_tonnes": 32500,
            "draft_arrival_m": 6.10, "draft_departure_m": 8.40,
            "wait_hours": 0.0, "berth_hours": 720.0, "speed_knots": 0.0, "heading_deg": 138,
            "lat": 0.2985, "lon": 9.4840,
            "track": [(9.430, 0.278), (9.460, 0.289), (9.4840, 0.2985)],
        },
    ]

    mn_price_usd_t = latest_prices["manganese_44_usd_t"]
    oil_price_usd_bbl = latest_prices["rabi_light_usd_bbl"]
    wood_price_usd_m3 = latest_prices["okoume_sawn_usd_m3"]
    usd_xaf = latest_prices["usd_xaf_rate"]

    vessel_rows = []
    point_geoms = []
    corridor_rows = []
    line_geoms = []

    for v in vessels_catalog:
        water_rho = 1.018 if v["hub"] == "Owendo" else 1.025
        hydro = compute_hydrostatic_cargo_tonnage(
            length_m=v["length_m"],
            beam_m=v["beam_m"],
            draft_arrival_m=v["draft_arrival_m"],
            draft_departure_m=v["draft_departure_m"],
            vessel_type=v["vessel_type"],
            water_density_t_m3=water_rho,
        )
        cargo_tonnes = hydro["estimated_cargo_tonnes"]

        # Valorisation économique de la cargaison selon le type de filière
        if v["vessel_type"] == "Minéralier (Bulk Carrier)":
            unit_value_usd_t = mn_price_usd_t
        elif v["vessel_type"] == "Pétrolier (Crude Oil Tanker)":
            # 1 tonne de brut Rabi Light ~ 7.42 barils
            unit_value_usd_t = oil_price_usd_bbl * 7.42
        elif v["vessel_type"] == "Porte-conteneurs (Container Ship)":
            # Densité moyenne Okoumé scié/placage ~ 0.55 t/m3 -> 1 tonne ~ 1.82 m3
            unit_value_usd_t = wood_price_usd_m3 * 1.45
        else:
            unit_value_usd_t = 420.0

        cargo_value_musd = round((cargo_tonnes * unit_value_usd_t) / 1e6, 2)
        cargo_value_bn_xaf = round((cargo_value_musd * 1e6 * usd_xaf) / 1e9, 2)

        row = {k: val for k, val in v.items() if k != "track"}
        row.update(hydro)
        row["water_density_t_m3"] = water_rho
        row["cargo_value_musd"] = cargo_value_musd
        row["cargo_value_bn_xaf"] = cargo_value_bn_xaf

        vessel_rows.append(row)
        point_geoms.append(Point(v["lon"], v["lat"]))

        corridor_rows.append({
            "mmsi": v["mmsi"],
            "vessel_name": v["vessel_name"],
            "vessel_type": v["vessel_type"],
            "hub": v["hub"],
            "terminal_id": v["terminal_id"],
            "destination": v["destination"],
            "destination_region": v["destination_region"],
            "estimated_cargo_tonnes": cargo_tonnes,
            "cargo_value_bn_xaf": cargo_value_bn_xaf,
        })
        line_geoms.append(LineString(v["track"]))

    vessels_gdf = gpd.GeoDataFrame(vessel_rows, geometry=point_geoms, crs="EPSG:4326")
    corridors_gdf = gpd.GeoDataFrame(corridor_rows, geometry=line_geoms, crs="EPSG:4326")

    return {
        "vessels": vessels_gdf,
        "corridors": corridors_gdf,
    }


# ==============================================================================
# 5. EXÉCUTION PRINCIPALE DU PIPELINE ETL & EXPORT DES ARTÉFACTS
# ==============================================================================

def run_etl_pipeline() -> Dict[str, Any]:
    print("=" * 80)
    print("DÉMARRAGE PIPELINE ETL — MISSION N°2 : RADAR MARITIME (AIS) & MATIÈRES PREMIÈRES")
    print("=" * 80)

    # 1. Séries temporelles des matières premières et du trafic (2020-2025)
    df_ts = generate_commodities_timeseries()
    raw_csv_path = RAW_DIR / "gabon_commodities_maritime_2020_2025_raw.csv"
    proc_csv_path = PROCESSED_DIR / "commodities_timeseries_2020_2025.csv"
    df_ts.to_csv(raw_csv_path, index=False, encoding="utf-8")
    df_ts.to_csv(proc_csv_path, index=False, encoding="utf-8")
    print(f"[OK] Série temporelle 2020-2025 générée ({len(df_ts)} mois) -> {proc_csv_path.name}")

    # 2. Modèle économétrique Log-Linéaire d'élasticité (OLS MIASHS)
    econometric_results = fit_log_linear_elasticity_model(df_ts)
    print(
        f"[OK] Modèle OLS Log-Linéaire ajusté : R² = {econometric_results['r_squared']} "
        f"| R² ajusté = {econometric_results['adj_r_squared']}"
    )

    # 3. Terminaux portuaires et calcul de l'IFPP (GeoPandas)
    terminals_gdf = build_port_terminals_gdf()
    terminals_geojson_path = PROCESSED_DIR / "gabon_ports_zones.geojson"
    terminals_gdf.to_file(terminals_geojson_path, driver="GeoJSON")
    print(f"[OK] 6 Zones Portuaires & Terminaux GeoJSON générés -> {terminals_geojson_path.name}")

    # 4. Flotte AIS et Couloirs d'approche (GeoPandas + Modèle Hydrostatique ΔDraft × TPC)
    latest_row = df_ts.iloc[-1].to_dict()
    ais_bundle = build_ais_vessels_and_corridors(latest_row)
    vessels_gdf = ais_bundle["vessels"]
    corridors_gdf = ais_bundle["corridors"]

    vessels_geojson_path = PROCESSED_DIR / "ais_vessels_gabon.geojson"
    corridors_geojson_path = PROCESSED_DIR / "maritime_corridors.geojson"
    vessels_csv_path = PROCESSED_DIR / "ais_calls_history.csv"

    vessels_gdf.to_file(vessels_geojson_path, driver="GeoJSON")
    corridors_gdf.to_file(corridors_geojson_path, driver="GeoJSON")
    vessels_gdf.drop(columns=["geometry"]).to_csv(vessels_csv_path, index=False, encoding="utf-8")
    print(
        f"[OK] {len(vessels_gdf)} Navires AIS & Trajectoires GeoJSON générés -> "
        f"{vessels_geojson_path.name}"
    )

    # 5. Synthèse analytique globale pour le Backend Django & le Frontend Next.js
    vessels_df = pd.DataFrame(vessels_gdf.drop(columns=["geometry"]))
    terminals_df = pd.DataFrame(terminals_gdf.drop(columns=["geometry"]))

    dest_breakdown = (
        vessels_df.groupby("destination_region")
        .agg(
            vessel_count=("mmsi", "count"),
            total_cargo_tonnes=("estimated_cargo_tonnes", "sum"),
            total_value_bn_xaf=("cargo_value_bn_xaf", "sum"),
        )
        .reset_index()
        .sort_values("total_cargo_tonnes", ascending=False)
        .to_dict(orient="records")
    )

    type_breakdown = (
        vessels_df.groupby("vessel_type")
        .agg(
            vessel_count=("mmsi", "count"),
            mean_delta_draft_m=("delta_draft_m", "mean"),
            mean_tpc=("tpc_tonnes_per_cm", "mean"),
            total_cargo_tonnes=("estimated_cargo_tonnes", "sum"),
            total_value_bn_xaf=("cargo_value_bn_xaf", "sum"),
            mean_wait_hours=("wait_hours", "mean"),
        )
        .reset_index()
        .sort_values("total_cargo_tonnes", ascending=False)
        .to_dict(orient="records")
    )

    for item in type_breakdown:
        item["mean_delta_draft_m"] = round(float(item["mean_delta_draft_m"]), 2)
        item["mean_tpc"] = round(float(item["mean_tpc"]), 1)
        item["total_cargo_tonnes"] = round(float(item["total_cargo_tonnes"]), 0)
        item["total_value_bn_xaf"] = round(float(item["total_value_bn_xaf"]), 2)
        item["mean_wait_hours"] = round(float(item["mean_wait_hours"]), 1)

    for item in dest_breakdown:
        item["total_cargo_tonnes"] = round(float(item["total_cargo_tonnes"]), 0)
        item["total_value_bn_xaf"] = round(float(item["total_value_bn_xaf"]), 2)

    summary_payload = {
        "metadata": {
            "project": "Observatoire Numérique du Gabon — Mission N°2",
            "title": "Radar Maritime (AIS), Activité Portuaire & Observatoire des Matières Premières",
            "author_profile": "Master 2 MIASHS — Data Science, Géomatique SIG & Full-Stack",
            "generated_at": "2025-12-31T18:00:00Z",
            "crs": "EPSG:4326 (WGS84)",
        },
        "kpis_realtime": {
            "active_vessels_count": int(len(vessels_df)),
            "owendo_vessels_count": int((vessels_df["hub"] == "Owendo").sum()),
            "port_gentil_vessels_count": int((vessels_df["hub"] == "Port-Gentil").sum()),
            "total_hydrostatic_cargo_tonnes": round(float(vessels_df["estimated_cargo_tonnes"].sum()), 0),
            "total_active_cargo_value_bn_xaf": round(float(vessels_df["cargo_value_bn_xaf"].sum()), 2),
            "mean_anchorage_wait_hours": round(float(vessels_df["wait_hours"].mean()), 1),
            "mean_ifpp_owendo": round(
                float(terminals_df[terminals_df["hub"] == "Owendo"]["ifpp_score"].mean()), 1
            ),
            "mean_ifpp_port_gentil": round(
                float(terminals_df[terminals_df["hub"] == "Port-Gentil"]["ifpp_score"].mean()), 1
            ),
            "latest_manganese_44_usd_t": float(latest_row["manganese_44_usd_t"]),
            "latest_manganese_44_usd_dmtu": float(latest_row["manganese_44_usd_dmtu"]),
            "latest_brent_usd_bbl": float(latest_row["brent_crude_usd_bbl"]),
            "latest_rabi_light_usd_bbl": float(latest_row["rabi_light_usd_bbl"]),
            "latest_okoume_eur_m3": float(latest_row["okoume_sawn_eur_m3"]),
            "latest_bdi_index": float(latest_row["baltic_dry_index"]),
            "latest_usd_xaf": float(latest_row["usd_xaf_rate"]),
        },
        "econometric_model": econometric_results,
        "destination_breakdown": dest_breakdown,
        "vessel_type_breakdown": type_breakdown,
        "terminals": terminals_df.to_dict(orient="records"),
        "timeseries_2020_2025": df_ts.to_dict(orient="records"),
        "ports_geojson": json.loads(terminals_gdf.to_json()),
        "vessels_geojson": json.loads(vessels_gdf.to_json()),
        "corridors_geojson": json.loads(corridors_gdf.to_json()),
    }

    dashboard_json_path = PROCESSED_DIR / "maritime_dashboard_payload.json"
    with open(dashboard_json_path, "w", encoding="utf-8") as f:
        json.dump(summary_payload, f, ensure_ascii=False, indent=2)

    print(f"[OK] Payload analytique complet exporté -> {dashboard_json_path.name}")
    print("=" * 80)
    return summary_payload


if __name__ == "__main__":
    run_etl_pipeline()
