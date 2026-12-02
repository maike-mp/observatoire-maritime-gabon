"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import fallbackData from "../data/maritime_dashboard_payload.json";
import type { VesselRecord, TerminalRecord } from "../components/MaritimeRadarMap";
import ObservatoryShowcasePortal from "../components/ObservatoryShowcasePortal";

const MaritimeRadarMap = dynamic(() => import("../components/MaritimeRadarMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[560px] rounded-xl bg-slate-900/80 border border-slate-800 flex flex-col items-center justify-center gap-3">
      <div className="w-9 h-9 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
      <p className="text-xs text-slate-300 font-medium">
        Chargement de la cartographie AIS Gabon (Owendo, Alénakiri &amp; Cap Lopez)...
      </p>
    </div>
  ),
});

const LIVE_API_ENDPOINT = "/api/live-maritime";

type PageKey =
  | "portal_vitrine"
  | "radar"
  | "terminals_registry"
  | "commodities"
  | "macro_gdp"
  | "hybrid_online_ml"
  | "linkedin_local";

const DEFAULT_BENCHMARKS = [
  {
    year: 2020,
    gdp_nominal_bn_xaf: 8950.0,
    fob_exports_total_bn_xaf: 3071.5,
    exports_to_gdp_pct: 34.3,
    state_total_budget_revenue_bn_xaf: 1765.0,
    state_fiscal_export_take_bn_xaf: 715.0,
    fiscal_take_to_gdp_pct: 8.0,
    effective_tax_royalty_rate_pct: 23.3,
    source_reference: "DGEPF Gabon / BEAC / LFR 2020",
  },
  {
    year: 2021,
    gdp_nominal_bn_xaf: 10820.0,
    fob_exports_total_bn_xaf: 4248.2,
    exports_to_gdp_pct: 39.3,
    state_total_budget_revenue_bn_xaf: 2040.0,
    state_fiscal_export_take_bn_xaf: 985.0,
    fiscal_take_to_gdp_pct: 9.1,
    effective_tax_royalty_rate_pct: 23.2,
    source_reference: "DGEPF Gabon / BEAC / LFI 2021",
  },
  {
    year: 2022,
    gdp_nominal_bn_xaf: 12940.0,
    fob_exports_total_bn_xaf: 6351.8,
    exports_to_gdp_pct: 49.1,
    state_total_budget_revenue_bn_xaf: 2590.0,
    state_fiscal_export_take_bn_xaf: 1520.0,
    fiscal_take_to_gdp_pct: 11.7,
    effective_tax_royalty_rate_pct: 23.9,
    source_reference: "DGEPF Gabon / BEAC / LFR 2022",
  },
  {
    year: 2023,
    gdp_nominal_bn_xaf: 12180.0,
    fob_exports_total_bn_xaf: 5368.4,
    exports_to_gdp_pct: 44.1,
    state_total_budget_revenue_bn_xaf: 2645.0,
    state_fiscal_export_take_bn_xaf: 1275.0,
    fiscal_take_to_gdp_pct: 10.5,
    effective_tax_royalty_rate_pct: 23.7,
    source_reference: "DGEPF Gabon / BEAC / LFI 2023",
  },
  {
    year: 2024,
    gdp_nominal_bn_xaf: 12420.0,
    fob_exports_total_bn_xaf: 5562.0,
    exports_to_gdp_pct: 44.8,
    state_total_budget_revenue_bn_xaf: 2730.0,
    state_fiscal_export_take_bn_xaf: 1335.0,
    fiscal_take_to_gdp_pct: 10.7,
    effective_tax_royalty_rate_pct: 24.0,
    source_reference: "DGEPF Gabon / BEAC / LFI 2024",
  },
  {
    year: 2025,
    gdp_nominal_bn_xaf: 12650.0,
    fob_exports_total_bn_xaf: 5400.6,
    exports_to_gdp_pct: 42.7,
    state_total_budget_revenue_bn_xaf: 2810.0,
    state_fiscal_export_take_bn_xaf: 1296.0,
    fiscal_take_to_gdp_pct: 10.2,
    effective_tax_royalty_rate_pct: 24.0,
    source_reference: "Cadrage Macro-Budgétaire Gabon 2025",
  },
];

export default function MaritimeObservatoryPage() {
  const [activePage, setActivePage] = useState<PageKey>("radar");
  const [dashboard, setDashboard] = useState<any>(fallbackData);
  const [apiConnected, setApiConnected] = useState<boolean>(false);

  // Thème : Bleu Nuit Lumineux par défaut ou Black Mode (Noir profond OLED)
  const [blackMode, setBlackMode] = useState<boolean>(false);

  // Filtres Carte Radar AIS
  const [focusHub, setFocusHub] = useState<"ALL" | "Owendo" | "Port-Gentil">("ALL");
  const [vesselTypeFilter, setVesselTypeFilter] = useState<string>("ALL");
  const [flagFilter, setFlagFilter] = useState<string>("ALL");
  const [onlyMpaFilter, setOnlyMpaFilter] = useState<boolean>(false);
  const [showCorridors, setShowCorridors] = useState<boolean>(true);
  const [selectedVessel, setSelectedVessel] = useState<VesselRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Identité maritime officielle GFW v3 chargée à la demande au clic sur un navire
  const [vesselIdentity, setVesselIdentity] = useState<any>(null);
  const [loadingIdentity, setLoadingIdentity] = useState<boolean>(false);
  const identityCacheRef = useRef<Map<string, any>>(new Map());

  // Paramètres du Simulateur Macro-Économique & Portuaire
  const [mnShockPct, setMnShockPct] = useState<number>(12);
  const [oilShockPct, setOilShockPct] = useState<number>(5);
  const [woodShockPct, setWoodShockPct] = useState<number>(10);
  const [callsShockPct, setCallsShockPct] = useState<number>(8);
  const [bdiShockPct, setBdiShockPct] = useState<number>(0);
  const [waitReductionHours, setWaitReductionHours] = useState<number>(6);

  // Paramètres du Calculateur Interactif de Jaugeage Hydrostatique (Draft Survey)
  const [calcLength, setCalcLength] = useState<number>(229.0);
  const [calcBeam, setCalcBeam] = useState<number>(32.26);
  const [calcDraftArr, setCalcDraftArr] = useState<number>(6.40);
  const [calcDraftDep, setCalcDraftDep] = useState<number>(13.15);
  const [calcVesselType, setCalcVesselType] = useState<string>("Minéralier (Bulk Carrier)");
  const [calcHub, setCalcHub] = useState<"Owendo" | "Port-Gentil">("Owendo");

  // Sélecteur de série sur la page Matières Premières
  const [selectedCommodityMetric, setSelectedCommodityMetric] = useState<
    "manganese" | "oil" | "wood" | "bdi"
  >("manganese");

  // Détection automatique du mode Local (localhost / 127.0.0.1) vs Version Publique
  const [isLocalEnv, setIsLocalEnv] = useState<boolean>(false);
  const [previewPublicMode, setPreviewPublicMode] = useState<boolean>(false);
  const [selectedPostIndex, setSelectedPostIndex] = useState<number>(0);
  const [copiedPost, setCopiedPost] = useState<boolean>(false);
  const [copiedComment, setCopiedComment] = useState<boolean>(false);

  // Contrôle du Flux Continu API Temps Réel (Next.js Serverless sur Vercel & Local)
  const [livePollingEnabled, setLivePollingEnabled] = useState<boolean>(true);
  const [pollIntervalSec] = useState<number>(30);
  const [tickCount, setTickCount] = useState<number>(0);
  const [lastSyncTime, setLastSyncTime] = useState<string>("--:--:--");
  const [isRefreshingLive, setIsRefreshingLive] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      const params = new URLSearchParams(window.location.search);
      const localDetected =
        host === "localhost" ||
        host === "127.0.0.1" ||
        params.get("studio") === "1";
      setIsLocalEnv(localDetected);

      if (params.get("page") === "portail" || params.get("view") === "portail") {
        setActivePage("portal_vitrine");
      }

      const savedBlack = window.localStorage.getItem("gabon_obs_black_mode");
      if (savedBlack === "1") {
        setBlackMode(true);
      }
    }
  }, []);

  const toggleBlackMode = () => {
    const nextVal = !blackMode;
    setBlackMode(nextVal);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("gabon_obs_black_mode", nextVal ? "1" : "0");
    }
  };

  const allVessels: VesselRecord[] = useMemo(() => {
    if (dashboard?.vessels && Array.isArray(dashboard.vessels)) {
      return dashboard.vessels;
    }
    if (dashboard?.vessels_geojson?.features) {
      return dashboard.vessels_geojson.features.map((f: any) => f.properties as VesselRecord);
    }
    return [];
  }, [dashboard]);

  useEffect(() => {
    if (allVessels.length === 0) {
      setSelectedVessel(null);
      return;
    }
    if (!selectedVessel) {
      setSelectedVessel(allVessels[0]);
    } else {
      const updated = allVessels.find((v) => v.mmsi === selectedVessel.mmsi);
      setSelectedVessel(updated || allVessels[0]);
    }
  }, [allVessels]);

  const fetchLiveMaritime = async (force = false) => {
    try {
      setIsRefreshingLive(true);
      const url = force
        ? `${LIVE_API_ENDPOINT}?force=1&t=${Date.now()}`
        : `${LIVE_API_ENDPOINT}?t=${Date.now()}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setDashboard(data);
      setApiConnected(true);
      setTickCount((prev) => prev + 1);
      const serverTime =
        data?.live_telemetry?.server_time_libreville ||
        new Date().toLocaleTimeString("fr-FR");
      setLastSyncTime(serverTime);
    } catch {
      setApiConnected(false);
    } finally {
      setIsRefreshingLive(false);
    }
  };

  useEffect(() => {
    fetchLiveMaritime(false);

    let intervalId: any = null;
    if (livePollingEnabled) {
      intervalId = setInterval(() => fetchLiveMaritime(false), pollIntervalSec * 1000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [livePollingEnabled, pollIntervalSec]);

  useEffect(() => {
    const vid = selectedVessel?.vessel_id_gfw;
    if (!vid) {
      setVesselIdentity(null);
      setLoadingIdentity(false);
      return;
    }
    const cached = identityCacheRef.current.get(vid);
    if (cached) {
      setVesselIdentity(cached);
      setLoadingIdentity(false);
      return;
    }
    let active = true;
    setLoadingIdentity(true);
    setVesselIdentity(null);
    fetch(`/api/gfw-vessel?id=${encodeURIComponent(vid)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data?.ok) {
          identityCacheRef.current.set(vid, data);
          setVesselIdentity(data);
        } else {
          setVesselIdentity(null);
        }
      })
      .catch(() => {
        if (active) setVesselIdentity(null);
      })
      .finally(() => {
        if (active) setLoadingIdentity(false);
      });
    return () => {
      active = false;
    };
  }, [selectedVessel?.vessel_id_gfw]);

  const filteredVessels = useMemo(() => {
    return allVessels.filter((v) => {
      const matchHub = focusHub === "ALL" || v.hub === focusHub;
      const matchType = vesselTypeFilter === "ALL" || v.vessel_type === vesselTypeFilter;
      const matchFlag = flagFilter === "ALL" || v.flag === flagFilter;
      const matchMpa = !onlyMpaFilter || Boolean(v.in_mpa);
      const matchQuery =
        !searchQuery.trim() ||
        v.vessel_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.mmsi.includes(searchQuery) ||
        v.flag.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (v.port_name_gfw || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.cargo_subtype.toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.destination.toLowerCase().includes(searchQuery.toLowerCase());
      return matchHub && matchType && matchFlag && matchMpa && matchQuery;
    });
  }, [allVessels, focusHub, vesselTypeFilter, flagFilter, onlyMpaFilter, searchQuery]);

  const liveSimulation = useMemo(() => {
    const econ = dashboard.econometric_model;
    const base = econ.baseline_monthly_averages_2025;
    const coefs: Record<string, number> = {};
    econ.coefficients.forEach((c: any) => {
      coefs[c.parameter] = c.estimate;
    });

    const mMn = Math.max(0.2, 1 + mnShockPct / 100);
    const mOil = Math.max(0.2, 1 + oilShockPct / 100);
    const mWood = Math.max(0.2, 1 + woodShockPct / 100);
    const mCalls = Math.max(0.3, 1 + callsShockPct / 100);
    const mBdi = Math.max(0.3, 1 + bdiShockPct / 100);
    const fluidityBonus = 1 + 0.0045 * waitReductionHours;

    const baseAnnual = base.annual_revenue_bn_xaf;
    const baseMn = baseAnnual * (base.manganese_revenue_share_pct / 100);
    const baseOil = baseAnnual * (base.oil_revenue_share_pct / 100);
    const baseWood = baseAnnual * (base.wood_revenue_share_pct / 100);

    const freightDrag = Math.pow(mBdi, coefs.elasticity_bdi_freight || -0.02);

    const simMn = baseMn * mMn * Math.pow(mCalls, 0.85) * fluidityBonus * freightDrag;
    const simOil = baseOil * mOil * Math.pow(mCalls, 0.65) * fluidityBonus;
    const simWood = baseWood * mWood * Math.pow(mCalls, 0.9) * fluidityBonus * freightDrag;

    const simTotalAnnual = simMn + simOil + simWood;
    const deltaAnnual = simTotalAnnual - baseAnnual;
    const deltaPct = (deltaAnnual / baseAnnual) * 100;

    const logMult =
      (coefs.elasticity_manganese_price || 0.35) * Math.log(mMn) +
      (coefs.elasticity_brent_price || 0.52) * Math.log(mOil) +
      (coefs.elasticity_okoume_price || 0.11) * Math.log(mWood) +
      (coefs.elasticity_vessel_calls || 0.78) * Math.log(mCalls * fluidityBonus) +
      (coefs.elasticity_bdi_freight || -0.02) * Math.log(mBdi);

    const olsPredictedAnnual = baseAnnual * Math.exp(logMult);

    const terminalsSim = (dashboard.terminals as TerminalRecord[]).map((t: any) => {
      const newWait = Math.max(3.0, t.mean_wait_hours - waitReductionHours);
      const refWait = t.ref_wait_hours || 36.0;
      const maxRate = t.max_handling_rate_tph || t.handling_rate_tph * 1.2;
      const waitPen = Math.exp(-0.42 * (newWait / refWait));
      const effFac = Math.pow(t.handling_rate_tph / maxRate, 0.28);
      const adjRho = Math.min(
        0.95,
        Math.max(
          0.15,
          t.berth_occupancy_ratio * Math.pow(mCalls, 0.35) * (1 - 0.012 * waitReductionHours)
        )
      );
      const congFac = 1 - 0.22 * Math.pow(adjRho, 2);
      const simIfpp = Math.min(99.0, Math.max(25.0, 100.0 * waitPen * effFac * congFac));

      return {
        ...t,
        simulated_wait_hours: Number(newWait.toFixed(1)),
        simulated_ifpp: Number(simIfpp.toFixed(1)),
        ifpp_gain: Number((simIfpp - t.ifpp_score).toFixed(1)),
      };
    });

    return {
      baseAnnual: Number(baseAnnual.toFixed(1)),
      simTotalAnnual: Number(simTotalAnnual.toFixed(1)),
      olsPredictedAnnual: Number(olsPredictedAnnual.toFixed(1)),
      deltaAnnual: Number(deltaAnnual.toFixed(1)),
      deltaPct: Number(deltaPct.toFixed(2)),
      simMonthly: Number((simTotalAnnual / 12).toFixed(2)),
      simMn: Number(simMn.toFixed(1)),
      simOil: Number(simOil.toFixed(1)),
      simWood: Number(simWood.toFixed(1)),
      customsRoyalties: Number((simTotalAnnual * 0.24).toFixed(1)),
      gdpGabonBnXaf: 12650.0,
      fobShareOfGdpPct: Number(((simTotalAnnual / 12650.0) * 100).toFixed(1)),
      fiscalShareOfGdpPct: Number((((simTotalAnnual * 0.24) / 12650.0) * 100).toFixed(1)),
      simMnPrice: Number((base.manganese_44_usd_t * mMn).toFixed(2)),
      simOilPrice: Number((base.rabi_light_usd_bbl * mOil).toFixed(2)),
      simWoodPrice: Number((base.okoume_sawn_eur_m3 * mWood).toFixed(2)),
      simCallsMonthly: Number((base.total_vessel_calls * mCalls).toFixed(1)),
      terminalsSim,
    };
  }, [
    dashboard,
    mnShockPct,
    oilShockPct,
    woodShockPct,
    callsShockPct,
    bdiShockPct,
    waitReductionHours,
  ]);

  const hybridOnline = useMemo(() => {
    if (dashboard?.hybrid_online_learning) {
      return dashboard.hybrid_online_learning;
    }
    return {
      architecture_mode:
        "Hybride MIASHS : Batch OLS Macro-Budgétaire + Online RLS/Kalman Portuaire",
      step_count: Math.max(1, tickCount),
      forgetting_factor_lambda: 0.97,
      rls_parameters: {
        theta_0_base_wait_h: 4.28,
        theta_1_berth_occupancy_weight: 21.85,
        theta_2_wave_height_weight: 3.52,
      },
      latest_prediction: {
        step: Math.max(1, tickCount),
        timestamp: lastSyncTime,
        observed_wait_h: 24.4,
        predicted_wait_h: 24.25,
        abs_error_h: 0.15,
        cov_trace: 0.42,
        kalman_rho_komo: 1.0181,
        cusum_stat: 0.18,
      },
      kalman_hydrostatic_calibration: {
        estimated_komo_density_t_m3: 1.0181,
        reference_open_sea_density_t_m3: 1.025,
        kalman_gain: 0.082,
        density_correction_factor_pct: -0.67,
      },
      drift_detection_cusum: {
        cusum_statistic: 0.18,
        threshold: 2.2,
        drift_alert: false,
        regime_status: "Régime Stationnaire & Convergence Nominale",
      },
      convergence_history: [
        { step: 1, observed_wait_h: 25.1, predicted_wait_h: 23.8, abs_error_h: 1.3, cov_trace: 2.8 },
        { step: 2, observed_wait_h: 24.8, predicted_wait_h: 24.1, abs_error_h: 0.7, cov_trace: 1.9 },
        { step: 3, observed_wait_h: 24.5, predicted_wait_h: 24.2, abs_error_h: 0.3, cov_trace: 1.2 },
        { step: 4, observed_wait_h: 24.4, predicted_wait_h: 24.25, abs_error_h: 0.15, cov_trace: 0.7 },
      ],
    };
  }, [dashboard, tickCount, lastSyncTime]);

  const draftSurveyResult = useMemo(() => {
    const cWpMap: Record<string, number> = {
      "Minéralier (Bulk Carrier)": 0.86,
      "Pétrolier (Crude Oil Tanker)": 0.88,
      "Porte-conteneurs (Container Ship)": 0.76,
      "Ravitailleur Offshore (PSV/AHTS)": 0.79,
      "Centrale Flottante (Powership Karpowership)": 0.85,
    };
    const cWp = cWpMap[calcVesselType] || 0.84;
    const kalmanRho =
      hybridOnline?.kalman_hydrostatic_calibration?.estimated_komo_density_t_m3 || 1.018;
    const rho = calcHub === "Owendo" ? kalmanRho : 1.025;
    const areaWp = calcLength * calcBeam * cWp;
    const tpc = (areaWp * rho) / 100.0;
    const deltaDraftM = Math.max(0, calcDraftDep - calcDraftArr);
    const grossDisplacement = deltaDraftM * 100.0 * tpc * (rho / 1.025);
    const netCargoTonnes = grossDisplacement * 0.965;

    return {
      cWp,
      rho: Number(rho.toFixed(5)),
      areaWp: Number(areaWp.toFixed(1)),
      tpc: Number(tpc.toFixed(2)),
      deltaDraftM: Number(deltaDraftM.toFixed(2)),
      grossDisplacement: Math.round(grossDisplacement),
      netCargoTonnes: Math.round(netCargoTonnes),
    };
  }, [calcLength, calcBeam, calcDraftArr, calcDraftDep, calcVesselType, calcHub, hybridOnline]);

  const macroBenchmarks = dashboard?.macro_official_benchmarks_db || DEFAULT_BENCHMARKS;
  const timeseries: any[] = dashboard.timeseries_2020_2025 || [];

  const linkedinPosts = useMemo(() => {
    const kpis = dashboard.kpis_realtime;
    return [
      {
        id: "post-grand-public-vulgarisation",
        targetAudience: "Grand Public, Citoyens Gabonais, Étudiants, Médias & Entrepreneurs",
        title:
          "Publication #1 (Grand Public / Vulgarisation) — Comprendre comment les navires qui quittent Owendo et Port-Gentil font vivre l'économie du Gabon",
        content: `Quand on observe le littoral depuis Libreville, Owendo ou Port-Gentil, de grands navires sont régulièrement visibles au mouillage ou à quai. Mais que transportent-ils exactement, vers quels pays partent-ils, et que rapportent-ils concrètement à l'économie du Gabon ?

Pour répondre de manière claire et accessible à ces questions, l'Observatoire Numérique du Gabon met en ligne son deuxième outil public : une carte interactive permettant de suivre en direct l'activité de nos ports et de nos matières premières.

Voici ce que cet outil permet de comprendre simplement :

1. Visualiser les navires présents dans nos eaux :
La carte interactive recense les ${kpis.active_vessels_count} grandes unités opérant autour d'Owendo et de Port-Gentil. On y retrouve les vraquiers qui chargent le manganèse extrait à Moanda (tels que les navires Jacob H ou Paul Oldendorff), les pétroliers et unités de stockage au Cap Lopez (Aframax Rio, MT Dim, FSO Mayumba, FSU LNG Cap Lopez), les porte-conteneurs qui exportent le bois transformé de la zone de Nkok (MSC Lara III, CMA CGM Trocadero, Maersk Cambridge), ainsi que les centrales électriques flottantes Karpowership (Koray Bey et Deniz Sultan) amarrées à Owendo pour alimenter le réseau électrique de Libreville.

2. Mesurer les quantités de matières premières qui quittent le pays :
Sans attendre la publication des bilans annuels plusieurs mois plus tard, la plateforme calcule de combien de mètres chaque navire s'enfonce dans l'eau entre son arrivée à vide et son départ : plus la cargaison est lourde, plus le navire s'enfonce. Ce calcul physique permet d'estimer immédiatement les milliers de tonnes de manganèse, de pétrole ou de bois chargées (${kpis.total_hydrostatic_cargo_tonnes.toLocaleString("fr-FR")} tonnes actives suivies) et de visualiser les pays acheteurs (Chine, Europe, Inde, Afrique).

3. Distinguer le chiffre d'affaires des entreprises et l'argent qui rentre dans les caisses de l'État :
Il est fréquent d'entendre parler de milliers de milliards de francs CFA sans savoir à qui reviennent ces sommes. La plateforme sépare clairement deux réalités :
- D'un côté, la valeur totale des marchandises vendues à l'étranger par les entreprises installées au Gabon représente environ ${liveSimulation.simTotalAnnual} milliards de FCFA par an (soit ${liveSimulation.fobShareOfGdpPct} % du PIB du pays). Cet argent sert principalement aux entreprises à couvrir leurs coûts d'exploitation, les salaires, le transport ferroviaire et les investissements industriels.
- De l'autre côté, sur ces ventes, l'État gabonais perçoit environ ${liveSimulation.customsRoyalties} milliards de FCFA par an sous forme d'impôts, de taxes douanières et de redevances (soit ${liveSimulation.fiscalShareOfGdpPct} % du PIB). C'est cette part publique qui alimente le budget de l'État pour financer les infrastructures, la santé, l'éducation et les services publics.

4. Simuler soi-même l'impact d'une hausse ou d'une baisse des prix mondiaux :
Grâce à des curseurs interactifs accessibles sur téléphone comme sur ordinateur, chaque citoyen, étudiant ou entrepreneur peut faire varier le prix mondial du pétrole, du manganèse ou du bois et observer instantanément l'effet sur les recettes du pays et sur le temps d'attente des bateaux au port.

La vocation de l'Observatoire Numérique du Gabon est de rendre les données économiques nationales visuelles, transparentes et compréhensibles par tous.

Le lien d'accès gratuit à la plateforme interactive est disponible dans le premier commentaire ci-dessous.

#Gabon #Libreville #Owendo #PortGentil #Economie #Transparence #Education #Numerique #Afrique #CEMAC`,
        firstComment: `Accès direct à la plateforme interactive (compatible téléphone et ordinateur) : https://observatoire-maritime-gabon.vercel.app/\n\nCode source et documentation méthodologique en libre accès (Open Source) : https://github.com/maike-mp/observatoire-maritime-gabon`,
      },
      {
        id: "post-global-observatoire",
        targetAudience: "Décideurs Publics, COMILOG / Eramet, OPRAG, Perenco, Arise IIP, Banques CEMAC",
        title:
          "Publication #2 (Institutionnelle) — Synthèse Globale : Trafic Maritime AIS, Matières Premières et Modélisation Hybride",
        content: `Dans une économie ouverte comme celle du Gabon, plus de 85 % des échanges extérieurs transitent par deux façades maritimes stratégiques : le complexe portuaire d'Owendo dans l'Estuaire du Komo (minerai de manganèse de Moanda, bois transformé de la ZES de Nkok, conteneurs et centrales électriques flottantes à Alénakiri) et le pôle de Port-Gentil / Cap Lopez (pétrole brut Rabi Light, condensats, projet GNL et logistique offshore).

Alors que les statistiques commerciales et douanières sont habituellement consolidées avec plusieurs mois de décalage, les navires émettent en continu leur position, leur vitesse et leur tirant d'eau via les signaux AIS.

L'Observatoire Numérique du Gabon déploie aujourd'hui son deuxième module d'analyse géospatiale et économétrique, qui croise l'activité portuaire avec les cours mondiaux des matières premières gabonaises (Manganèse 44 % Mn, Pétrole Brent et Rabi Light, Bois Okoumé scié et placage).

L'architecture de la plateforme repose sur quatre piliers :

1. Jaugeage hydrostatique par tirant d'eau (Draft Survey AIS) :
Pour chacune des ${kpis.active_vessels_count} unités répertoriées par leurs numéros IMO et MMSI officiels (vraquiers Oldendorff et Jacob H, pétroliers Aframax Rio et MT Dim, unités FSO Mayumba et FSU LNG Cap Lopez, porte-conteneurs MSC Lara III et CMA CGM Trocadero, ravitailleurs Bourbon et centrales flottantes Karpowership Koray Bey et Deniz Sultan), le tonnage embarqué est estimé à partir de l'enfoncement du navire entre l'arrivée sur lest et le départ chargé, multiplié par son coefficient TPC (Tonnes Par Centimètre d'enfoncement). Un Filtre de Kalman corrige en continu l'écart de densité entre l'eau saumâtre de l'Estuaire du Komo à Owendo (${hybridOnline.kalman_hydrostatic_calibration.estimated_komo_density_t_m3} t/m3) et l'eau océanique au Cap Lopez (1,025 t/m3), pour un volume actif jaugé de ${kpis.total_hydrostatic_cargo_tonnes.toLocaleString("fr-FR")} tonnes.

2. Modélisation de la congestion en rade par file d'attente d'Erlang-C :
Calcul d'un Indice de Fluidité et de Performance Portuaire (IFPP) sur les six terminaux (Port Minéralier COMILOG, Nouveau Port International d'Owendo Arise, Owendo Container Terminal, Rade du Komo, Terminal du Cap Lopez et Port Môle de Port-Gentil) permettant de quantifier l'impact d'une réduction du temps d'attente en rade (-${waitReductionHours} heures simulées) sur la cadence annuelle d'exportation.

3. Cadrage macro-budgétaire et distinction entre chiffre d'affaires exporté et recettes de l'État :
Sur la base d'un référentiel historique consolidé (2020-2025, données DGEPF, BEAC et Lois de Finances), le simulateur distingue la valeur marchande brute des exportations FOB (${liveSimulation.simTotalAnnual} milliards FCFA par an dans le scénario simulé, soit ${liveSimulation.fobShareOfGdpPct} % du PIB nominal de 12 650 milliards FCFA) et les recettes fiscales, douanières et pétrolières nettes qui reviennent effectivement au budget de l'État gabonais (${liveSimulation.customsRoyalties} milliards FCFA par an, soit ${liveSimulation.fiscalShareOfGdpPct} % du PIB).

4. Architecture Data Science hybride (Batch OLS et Online Learning RLS) :
Afin d'éviter le sur-apprentissage sur le bruit de marché à court terme, les élasticités macro-économiques de long terme sont estimées par Moindres Carrés Ordinaires matriciels (OLS, R² = ${dashboard.econometric_model.r_squared}) sur séries mensuelles consolidées, tandis qu'un algorithme d'apprentissage incrémental en ligne (Moindres Carrés Récursifs avec facteur d'oubli lambda = ${hybridOnline.forgetting_factor_lambda}) adapte en continu la prédiction du temps d'attente en rade (${hybridOnline.latest_prediction.predicted_wait_h} heures) en fonction de l'occupation des quais et de la houle marine en direct.

Le lien vers l'application web et le dépôt Open Source figurent dans le premier commentaire.

#Gabon #DataScience #MIASHS #Econometrie #SIG #Geomatique #Owendo #PortGentil #Manganese #Petrole #ZESNkok #CEMAC #Python #Django`,
        firstComment: `Plateforme interactive en ligne (Observatoire Numérique du Gabon - Mission II) : https://observatoire-maritime-gabon.vercel.app/\n\nCode source Open Source (Python GeoPandas, Django REST Framework, Next.js, Modèles Hydrostatique, Erlang-C, OLS & RLS/Kalman) : https://github.com/maike-mp/observatoire-maritime-gabon`,
      },
      {
        id: "post-manganese-owendo",
        targetAudience: "COMILOG / Eramet, Arise P&L (NOIP), OPRAG, SETRAG",
        title:
          "Publication #3 (Mine & Logistique) — Manganèse de Moanda et Bois de Nkok au Complexe Portuaire d'Owendo",
        content: `La compétitivité du minerai de manganèse gabonais (Moanda) et du bois transformé de la Zone Économique Spéciale de Nkok repose directement sur la synchronisation logistique entre le chemin de fer Transgabonais et les quais du complexe portuaire d'Owendo (Port Minéralier PMO, Nouveau Port International NOIP et terminal à conteneurs OCT).

Le deuxième module de l'Observatoire Numérique du Gabon propose une modélisation cartographique et physique dédiée à l'Estuaire du Komo.

Trois enseignements opérationnels se dégagent de cet outil :

Premièrement, l'application des équations d'hydrostatique navale aux signaux AIS permet d'évaluer de manière autonome le tonnage chargé sur chaque vraquier ou porte-conteneurs. Sur un minéralier de classe Kamsarmax comme le Paul Oldendorff (IMO 9540871, 229 mètres de long pour 32,26 mètres de large), une variation de tirant d'eau de 6,40 mètres à l'arrivée sur lest à 13,15 mètres au départ chargé (+6,75 mètres d'enfoncement) correspond, après prise en compte de la densité saumâtre de l'Estuaire du Komo (${hybridOnline.kalman_hydrostatic_calibration.estimated_komo_density_t_m3} t/m3) et déduction des eaux de ballast, à une cargaison nette d'environ 41 800 tonnes de minerai.

Deuxièmement, le couplage d'un modèle stochastique de file d'attente M/M/c (Erlang-C) avec un estimateur par Moindres Carrés Récursifs en ligne (Online RLS) quantifie comment la réduction du temps d'attente en rade améliore l'Indice de Fluidité et de Performance Portuaire (IFPP) et réduit les coûts d'immobilisation des navires.

Troisièmement, le croisement de ces flux physiques avec les séries de prix sur 72 mois (Manganèse 44 % Mn simulé à ${liveSimulation.simMnPrice} USD/t, Bois Okoumé scié et placage à ${liveSimulation.simWoodPrice} EUR/m3) permet de mesurer en temps réel la contribution de la filière manganèse (${liveSimulation.simMn} milliards FCFA) et de la filière bois (${liveSimulation.simWood} milliards FCFA) à la valeur totale exportée.

Les liens vers le tableau de bord interactif et le code source ouvert sont disponibles dans le premier commentaire.

#Gabon #Owendo #Manganese #COMILOG #Eramet #OPRAG #AriseIIP #ZESNkok #SupplyChain #DataScience #MIASHS #Modelisation`,
        firstComment: `Accès direct au tableau de bord maritime (zoom Owendo / Estuaire du Komo) : https://observatoire-maritime-gabon.vercel.app/\n\nCode source et modèles mathématiques (Open Source) : https://github.com/maike-mp/observatoire-maritime-gabon`,
      },
      {
        id: "post-oil-cap-lopez",
        targetAudience: "Perenco, Assala Energy, Gabon Oil Company, Ministère du Pétrole",
        title:
          "Publication #4 (Hydrocarbures & Énergie) — Terminal du Cap Lopez et Centrales Flottantes à Owendo",
        content: `Le Terminal du Cap Lopez et la Baie de Port-Gentil (Ogooué-Maritime) constituent le centre névralgique du Gabon pour l'exportation du brut Rabi Light et le développement de la filière gazière, en complément des infrastructures électriques flottantes déployées dans l'Estuaire du Komo.

À travers son deuxième volet, l'Observatoire Numérique du Gabon modélise l'activité maritime et énergétique sur ces deux pôles :

1. Suivi différencié des actifs énergétiques et offshore :
La cartographie AIS intègre à la fois les pétroliers long-courriers (tels que le Suezmax MT Dim IMO 9446374 et l'Aframax Rio IMO 9273844), les unités flottantes de stockage et de liquéfaction de Perenco (FSO Mayumba IMO 8420127 et FSU LNG Cap Lopez IMO 9241267), les navires de support offshore opérant depuis le Port Môle de Port-Gentil (Bourbon Liberty 252 et Bourbon Explorer 513), ainsi que les centrales électriques flottantes Karpowership (Koray Bey IMO 9086203 et Deniz Sultan IMO 9122928) amarrées à Owendo / Alénakiri pour alimenter le réseau SEEG du Grand Libreville.

2. Économétrie des recettes d'exportation et cadrage budgétaire :
Sur 72 mois d'observations consolidées (2020-2025), le modèle Log-Linéaire mesure l'élasticité de la valeur exportée aux variations du baril de Brent et de Rabi Light (${liveSimulation.simOilPrice} USD/bbl) ainsi qu'aux conditions océanographiques en direct (houle Open-Meteo Marine au Cap Lopez). Le chiffre d'affaires annuel à l'export de la filière pétrolière s'établit à ${liveSimulation.simOil} milliards FCFA dans le scénario simulé, contribuant aux ${liveSimulation.customsRoyalties} milliards FCFA de recettes fiscales, douanières et de partage de production qui reviennent annuellement au budget de l'État gabonais.

La plateforme interactive et le dépôt Open Source sont accessibles via le premier commentaire.

#PortGentil #CapLopez #Gabon #Petrole #RabiLight #Perenco #AssalaEnergy #Offshore #DataScience #MIASHS #Geomatique`,
        firstComment: `Accès direct à la carte interactive (zoom Port-Gentil & Terminal du Cap Lopez) : https://observatoire-maritime-gabon.vercel.app/\n\nCode source Open Source : https://github.com/maike-mp/observatoire-maritime-gabon`,
      },
      {
        id: "post-hybrid-ml-architecture",
        targetAudience: "Directeurs Data Science, Économistes DGEPF / BEAC, Ingénieurs Machine Learning",
        title:
          "Publication #5 (Méthodologie Data Science) — Pourquoi combiner Batch OLS et Online Learning RLS ?",
        content: `Quelle architecture statistique adopter pour modéliser simultanément des flux maritimes AIS à haute fréquence et des agrégats macro-budgétaires nationaux ?

Dans le cadre de son deuxième module dédié au trafic portuaire et aux matières premières, l'Observatoire Numérique du Gabon a retenu une architecture hybride à deux vitesses afin de respecter la fréquence propre à chaque phénomène physique et économique :

1. Échelle macro-budgétaire (basse fréquence) : Modèle Batch OLS sur référentiel historique consolidé (2020-2025)
Les recettes fiscales et douanières de l'État gabonais (environ 1 296 à 1 435 milliards FCFA par an issus des exportations maritimes, soit près de 10,5 % du PIB nominal de 12 650 milliards FCFA) se constatent à fréquence mensuelle ou trimestrielle. Ré-entraîner un modèle macro-économique en continu sur des fluctuations intra-journalières conduirait à sur-apprendre le bruit à court terme et à déstabiliser les paramètres structurels. L'estimateur par Moindres Carrés Ordinaires matriciels (OLS) sur 72 observations mensuelles consolidées garantit des élasticités robustes et interprétables (R² = ${dashboard.econometric_model.r_squared}).

2. Échelle opérationnelle portuaire (haute fréquence AIS et météo marine) : Moindres Carrés Récursifs (RLS) et Filtre de Kalman
À l'inverse, sur la rade d'Owendo et au Cap Lopez, chaque manoeuvre d'accostage et chaque relevé océanographique (hauteur de houle en direct via Open-Meteo Marine) constituent une observation physique immédiate :
- Un algorithme de Moindres Carrés Récursifs avec facteur d'oubli exponentiel (lambda = ${hybridOnline.forgetting_factor_lambda}) met à jour séquentiellement le vecteur de paramètres prédisant la durée d'attente en rade sans retraiter l'intégralité de l'historique.
- Un Filtre de Kalman unidimensionnel calibre la densité de l'eau saumâtre dans l'Estuaire du Komo (${hybridOnline.kalman_hydrostatic_calibration.estimated_komo_density_t_m3} t/m3) injectée dans la formule hydrostatique de jaugeage par tirant d'eau (ΔDraft × TPC).
- Un test séquentiel CUSUM contrôle les résidus de prédiction afin de détecter toute rupture de cadence portuaire.

Le code complet de cette architecture hybride est ouvert et consultable via le lien en premier commentaire.

#DataScience #MachineLearning #OnlineLearning #KalmanFilter #Econometrie #MIASHS #Gabon #CEMAC #Python #Django`,
        firstComment: `Laboratoire interactif (Modèles OLS, RLS, Filtre de Kalman & Calculateur Hydrostatique) : https://observatoire-maritime-gabon.vercel.app/\n\nDépôt GitHub Open Source : https://github.com/maike-mp/observatoire-maritime-gabon`,
      },
    ];
  }, [dashboard, liveSimulation, waitReductionHours, hybridOnline]);

  const handleCopyPost = () => {
    const text = linkedinPosts[selectedPostIndex]?.content || "";
    navigator.clipboard.writeText(text);
    setCopiedPost(true);
    setTimeout(() => setCopiedPost(false), 2500);
  };

  const handleCopyComment = () => {
    const text = linkedinPosts[selectedPostIndex]?.firstComment || "";
    navigator.clipboard.writeText(text);
    setCopiedComment(true);
    setTimeout(() => setCopiedComment(false), 2500);
  };

  const showLinkedinTab = isLocalEnv && !previewPublicMode;

  const PAGES_NAV: {
    key: PageKey;
    label: string;
    subtitle: string;
    activeClass: string;
  }[] = [
    {
      key: "portal_vitrine",
      label: "Portail (Tous les Travaux)",
      subtitle: "Climat, Maritime & 9 Provinces",
      activeClass: "bg-slate-100 text-slate-950 border-white",
    },
    {
      key: "radar",
      label: "Carte Radar AIS",
      subtitle: "Cartographie & Fiche Navire",
      activeClass: "bg-emerald-500 text-slate-950 border-emerald-400",
    },
    {
      key: "terminals_registry",
      label: `Terminaux & Flotte (${allVessels.length})`,
      subtitle: "Infrastructure & AIS Temps Réel",
      activeClass: "bg-amber-400 text-slate-950 border-amber-300",
    },
    {
      key: "commodities",
      label: "Matières Premières",
      subtitle: "Cours 2020-2025 × Trafic",
      activeClass: "bg-rose-500 text-white border-rose-400",
    },
    {
      key: "macro_gdp",
      label: "PIB & Loi de Finances",
      subtitle: "Simulateur XAF & Historique",
      activeClass: "bg-sky-400 text-slate-950 border-sky-300",
    },
    {
      key: "hybrid_online_ml",
      label: "Modèles RLS & Kalman",
      subtitle: "Apprentissage En Ligne",
      activeClass: "bg-purple-500 text-white border-purple-400",
    },
    ...(showLinkedinTab
      ? [
          {
            key: "linkedin_local" as PageKey,
            label: "Studio LinkedIn (Local)",
            subtitle: "Visible sur localhost",
            activeClass: "bg-emerald-400 text-slate-950 border-emerald-300",
          },
        ]
      : []),
  ];

  // Thème équilibré : Bleu Nuit Lumineux (par défaut) vs Black Mode (Noir profond OLED)
  const bgMain = blackMode ? "bg-[#010204]" : "bg-[#060d1a]";
  const bgHeader = blackMode
    ? "bg-[#04060a]/95 border-slate-800/80"
    : "bg-slate-950/90 border-slate-800/80";
  const bgCard = blackMode
    ? "bg-[#080b11] border-slate-800/90"
    : "bg-slate-900/80 border-slate-800/90";
  const bgSubCard = blackMode
    ? "bg-[#030508] border-slate-800/80"
    : "bg-slate-950/90 border-slate-800/90";

  return (
    <div className={`min-h-screen flex flex-col ${bgMain} text-slate-100 transition-colors`}>
      {/* Bandeau supérieur aux couleurs du Gabon */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#009E60] via-[#FCD116] to-[#3A75C4]" />

      {/* En-tête moderne et soigné */}
      <header className={`border-b ${bgHeader} backdrop-blur-xl sticky top-0 z-40`}>
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3.5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Observatoire Numérique du Gabon — Mission II
                </span>
                <span className="px-2 py-0.5 text-[10px] font-medium rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {apiConnected
                    ? `API Temps Réel Actif (${lastSyncTime} Libreville | #${tickCount})`
                    : "Connexion API Temps Réel..."}
                </span>
                {dashboard?.live_telemetry?.gfw_satellite_ais && (
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border ${
                      dashboard.live_telemetry.gfw_satellite_ais.connected
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/35"
                    }`}
                  >
                    {dashboard.live_telemetry.gfw_satellite_ais.connected
                      ? `Global Fishing Watch (Satellite AIS) : ${dashboard.live_telemetry.gfw_satellite_ais.unique_vessels_count} navires | ${dashboard.live_telemetry.gfw_satellite_ais.total_port_visits_30d} escales/30j`
                      : dashboard.live_telemetry.gfw_satellite_ais.status_code === "api_key_missing"
                      ? "Global Fishing Watch : Token GFW_API_TOKEN à configurer"
                      : "Global Fishing Watch : Connexion..."}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => fetchLiveMaritime(true)}
                  disabled={isRefreshingLive}
                  className="px-2.5 py-0.5 text-[10px] font-semibold rounded-md border bg-emerald-500/20 text-emerald-200 border-emerald-500/40 hover:bg-emerald-500 hover:text-slate-950 transition disabled:opacity-50"
                >
                  {isRefreshingLive ? "Interrogation..." : "Actualiser Direct"}
                </button>
                <button
                  type="button"
                  onClick={() => setLivePollingEnabled(!livePollingEnabled)}
                  className={`px-2.5 py-0.5 text-[10px] font-semibold rounded-md border transition ${
                    livePollingEnabled
                      ? "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700"
                      : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                  }`}
                >
                  {livePollingEnabled ? "Auto (30s) : ON" : "Auto : Pause"}
                </button>
                <button
                  type="button"
                  onClick={toggleBlackMode}
                  className={`px-2.5 py-0.5 text-[10px] font-semibold rounded-md border transition ${
                    blackMode
                      ? "bg-slate-100 text-slate-950 border-white"
                      : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
                  }`}
                >
                  {blackMode ? "Black Mode : ON" : "Black Mode : OFF"}
                </button>
              </div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white mt-1">
                Radar Maritime (AIS), Activité Portuaire &amp; Observatoire des Matières Premières
              </h1>
            </div>

            {/* Résumé Macro Compact */}
            <div
              className={`flex flex-wrap items-center gap-3 border px-3.5 py-2 rounded-xl text-xs ${bgSubCard}`}
            >
              <div>
                <span className="text-slate-400 block text-[10px]">PIB Nominal Gabon</span>
                <span className="font-mono font-bold text-white">12 650 Mds XAF</span>
              </div>
              <div className="h-6 w-px bg-slate-800" />
              <div>
                <span className="text-slate-400 block text-[10px]">CA Export FOB</span>
                <span className="font-mono font-bold text-emerald-300">
                  {liveSimulation.simTotalAnnual} Mds ({liveSimulation.fobShareOfGdpPct}% PIB)
                </span>
              </div>
              <div className="h-6 w-px bg-slate-800" />
              <div>
                <span className="text-slate-400 block text-[10px]">Recettes Fiscales État</span>
                <span className="font-mono font-bold text-sky-300">
                  {liveSimulation.customsRoyalties} Mds ({liveSimulation.fiscalShareOfGdpPct}% PIB)
                </span>
              </div>
            </div>
          </div>

          {/* Barre de Navigation Multi-Pages moderne et lisible (sans icônes sur les boutons) */}
          <nav
            className={`grid grid-cols-2 sm:grid-cols-3 ${
              showLinkedinTab ? "lg:grid-cols-7" : "lg:grid-cols-6"
            } gap-2 pt-1`}
          >
            {PAGES_NAV.map((item) => {
              const isActive = activePage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActivePage(item.key)}
                  className={`px-3.5 py-2 rounded-xl text-left transition border ${
                    isActive
                      ? `${item.activeClass} shadow-md font-bold`
                      : `${bgCard} text-slate-300 hover:bg-slate-800/80 hover:border-slate-700`
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{item.label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        isActive ? "opacity-85 font-medium" : "text-slate-400"
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Contenu Principal */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
        {/* Bandeau de 6 KPIs Stratégiques 100 % Données Réelles (Direct + Références Officielles) */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span>Flotte Satellite AIS</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                GFW LIVE
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white font-mono">
              {allVessels.length}{" "}
              <span className="text-[11px] font-sans font-normal text-slate-400">
                {allVessels.length > 1 ? "navires" : "navire"}
              </span>
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-amber-300 font-medium truncate">
              {dashboard.kpis_realtime.owendo_vessels_count} Owendo /{" "}
              {dashboard.kpis_realtime.port_gentil_vessels_count} POG
              {dashboard?.kpis_realtime?.total_port_visits_30d
                ? ` • ${dashboard.kpis_realtime.total_port_visits_30d} escales/30j`
                : ""}
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span className="truncate">Houle Marine</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                LIVE
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-sky-300 font-mono">
              {dashboard?.live_telemetry?.marine_owendo?.wave_height_m !== undefined &&
              dashboard?.live_telemetry?.marine_owendo?.wave_height_m !== null
                ? `${dashboard.live_telemetry.marine_owendo.wave_height_m} m`
                : "--"}
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-slate-400 truncate">
              Owendo • Cap Lopez :{" "}
              <span className="text-slate-200 font-semibold">
                {dashboard?.live_telemetry?.marine_cap_lopez?.wave_height_m !== undefined &&
                dashboard?.live_telemetry?.marine_cap_lopez?.wave_height_m !== null
                  ? `${dashboard.live_telemetry.marine_cap_lopez.wave_height_m} m`
                  : "--"}
              </span>
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span className="truncate">Brent / Rabi Light</span>
              <span
                className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                  dashboard?.live_telemetry?.brent_market?.live
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {dashboard?.live_telemetry?.brent_market?.live ? "LIVE" : "RÉF."}
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white font-mono">
              {dashboard?.live_telemetry?.brent_market?.brent_usd_bbl ??
                dashboard.kpis_realtime.latest_brent_usd_bbl}{" "}
              <span className="text-[11px] font-sans font-normal text-slate-400">$/bbl</span>
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-rose-300/90 truncate">
              Rabi Light :{" "}
              {dashboard?.live_telemetry?.brent_market?.rabi_light_usd_bbl ??
                dashboard.kpis_realtime.latest_rabi_light_usd_bbl}{" "}
              $ (Yahoo BZ=F)
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span className="truncate">Change USD / XAF</span>
              <span
                className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                  dashboard?.live_telemetry?.fx_market?.live
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {dashboard?.live_telemetry?.fx_market?.live ? "LIVE" : "RÉF."}
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-emerald-300 font-mono">
              {dashboard?.live_telemetry?.fx_market?.usd_xaf ??
                dashboard.kpis_realtime.latest_usd_xaf}{" "}
              <span className="text-[11px] font-sans font-normal text-slate-400">FCFA</span>
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-slate-400 truncate">
              Open ER-API • EUR fixe 655,96
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span className="truncate">Manganèse 44%</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                MENSUEL
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white font-mono">
              {dashboard.kpis_realtime.latest_manganese_44_usd_t}{" "}
              <span className="text-[11px] font-sans font-normal text-slate-400">USD/t</span>
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-amber-300/90 truncate">
              Réf. officielle (Moanda / Owendo)
            </div>
          </div>

          <div className={`border rounded-xl p-3 sm:p-4 shadow-md ${bgCard}`}>
            <div className="text-[11px] sm:text-xs text-slate-400 mb-1 flex items-center justify-between gap-1">
              <span className="truncate">Bois Okoumé</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                MENSUEL
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white font-mono">
              {dashboard.kpis_realtime.latest_okoume_eur_m3}{" "}
              <span className="text-[11px] font-sans font-normal text-slate-400">EUR/m³</span>
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] text-emerald-300/90 truncate">
              Réf. officielle (ZES Nkok / OCT)
            </div>
          </div>
        </section>

        {/* =====================================================================
            PAGE 0 : PORTAIL VITRINE DE L'OBSERVATOIRE (TOUS LES TRAVAUX)
           ===================================================================== */}
        {activePage === "portal_vitrine" && (
          <ObservatoryShowcasePortal
            onOpenMaritimeModule={(target) => setActivePage((target as PageKey) || "radar")}
            blackMode={blackMode}
            kpisRealtime={dashboard.kpis_realtime}
            liveSimulation={liveSimulation}
          />
        )}

        {/* =====================================================================
            PAGE 1 : CARTE RADAR AIS GABON & FICHE TECHNIQUE HYDROSTATIQUE
           ===================================================================== */}
        {activePage === "radar" && (
          <div className="space-y-4">
            {/* Barre de filtres par Port (recentrage automatique) et par Filière */}
            <div
              className={`border rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 ${bgCard}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {/* Filtres Portuaires avec recentrage automatique de la carte */}
                <span className="text-xs font-semibold text-slate-400 mr-1">Port :</span>
                {[
                  { key: "ALL", label: "Tous les Ports", activeBg: "bg-emerald-500 text-slate-950" },
                  {
                    key: "Owendo",
                    label: "Owendo / Libreville",
                    activeBg: "bg-amber-400 text-slate-950",
                  },
                  {
                    key: "Port-Gentil",
                    label: "Port-Gentil / Cap Lopez",
                    activeBg: "bg-rose-500 text-white",
                  },
                ].map((hBtn) => (
                  <button
                    key={hBtn.key}
                    type="button"
                    onClick={() => setFocusHub(hBtn.key as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      focusHub === hBtn.key
                        ? `${hBtn.activeBg} shadow-sm`
                        : `${bgSubCard} text-slate-300 border hover:border-slate-700`
                    }`}
                  >
                    {hBtn.label}
                  </button>
                ))}

                <span className="text-slate-700 mx-1">|</span>
                <span className="text-xs font-semibold text-slate-400 mr-1">Filière :</span>
                {[
                  { key: "ALL", label: `Toutes (${allVessels.length})` },
                  {
                    key: "Centrale Flottante (Powership Karpowership)",
                    label: "Karpowership (SEEG)",
                  },
                  { key: "Minéralier (Bulk Carrier)", label: "Minéraliers" },
                  { key: "Pétrolier (Crude Oil Tanker)", label: "Pétroliers & GNL" },
                  { key: "Porte-conteneurs (Container Ship)", label: "Porte-conteneurs" },
                  { key: "Ravitailleur Offshore (PSV/AHTS)", label: "Offshore / Loitering" },
                  { key: "Navire de Pêche (Satellite AIS)", label: "Pêche ZEE" },
                ].map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setVesselTypeFilter(btn.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      vesselTypeFilter === btn.key
                        ? "bg-sky-400 text-slate-950 font-bold shadow-sm"
                        : `${bgSubCard} text-slate-300 border hover:border-slate-700`
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCorridors}
                    onChange={(e) => setShowCorridors(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                  />
                  Trajectoires AIS
                </label>
                <button
                  type="button"
                  onClick={() => setActivePage("terminals_registry")}
                  className="text-xs font-semibold text-sky-400 hover:text-sky-300 underline"
                >
                  Registre AIS en direct ({allVessels.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8">
                <MaritimeRadarMap
                  vessels={filteredVessels}
                  portsGeoJson={dashboard.ports_geojson}
                  corridorsGeoJson={dashboard.corridors_geojson}
                  selectedVessel={selectedVessel}
                  onSelectVessel={(v) => setSelectedVessel(v)}
                  focusHub={focusHub}
                  onChangeFocusHub={(h) => setFocusHub(h)}
                  vesselTypeFilter={vesselTypeFilter}
                  showCorridors={showCorridors}
                  blackMode={blackMode}
                />
              </div>

              {/* Fiche Technique du Navire AIS Réel OU Moniteur Temps Réel ZEE Gabon */}
              <div
                className={`lg:col-span-4 border rounded-xl p-5 flex flex-col justify-between shadow-xl ${bgCard}`}
              >
                {selectedVessel ? (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                      <div>
                        <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          MMSI {selectedVessel.mmsi} • SATELLITE AIS (GFW)
                        </span>
                        <h2 className="text-lg font-bold text-white mt-1.5">
                          {selectedVessel.vessel_name}
                        </h2>
                        <p className="text-xs text-slate-400">
                          Pavillon : <span className="text-slate-200">{selectedVessel.flag}</span> •{" "}
                          <span className="text-amber-300 font-medium">
                            {selectedVessel.vessel_type}
                          </span>
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                        {selectedVessel.hub}
                      </span>
                    </div>

                    <div className={`border rounded-xl p-3.5 space-y-2 text-xs ${bgSubCard}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Statut Satellite AIS :</span>
                        <span className="font-semibold text-emerald-300 text-right">
                          {selectedVessel.status_ais}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Port / Zone GFW :</span>
                        <span className="font-semibold text-amber-300 text-right">
                          {selectedVessel.port_name_gfw || selectedVessel.terminal_id}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Position GPS réelle :</span>
                        <span className="font-mono text-slate-200">
                          {selectedVessel.lat.toFixed(4)}°, {selectedVessel.lon.toFixed(4)}°
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Distance de la côte :</span>
                        <span className="font-mono text-slate-200">
                          {selectedVessel.distance_from_shore_km ?? 0} km
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Durée mesurée :</span>
                        <span className="font-mono font-bold text-sky-300">
                          {selectedVessel.duration_hours ?? 0} heures
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Début d&apos;événement :</span>
                        <span className="font-mono text-[11px] text-slate-300">
                          {selectedVessel.event_start_utc
                            ? new Date(selectedVessel.event_start_utc).toLocaleString("fr-FR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "--"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Dernière obs. satellite :</span>
                        <span className="font-mono text-[11px] text-emerald-300">
                          {selectedVessel.last_seen_utc
                            ? new Date(selectedVessel.last_seen_utc).toLocaleString("fr-FR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "--"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                        <span className="text-slate-400">Aire Marine Protégée :</span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            selectedVessel.in_mpa
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {selectedVessel.in_mpa
                            ? `Zone AMP (WDPA #${(selectedVessel.mpa_ids || [])[0]})`
                            : "Hors AMP (ZEE Gabon)"}
                        </span>
                      </div>
                      {selectedVessel.rfmo_list && selectedVessel.rfmo_list.length > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Régions RFMO :</span>
                          <span className="text-[10px] font-mono text-sky-300 text-right">
                            {selectedVessel.rfmo_list.slice(0, 4).join(" • ")}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                        <span className="text-slate-400">Source vérifiée :</span>
                        <span className="text-[11px] font-semibold text-emerald-300 text-right">
                          {selectedVessel.data_source || "Global Fishing Watch API v3"}
                        </span>
                      </div>
                    </div>

                    {/* Identité Maritime Officielle à la demande (GFW v3 Vessel Identity Registry) */}
                    <div className={`border border-emerald-500/35 rounded-xl p-3.5 space-y-2 text-xs ${bgSubCard}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-emerald-300">
                          Registre Maritime Officiel (GFW v3)
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {loadingIdentity ? "Chargement..." : "Vérifié"}
                        </span>
                      </div>
                      {loadingIdentity ? (
                        <div className="py-2 text-[11px] text-slate-400">
                          Interrogation du registre Global Fishing Watch pour {selectedVessel.vessel_name}...
                        </div>
                      ) : vesselIdentity ? (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                              <div className="text-[10px] text-slate-400">Numéro IMO</div>
                              <div className="font-mono font-bold text-white">
                                {vesselIdentity.imo || "Non attribué"}
                              </div>
                            </div>
                            <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                              <div className="text-[10px] text-slate-400">Indicatif Radio</div>
                              <div className="font-mono font-bold text-sky-300">
                                {vesselIdentity.callsign || "N/A"}
                              </div>
                            </div>
                            <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                              <div className="text-[10px] text-slate-400">Longueur / Jauge</div>
                              <div className="font-mono font-bold text-amber-300">
                                {vesselIdentity.length_m ? `${vesselIdentity.length_m} m` : "--"} •{" "}
                                {vesselIdentity.tonnage_gt ? `${vesselIdentity.tonnage_gt} GT` : "--"}
                              </div>
                            </div>
                            <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                              <div className="text-[10px] text-slate-400">Puissance / V.Max</div>
                              <div className="font-mono font-bold text-emerald-300">
                                {vesselIdentity.engine_power_kw
                                  ? `${vesselIdentity.engine_power_kw.toLocaleString("fr-FR")} kW`
                                  : "--"}{" "}
                                {vesselIdentity.max_speed_kn ? `• ${vesselIdentity.max_speed_kn} kn` : ""}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-1 text-[11px]">
                            <span className="text-slate-400">Classe détectée :</span>
                            <span className="font-semibold text-white text-right">
                              {vesselIdentity.vessel_class_label}
                              {vesselIdentity.vessel_class_confidence_pct
                                ? ` (${vesselIdentity.vessel_class_confidence_pct} %)`
                                : ""}
                            </span>
                          </div>
                          {vesselIdentity.owners && vesselIdentity.owners.length > 0 && (
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400">Armateur registre :</span>
                              <span className="font-semibold text-amber-300 text-right max-w-[200px] truncate">
                                {vesselIdentity.owners[0]}
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          Aucune fiche complémentaire publiée pour cet identifiant.
                        </div>
                      )}
                    </div>

                    {/* Synthèse Satellite 30 jours + Météo Marine Direct */}
                    <div className={`border border-sky-500/30 rounded-xl p-3.5 space-y-2 text-xs ${bgSubCard}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sky-300">
                          Activité ZEE Gabon (30 derniers jours — GFW)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                          <div className="text-[10px] text-slate-400">Escales Port</div>
                          <div className="text-sm font-bold text-amber-300 font-mono">
                            {dashboard?.live_telemetry?.gfw_satellite_ais?.total_port_visits_30d ?? 0}
                          </div>
                        </div>
                        <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                          <div className="text-[10px] text-slate-400">Offshore</div>
                          <div className="text-sm font-bold text-sky-300 font-mono">
                            {dashboard?.live_telemetry?.gfw_satellite_ais?.total_loitering_30d ?? 0}
                          </div>
                        </div>
                        <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                          <div className="text-[10px] text-slate-400">Pêche ZEE</div>
                          <div className="text-sm font-bold text-cyan-300 font-mono">
                            {dashboard?.live_telemetry?.gfw_satellite_ais?.total_fishing_30d ?? 0}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="border-b border-slate-800 pb-3">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        Politique 100 % Données Réelles
                      </span>
                      <h2 className="text-base font-bold text-white mt-2">
                        Moniteur Satellite AIS — ZEE Gabon
                      </h2>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        Aucune position fictive n&apos;est affichée. La carte interroge Global
                        Fishing Watch API v3 (Satellite AIS) sur les ports d&apos;Owendo, Cap Lopez,
                        Port-Gentil et la ZEE du Gabon.
                      </p>
                    </div>

                    {/* État Global Fishing Watch */}
                    <div className={`border rounded-xl p-3.5 space-y-2 text-xs ${bgSubCard}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">Global Fishing Watch API v3</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            dashboard?.live_telemetry?.gfw_satellite_ais?.connected
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {dashboard?.live_telemetry?.gfw_satellite_ais?.connected
                            ? "CONNECTÉ"
                            : "EN ATTENTE"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {dashboard?.live_telemetry?.gfw_satellite_ais?.detail ||
                          "Chargement des escales et positions Satellite AIS Global Fishing Watch sur le Gabon..."}
                      </p>
                      <button
                        type="button"
                        onClick={() => fetchLiveMaritime(true)}
                        disabled={isRefreshingLive}
                        className="w-full mt-1 py-2 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition disabled:opacity-50"
                      >
                        {isRefreshingLive
                          ? "Interrogation Global Fishing Watch..."
                          : "Actualiser Global Fishing Watch maintenant"}
                      </button>
                    </div>

                    {/* Météo Marine Temps Réel Open-Meteo */}
                    <div className={`border border-sky-500/30 rounded-xl p-3.5 space-y-2.5 text-xs ${bgSubCard}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sky-300">
                          Océanographie Temps Réel (Open-Meteo)
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">Direct</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                          <div className="text-[10px] text-amber-300 font-semibold">
                            Estuaire d&apos;Owendo
                          </div>
                          <div className="text-sm font-bold text-white font-mono mt-0.5">
                            Houle :{" "}
                            {dashboard?.live_telemetry?.marine_owendo?.wave_height_m ?? "--"} m
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Mer :{" "}
                            {dashboard?.live_telemetry?.marine_owendo?.sea_surface_temp_c ?? "--"} °C
                          </div>
                        </div>
                        <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                          <div className="text-[10px] text-rose-300 font-semibold">
                            Cap Lopez / POG
                          </div>
                          <div className="text-sm font-bold text-white font-mono mt-0.5">
                            Houle :{" "}
                            {dashboard?.live_telemetry?.marine_cap_lopez?.wave_height_m ?? "--"} m
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Mer :{" "}
                            {dashboard?.live_telemetry?.marine_cap_lopez?.sea_surface_temp_c ??
                              "--"}{" "}
                            °C
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Marchés Directs */}
                    <div className={`border border-emerald-500/30 rounded-xl p-3.5 space-y-1.5 text-xs ${bgSubCard}`}>
                      <div className="font-bold text-emerald-300 mb-1">
                        Flux Financiers Temps Réel
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Brent ICE (Yahoo BZ=F) :</span>
                        <span className="font-mono font-bold text-white">
                          {dashboard?.live_telemetry?.brent_market?.brent_usd_bbl ?? "--"} USD/bbl
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Change USD / XAF (ER-API) :</span>
                        <span className="font-mono font-bold text-emerald-300">
                          {dashboard?.live_telemetry?.fx_market?.usd_xaf ?? "--"} FCFA
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {allVessels.length > 0
                      ? "Cliquez sur un navire AIS pour charger son registre IMO"
                      : "Infrastructure portuaire active (0 navire fictif)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePage("hybrid_online_ml")}
                    className="font-mono text-purple-300 hover:underline"
                  >
                    Calculateur Draft Survey
                  </button>
                </div>
              </div>
            </div>

            {/* Panneau Analytique Global Fishing Watch : Pavillons Réels & Aires Marines Protégées (AMP Gabon) */}
            {dashboard?.live_telemetry?.gfw_satellite_ais?.connected && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Répartition Réelle par Pavillon */}
                <div className={`lg:col-span-7 border rounded-xl p-5 space-y-3.5 ${bgCard}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        Répartition Réelle par Pavillon — ZEE &amp; Ports du Gabon (30 jours)
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Cliquez sur un pavillon pour filtrer directement les navires sur la carte
                        (données consolidées Satellite AIS J-3).
                      </p>
                    </div>
                    {flagFilter !== "ALL" && (
                      <button
                        type="button"
                        onClick={() => setFlagFilter("ALL")}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-400 text-slate-950"
                      >
                        Réinitialiser ({flagFilter})
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(dashboard.live_telemetry.gfw_satellite_ais.flag_breakdown || [])
                      .slice(0, 10)
                      .map((item: { flag: string; count: number; share_pct: number }) => {
                        const isSelectedFlag = flagFilter === item.flag;
                        return (
                          <button
                            key={item.flag}
                            type="button"
                            onClick={() =>
                              setFlagFilter(isSelectedFlag ? "ALL" : item.flag)
                            }
                            className={`text-left p-2.5 rounded-xl border transition ${
                              isSelectedFlag
                                ? "bg-sky-500/20 border-sky-400"
                                : `${bgSubCard} hover:border-slate-700`
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs mb-1.5">
                              <span className="font-semibold text-white truncate">
                                {item.flag}
                              </span>
                              <span className="font-mono text-[11px] text-emerald-300 font-bold">
                                {item.count} ({item.share_pct} %)
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(8, item.share_pct * 2.5))}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Souveraineté Halieutique & Aires Marines Protégées (AMP Gabon) */}
                <div className={`lg:col-span-5 border border-amber-500/30 rounded-xl p-5 flex flex-col justify-between space-y-4 ${bgCard}`}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        Souveraineté &amp; Biodiversité Marine
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {dashboard.live_telemetry.gfw_satellite_ais.date_range}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      Surveillance des Aires Marines Protégées (AMP Gabon — 26 % de la ZEE)
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Chaque position satellite est croisée automatiquement avec le registre mondial
                      des Aires Marines Protégées (WDPA) et les zones RFMO (ICCAT, CECAF, COREP).
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div className={`border rounded-xl p-3 ${bgSubCard}`}>
                        <div className="text-[10px] text-slate-400">Navires en zone AMP</div>
                        <div className="text-xl font-bold font-mono text-amber-300 mt-0.5">
                          {dashboard.live_telemetry.gfw_satellite_ais.vessels_in_mpa_count ?? 0}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          sur {allVessels.length} navires uniques
                        </div>
                      </div>
                      <div className={`border rounded-xl p-3 ${bgSubCard}`}>
                        <div className="text-[10px] text-slate-400">Pêche en zone AMP</div>
                        <div className="text-xl font-bold font-mono text-rose-400 mt-0.5">
                          {dashboard.live_telemetry.gfw_satellite_ais.fishing_in_mpa_count ?? 0}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Durée escale moy. :{" "}
                          {dashboard.live_telemetry.gfw_satellite_ais.mean_port_visit_hours ?? 0} h
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setOnlyMpaFilter(!onlyMpaFilter)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition border ${
                        onlyMpaFilter
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25"
                      }`}
                    >
                      {onlyMpaFilter
                        ? "Filtre AMP actif — Afficher toute la ZEE Gabon"
                        : "Filtrer uniquement les navires en zone AMP"}
                    </button>
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      Précision méthodologique : les données Satellite AIS Global Fishing Watch v3
                      sont consolidées à J-3 (~72 h). Les cours Brent, change USD/XAF et houle
                      Open-Meteo sont actualisés en temps réel.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =====================================================================
            PAGE 2 : TERMINAUX PORTUAIRES (IFPP ERLANG-C) & REGISTRE DES 30 NAVIRES
           ===================================================================== */}
        {activePage === "terminals_registry" && (
          <div className="space-y-6">
            <div className={`border rounded-xl p-6 ${bgCard}`}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Indice de Fluidité &amp; Performance Portuaire (IFPP — File d&apos;attente M/M/c
                    d&apos;Erlang-C)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Évaluation des 6 terminaux et rades d&apos;Owendo (Estuaire du Komo) et de
                    Port-Gentil (Cap Lopez) avec gain logistique simulé (-{waitReductionHours}h en
                    rade).
                  </p>
                </div>
                <span className="text-xs font-mono px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300">
                  IFPP_k = 100 · exp(-α W_k/W_réf) · (η_k/η_max)^β · (1 - γ ρ_k²)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {liveSimulation.terminalsSim.map((term: any) => (
                  <div
                    key={term.terminal_id}
                    className={`border rounded-xl p-4 flex flex-col justify-between hover:border-slate-700 transition ${bgSubCard}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-sky-300 border border-slate-800">
                          {term.terminal_id} • {term.hub}
                        </span>
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded ${
                            term.simulated_ifpp >= 76
                              ? "bg-emerald-500/20 text-emerald-300"
                              : term.simulated_ifpp >= 64
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          IFPP : {term.simulated_ifpp}/100{" "}
                          {term.ifpp_gain > 0 ? `(+${term.ifpp_gain})` : ""}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white leading-snug">{term.name}</h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">{term.operator}</p>
                      <p className="text-[11px] text-amber-300/90 mt-1">{term.primary_cargo}</p>
                    </div>

                    <div className="mt-3.5 pt-2.5 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-400 block">Attente Rade</span>
                        <span className="font-mono font-semibold text-white">
                          {term.simulated_wait_hours}h{" "}
                          <span className="text-[10px] text-slate-500 line-through">
                            {term.mean_wait_hours}h
                          </span>
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Cadence Quai</span>
                        <span className="font-mono font-semibold text-emerald-300">
                          {term.handling_rate_tph} t/h
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Prob. Erlang-C</span>
                        <span className="font-mono font-semibold text-sky-300">
                          {(term.erlang_c_wait_prob * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Registre Complet des 30 Navires AIS */}
            <div className={`border rounded-xl p-6 ${bgCard}`}>
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Registre Complet de la Flotte AIS &amp; Centrales Flottantes (
                    {filteredVessels.length} / {allVessels.length} unités)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Inclut les minéraliers COMILOG/NOIP, tankers du Cap Lopez, porte-conteneurs Bois
                    Nkok et les 2 centrales flottantes Karpowership (SEEG Libreville).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher navire, Karpowership, MMSI..."
                    className={`border rounded-lg px-3.5 py-2 text-xs text-white placeholder:text-slate-500 w-64 ${bgSubCard}`}
                  />
                  <select
                    value={vesselTypeFilter}
                    onChange={(e) => setVesselTypeFilter(e.target.value)}
                    className={`border rounded-lg px-3 py-2 text-xs text-slate-200 ${bgSubCard}`}
                  >
                    <option value="ALL">Toutes catégories ({allVessels.length})</option>
                    <option value="Centrale Flottante (Powership Karpowership)">
                      Karpowership (Centrale SEEG)
                    </option>
                    <option value="Minéralier (Bulk Carrier)">Minéraliers (Manganèse)</option>
                    <option value="Pétrolier (Crude Oil Tanker)">Pétroliers / GNL</option>
                    <option value="Porte-conteneurs (Container Ship)">
                      Porte-conteneurs (Bois Nkok)
                    </option>
                    <option value="Ravitailleur Offshore (PSV/AHTS)">
                      Ravitailleurs Offshore / Loitering
                    </option>
                    <option value="Navire de Pêche (Satellite AIS)">
                      Navires de Pêche (ZEE Gabon)
                    </option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                      <th className="py-3 px-3">Navire &amp; MMSI</th>
                      <th className="py-3 px-3">Hub / Port GFW</th>
                      <th className="py-3 px-3">Catégorie &amp; Source</th>
                      <th className="py-3 px-3">Statut Satellite AIS</th>
                      <th className="py-3 px-3 text-right">Durée réelle</th>
                      <th className="py-3 px-3 text-right">Côte</th>
                      <th className="py-3 px-3 text-right">Dernière obs. (UTC/LBV)</th>
                      <th className="py-3 px-3 text-center">Action Radar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredVessels.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 px-4 text-center text-slate-400">
                          <div className="font-semibold text-slate-200 mb-1">
                            Aucun navire correspondant dans les observations Satellite AIS actuelles
                          </div>
                          <div className="text-[11px] max-w-2xl mx-auto leading-relaxed">
                            Les données proviennent exclusivement de Global Fishing Watch API v3
                            (Satellite AIS sur la ZEE du Gabon — zéro donnée fictive).
                          </div>
                        </td>
                      </tr>
                    )}
                    {filteredVessels.map((v) => {
                      const isKps = v.vessel_type.includes("Karpowership");
                      const obsLabel = v.last_seen_utc
                        ? new Date(v.last_seen_utc).toLocaleString("fr-FR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--";
                      return (
                        <tr
                          key={v.mmsi}
                          className={`transition ${
                            isKps
                              ? "bg-purple-950/25 hover:bg-purple-900/30"
                              : "hover:bg-slate-800/50"
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              {v.vessel_name}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              MMSI {v.mmsi} • {v.flag}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-medium text-slate-200">{v.hub}</span>
                            <div className="text-[10px] font-mono text-slate-400">
                              {v.port_name_gfw || v.terminal_id}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-amber-300">{v.vessel_type}</div>
                            <div className="text-[10px] text-slate-400 truncate max-w-[230px]">
                              {v.cargo_subtype}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-950 border border-slate-800 text-emerald-300">
                              {v.status_ais}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-white">
                            {v.duration_hours ?? 0} h
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-slate-300">
                            {v.distance_from_shore_km ?? 0} km
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-sky-300">
                            {obsLabel}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedVessel(v);
                                setFocusHub(v.hub as any);
                                setActivePage("radar");
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500 hover:text-slate-950 transition"
                            >
                              Voir sur Carte
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            PAGE 3 : OBSERVATOIRE DES MATIÈRES PREMIÈRES & GRAPHIQUES CROISÉS
           ===================================================================== */}
        {activePage === "commodities" && (
          <div className="space-y-6">
            <div
              className={`border rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${bgCard}`}
            >
              <div>
                <h2 className="text-lg font-bold text-white">
                  Analyse Croisée : Trafic Maritime AIS (Escales Owendo &amp; Port-Gentil) × Cours
                  Mondiaux (2020–2025)
                </h2>
                <p className="text-xs text-slate-400">
                  Série mensuelle sur 72 mois (Janvier 2020 – Décembre 2025) mettant en évidence la
                  co-évolution entre cours des matières premières et rotations portuaires.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  {
                    id: "manganese",
                    label: "Manganèse 44% Mn (USD/t)",
                    color: "bg-amber-400 text-slate-950",
                  },
                  {
                    id: "oil",
                    label: "Pétrole Brut Rabi Light (USD/bbl)",
                    color: "bg-rose-500 text-white",
                  },
                  {
                    id: "wood",
                    label: "Bois Okoumé Scié ZES Nkok (EUR/m³)",
                    color: "bg-emerald-500 text-slate-950",
                  },
                  {
                    id: "bdi",
                    label: "Indice Fret Maritime (BDI)",
                    color: "bg-sky-400 text-slate-950",
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedCommodityMetric(tab.id as any)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                      selectedCommodityMetric === tab.id
                        ? tab.color
                        : `${bgSubCard} text-slate-300 border hover:bg-slate-800`
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`border rounded-xl p-6 shadow-xl ${bgCard}`}>
              {(() => {
                const metricConfig = {
                  manganese: {
                    field: "manganese_44_usd_t",
                    title: "Cours du Minerai de Manganèse 44% Mn (USD/tonne) vs Escales AIS",
                    unit: "USD/t",
                    stroke: "#f59e0b",
                    note: "Pic historique au printemps-été 2024 suite à l'arrêt de la mine GEMCO (Australie), propulsant la valorisation du minerai haute teneur de Moanda (COMILOG / NGM).",
                  },
                  oil: {
                    field: "rabi_light_usd_bbl",
                    title: "Cours du Brut Gabonais Rabi Light (USD/baril) vs Escales AIS",
                    unit: "USD/bbl",
                    stroke: "#f43f5e",
                    note: "Choc pandémique d'avril 2020 suivi du rebond énergétique 2022 (>105 USD/bbl) et d'une stabilisation haute soutenant les chargements au Terminal du Cap Lopez.",
                  },
                  wood: {
                    field: "okoume_sawn_eur_m3",
                    title: "Cours du Bois Okoumé Scié & Placage ZES Nkok (EUR/m³) vs Escales AIS",
                    unit: "EUR/m³",
                    stroke: "#10b981",
                    note: "Progression structurelle continue portée par la 2e et 3e transformation industrielle dans la ZES de Nkok (GSEZ) et l'exportation conteneurisée via l'OCT Owendo.",
                  },
                  bdi: {
                    field: "baltic_dry_index",
                    title: "Indice Mondial de Fret Maritime (Baltic Dry Index) vs Escales AIS",
                    unit: "Points BDI",
                    stroke: "#38bdf8",
                    note: "Tension sur les taux d'affrètement vraquiers en 2021-2022 impactant le différentiel FOB Owendo / CIF Tianjin.",
                  },
                }[selectedCommodityMetric];

                const values = timeseries.map((d) => Number(d[metricConfig.field]));
                const calls = timeseries.map((d) => Number(d.total_vessel_calls));
                const minVal = Math.min(...values) * 0.92;
                const maxVal = Math.max(...values) * 1.05;
                const maxCalls = Math.max(...calls) * 1.15;

                const width = 1000;
                const height = 340;
                const padLeft = 58;
                const padRight = 58;
                const padTop = 24;
                const padBottom = 42;
                const plotW = width - padLeft - padRight;
                const plotH = height - padTop - padBottom;

                const linePoints = timeseries
                  .map((d, i) => {
                    const x = padLeft + (i / (timeseries.length - 1)) * plotW;
                    const val = Number(d[metricConfig.field]);
                    const y = padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ");

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-white">{metricConfig.title}</h3>
                        <p className="text-xs text-slate-400 mt-0.5">{metricConfig.note}</p>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <span className="flex items-center gap-1.5 text-slate-300">
                          <span className="w-3 h-3 rounded-sm bg-sky-500/40 border border-sky-400/60 inline-block" />
                          Escales Mensuelles AIS (Owendo + Port-Gentil)
                        </span>
                        <span className="flex items-center gap-1.5 font-semibold text-white">
                          <span
                            className="w-3 h-1 rounded inline-block"
                            style={{ backgroundColor: metricConfig.stroke }}
                          />
                          Cours ({metricConfig.unit})
                        </span>
                      </div>
                    </div>

                    <div className="w-full overflow-x-auto">
                      <svg
                        viewBox={`0 0 ${width} ${height}`}
                        className="w-full h-auto min-w-[680px]"
                      >
                        {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                          const y = padTop + plotH * (1 - ratio);
                          const priceLabel = (minVal + (maxVal - minVal) * ratio).toFixed(0);
                          const callLabel = (maxCalls * ratio).toFixed(0);
                          return (
                            <g key={idx}>
                              <line
                                x1={padLeft}
                                y1={y}
                                x2={width - padRight}
                                y2={y}
                                stroke="#1e293b"
                                strokeDasharray="4 4"
                              />
                              <text
                                x={padLeft - 8}
                                y={y + 4}
                                textAnchor="end"
                                fill="#94a3b8"
                                fontSize="10"
                              >
                                {priceLabel}
                              </text>
                              <text
                                x={width - padRight + 8}
                                y={y + 4}
                                textAnchor="start"
                                fill="#38bdf8"
                                fontSize="10"
                              >
                                {callLabel} nav.
                              </text>
                            </g>
                          );
                        })}

                        {timeseries.map((d, i) => {
                          const barW = plotW / timeseries.length - 2.2;
                          const x = padLeft + (i / timeseries.length) * plotW + 1;
                          const barH = (Number(d.total_vessel_calls) / maxCalls) * plotH;
                          const y = padTop + plotH - barH;
                          return (
                            <rect
                              key={d.period_label}
                              x={x}
                              y={y}
                              width={Math.max(2, barW)}
                              height={barH}
                              fill="rgba(56, 189, 248, 0.24)"
                              stroke="rgba(56, 189, 248, 0.45)"
                              strokeWidth="0.6"
                              rx="1.5"
                            >
                              <title>
                                {d.period_label} : {d.total_vessel_calls} navires AIS |{" "}
                                {d[metricConfig.field]} {metricConfig.unit}
                              </title>
                            </rect>
                          );
                        })}

                        <polyline
                          fill="none"
                          stroke={metricConfig.stroke}
                          strokeWidth="3"
                          points={linePoints}
                        />

                        {timeseries.map((d, i) => {
                          if (d.month !== 1 && i !== timeseries.length - 1) return null;
                          const x = padLeft + (i / (timeseries.length - 1)) * plotW;
                          return (
                            <text
                              key={d.period_label}
                              x={x}
                              y={height - 12}
                              textAnchor="middle"
                              fill="#cbd5e1"
                              fontSize="10.5"
                              fontWeight="600"
                            >
                              {d.period_label}
                            </text>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={`lg:col-span-7 border rounded-xl p-6 ${bgCard}`}>
                <h3 className="text-base font-bold text-white mb-1">
                  Valeur Marchande Brute des Exportations FOB par Filière (Mds FCFA • 2020–2025)
                </h3>
                <p className="text-xs text-slate-400 mb-4">
                  Chiffre d&apos;affaires annuel à l&apos;export généré par le Pétrole (Cap Lopez),
                  le Manganèse (Moanda/Owendo) et le Bois Okoumé transformé (ZES de Nkok).
                </p>

                <div className="space-y-3.5">
                  {[2020, 2021, 2022, 2023, 2024, 2025].map((yr) => {
                    const rowsYr = timeseries.filter((r) => r.year === yr);
                    const mnSum = rowsYr.reduce(
                      (acc, r) => acc + Number(r.manganese_revenue_bn_xaf),
                      0
                    );
                    const oilSum = rowsYr.reduce((acc, r) => acc + Number(r.oil_revenue_bn_xaf), 0);
                    const woodSum = rowsYr.reduce(
                      (acc, r) => acc + Number(r.wood_revenue_bn_xaf),
                      0
                    );
                    const totSum = mnSum + oilSum + woodSum;
                    const maxAnnual = 6500;

                    return (
                      <div key={yr} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white">{yr}</span>
                          <div className="flex items-center gap-3 font-mono text-[11px]">
                            <span className="text-rose-300">
                              Pétrole: {oilSum.toFixed(0)} Mds
                            </span>
                            <span className="text-amber-300">
                              Manganèse: {mnSum.toFixed(0)} Mds
                            </span>
                            <span className="text-emerald-300">
                              Bois Nkok: {woodSum.toFixed(0)} Mds
                            </span>
                            <span className="text-white font-bold">
                              CA FOB: {totSum.toFixed(0)} Mds XAF
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-3.5 bg-slate-950 rounded-full overflow-hidden flex border border-slate-800">
                          <div
                            style={{ width: `${(oilSum / maxAnnual) * 100}%` }}
                            className="bg-rose-500 h-full"
                          />
                          <div
                            style={{ width: `${(mnSum / maxAnnual) * 100}%` }}
                            className="bg-amber-400 h-full"
                          />
                          <div
                            style={{ width: `${(woodSum / maxAnnual) * 100}%` }}
                            className="bg-emerald-500 h-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div
                className={`lg:col-span-5 border rounded-xl p-6 flex flex-col justify-between ${bgCard}`}
              >
                <div>
                  <h3 className="text-base font-bold text-white mb-1">
                    Corridors Maritimes &amp; Destinations des Cargaisons AIS
                  </h3>
                  <p className="text-xs text-slate-400 mb-4">
                    Répartition du tonnage hydrostatique actif et de la valeur en FCFA selon la
                    région de destination déclarée à l&apos;AIS.
                  </p>

                  <div className="space-y-3.5">
                    {dashboard.destination_breakdown.map((dest: any) => {
                      const sharePct = (
                        (dest.total_cargo_tonnes /
                          dashboard.kpis_realtime.total_hydrostatic_cargo_tonnes) *
                        100
                      ).toFixed(1);
                      return (
                        <div
                          key={dest.destination_region}
                          className={`border rounded-xl p-3.5 ${bgSubCard}`}
                        >
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-bold text-white">
                              Corridor {dest.destination_region} ({dest.vessel_count} unités)
                            </span>
                            <span className="font-mono font-bold text-emerald-300">
                              {dest.total_value_bn_xaf} Mds XAF ({sharePct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 rounded-full"
                              style={{ width: `${sharePct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            PAGE 4 : CADRAGE PIB, LOI DE FINANCES & SIMULATEUR BATCH OLS
           ===================================================================== */}
        {activePage === "macro_gdp" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={`lg:col-span-6 border rounded-xl p-6 space-y-5 shadow-xl ${bgCard}`}>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Simulateur Macro-Budgétaire (Couche Batch OLS Verrouillée)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Simulez l&apos;impact des cours mondiaux sur le CA Export FOB et sur les
                      Recettes Fiscales de l&apos;État (Loi de Finances).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMnShockPct(0);
                      setOilShockPct(0);
                      setWoodShockPct(0);
                      setCallsShockPct(0);
                      setBdiShockPct(0);
                      setWaitReductionHours(0);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                  >
                    Réinitialiser (Base 2025)
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300 font-medium">
                        1. Variation Cours Manganèse 44% Mn (COMILOG / Moanda) :
                      </span>
                      <span className="font-mono font-bold text-amber-300">
                        {mnShockPct >= 0 ? `+${mnShockPct}%` : `${mnShockPct}%`} (
                        {liveSimulation.simMnPrice} USD/t)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-35}
                      max={55}
                      step={1}
                      value={mnShockPct}
                      onChange={(e) => setMnShockPct(Number(e.target.value))}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300 font-medium">
                        2. Variation Cours Pétrole Brut (Rabi Light / Cap Lopez) :
                      </span>
                      <span className="font-mono font-bold text-rose-300">
                        {oilShockPct >= 0 ? `+${oilShockPct}%` : `${oilShockPct}%`} (
                        {liveSimulation.simOilPrice} USD/bbl)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-35}
                      max={55}
                      step={1}
                      value={oilShockPct}
                      onChange={(e) => setOilShockPct(Number(e.target.value))}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300 font-medium">
                        3. Variation Cours Bois Okoumé Scié &amp; Placage (ZES Nkok) :
                      </span>
                      <span className="font-mono font-bold text-emerald-300">
                        {woodShockPct >= 0 ? `+${woodShockPct}%` : `${woodShockPct}%`} (
                        {liveSimulation.simWoodPrice} EUR/m³)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={45}
                      step={1}
                      value={woodShockPct}
                      onChange={(e) => setWoodShockPct(Number(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300 font-medium">
                        4. Variation du Trafic Maritime AIS (Escales/mois) :
                      </span>
                      <span className="font-mono font-bold text-sky-300">
                        {callsShockPct >= 0 ? `+${callsShockPct}%` : `${callsShockPct}%`} (
                        {liveSimulation.simCallsMonthly} escales/mois)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={35}
                      step={1}
                      value={callsShockPct}
                      onChange={(e) => setCallsShockPct(Number(e.target.value))}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300 font-medium">
                        5. Gain Logistique : Réduction d&apos;attente en rade (Owendo/POG) :
                      </span>
                      <span className="font-mono font-bold text-emerald-400">
                        -{waitReductionHours} heures
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={18}
                      step={1}
                      value={waitReductionHours}
                      onChange={(e) => setWaitReductionHours(Number(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>

                <div className={`border rounded-xl p-4 space-y-3 ${bgSubCard}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs text-slate-300 font-semibold block">
                        1. Valeur Marchande Brute des Exportations FOB (CA Entreprises) :
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Chiffre d&apos;affaires total exporté •{" "}
                        <b className="text-amber-300">
                          {liveSimulation.fobShareOfGdpPct}% du PIB du Gabon (12 650 Mds XAF)
                        </b>
                      </span>
                    </div>
                    <span className="text-xl font-bold text-emerald-300 font-mono">
                      {liveSimulation.simTotalAnnual.toLocaleString("fr-FR")} Mds FCFA
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs pt-2 border-t border-slate-800">
                    <div className="bg-slate-900/90 p-2.5 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400">CA Manganèse</div>
                      <div className="text-sm font-bold text-amber-300 font-mono">
                        {liveSimulation.simMn} Mds
                      </div>
                    </div>
                    <div className="bg-slate-900/90 p-2.5 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400">CA Pétrole</div>
                      <div className="text-sm font-bold text-rose-300 font-mono">
                        {liveSimulation.simOil} Mds
                      </div>
                    </div>
                    <div className="bg-slate-900/90 p-2.5 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400">CA Bois Nkok</div>
                      <div className="text-sm font-bold text-emerald-300 font-mono">
                        {liveSimulation.simWood} Mds
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2.5 border-t border-slate-800 text-slate-200 bg-sky-950/30 p-3 rounded-lg border border-sky-500/30">
                    <div>
                      <span className="font-bold text-sky-300 block">
                        2. Recettes Fiscales &amp; Douanières Nettes pour l&apos;État (Loi de
                        Finances ~24% FOB) :
                      </span>
                      <span className="text-[11px] text-slate-400">
                        CEPP Pétrole + IS Minier + Douanes + OPRAG •{" "}
                        <b className="text-sky-300">
                          {liveSimulation.fiscalShareOfGdpPct}% du PIB (Budget État ~2 810 Mds XAF)
                        </b>
                      </span>
                    </div>
                    <span className="font-mono font-bold text-lg text-sky-300">
                      {liveSimulation.customsRoyalties} Mds FCFA/an
                    </span>
                  </div>
                </div>
              </div>

              <div
                className={`lg:col-span-6 border rounded-xl p-6 flex flex-col justify-between shadow-xl ${bgCard}`}
              >
                <div>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Référentiel Historique de Cadrage Macro-Budgétaire (2020–2025)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Séries consolidées (DGEPF Gabon / BEAC / Lois de Finances) servant de socle
                        de calibration aux élasticités structurelles.
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                          <th className="py-2.5 px-2">Année</th>
                          <th className="py-2.5 px-2 text-right">PIB Gabon</th>
                          <th className="py-2.5 px-2 text-right">CA Export FOB</th>
                          <th className="py-2.5 px-2 text-right">Budget État (LFI)</th>
                          <th className="py-2.5 px-2 text-right">Recettes État Export</th>
                          <th className="py-2.5 px-2 text-right">% du PIB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {macroBenchmarks.map((b: any) => (
                          <tr key={b.year} className="hover:bg-slate-800/40">
                            <td className="py-2.5 px-2 font-bold text-white">{b.year}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-200">
                              {b.gdp_nominal_bn_xaf.toLocaleString("fr-FR")} Mds
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-emerald-300 font-semibold">
                              {b.fob_exports_total_bn_xaf.toLocaleString("fr-FR")} Mds (
                              {b.exports_to_gdp_pct}%)
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                              {b.state_total_budget_revenue_bn_xaf.toLocaleString("fr-FR")} Mds
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold text-sky-300">
                              {b.state_fiscal_export_take_bn_xaf.toLocaleString("fr-FR")} Mds
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-amber-300 font-semibold">
                              {b.fiscal_take_to_gdp_pct}% PIB
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className={`mt-4 border rounded-xl p-3.5 text-xs text-slate-300 ${bgSubCard}`}>
                  <b className="text-emerald-300">Rigueur méthodologique :</b> Le modèle
                  macro-économétrique OLS est estimé sur ces 72 observations mensuelles consolidées
                  et demeure isolé des fluctuations intra-journalières pour garantir la stabilité
                  des élasticités budgétaires.
                </div>
              </div>
            </div>

            <div className={`border rounded-xl p-6 ${bgCard}`}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Couche Basse Fréquence : Modèle Économétrique Batch OLS Log-Linéaire (72 mois •
                    R² = {dashboard.econometric_model.r_squared})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Élasticités structurelles de long terme estimées par Moindres Carrés Ordinaires
                    matriciels NumPy.
                  </p>
                </div>
                <span className="font-mono text-xs px-3 py-1 rounded-lg bg-slate-950 border border-slate-800 text-sky-300">
                  β_hat = (X&apos;X)⁻¹ X&apos;Y
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="py-2.5 px-3">Paramètre Économétrique</th>
                      <th className="py-2.5 px-3">Variable Explicative (Log)</th>
                      <th className="py-2.5 px-3 text-right">Élasticité Estimée (β)</th>
                      <th className="py-2.5 px-3 text-right">Erreur-Type (SE)</th>
                      <th className="py-2.5 px-3 text-right">t-Student</th>
                      <th className="py-2.5 px-3">Interprétation Métier Gabon</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {dashboard.econometric_model.coefficients.map((c: any) => (
                      <tr key={c.parameter} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono text-sky-300">{c.parameter}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{c.label}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">
                          {c.estimate > 0 ? `+${c.estimate}` : c.estimate}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                          {c.std_error}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                          {c.t_stat}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {c.parameter === "intercept"
                            ? "Constante structurelle (log)"
                            : `Un choc de +10% induit ${(c.estimate * 10).toFixed(
                                2
                              )}% sur la valeur FOB exportée`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            PAGE 5 : LABO HYBRIDE ONLINE LEARNING (RLS, FILTRE DE KALMAN & DRAFT SURVEY)
           ===================================================================== */}
        {activePage === "hybrid_online_ml" && (
          <div className="space-y-6">
            <div
              className={`border border-purple-500/35 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${bgCard}`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-purple-300">
                  Architecture Hybride à Deux Vitesses (Modélisation MIASHS)
                </div>
                <h2 className="text-lg font-bold text-white mt-1">
                  Moindres Carrés Récursifs en Ligne (RLS, λ = {hybridOnline.forgetting_factor_lambda}
                  ) + Filtre de Kalman 1D + Détecteur CUSUM
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Tandis que la couche Macro-Budgétaire (Page 4) demeure estimée en Batch OLS sur
                  séries mensuelles consolidées, cette couche opérationnelle apprend en continu à
                  chaque tick API (#{hybridOnline.step_count}) sur la houle d&apos;Owendo et les
                  temps d&apos;attente AIS.
                </p>
              </div>
              <div
                className={`border border-purple-500/40 rounded-xl px-4 py-2.5 text-xs shrink-0 ${bgSubCard}`}
              >
                <div className="text-slate-400 text-[10px]">Statut Détecteur de Dérive CUSUM</div>
                <div className="font-bold text-emerald-300">
                  {hybridOnline.drift_detection_cusum.regime_status}
                </div>
                <div className="font-mono text-[11px] text-purple-300">
                  S_t = {hybridOnline.drift_detection_cusum.cusum_statistic} / Seuil{" "}
                  {hybridOnline.drift_detection_cusum.threshold}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={`lg:col-span-6 border rounded-xl p-6 space-y-5 shadow-xl ${bgCard}`}>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      1. Apprentissage Incrémental RLS : Prédiction d&apos;Attente en Rade (Owendo)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Mise à jour récursive de θ_t à chaque tick API de 5 secondes sans ré-entraîner
                      depuis zéro.
                    </p>
                  </div>
                  <span className="font-mono text-xs px-2.5 py-1 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40">
                    Pas t = #{hybridOnline.step_count}
                  </span>
                </div>

                <div className={`border rounded-xl p-3.5 space-y-2.5 ${bgSubCard}`}>
                  <div className="text-[11px] font-mono text-purple-300">
                    θ_t = θ_(t-1) + K_t · (W_obs,t - x_t&apos; θ_(t-1)) | P_t = λ⁻¹ (I - K_t
                    x_t&apos;) P_(t-1)
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">
                        θ₀ (Socle Attente Rade)
                      </span>
                      <span className="font-mono font-bold text-white">
                        {hybridOnline.rls_parameters.theta_0_base_wait_h} h
                      </span>
                    </div>
                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">
                        θ₁ (Poids Occupation Quai)
                      </span>
                      <span className="font-mono font-bold text-amber-300">
                        +{hybridOnline.rls_parameters.theta_1_berth_occupancy_weight}
                      </span>
                    </div>
                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">
                        θ₂ (Poids Houle Marine)
                      </span>
                      <span className="font-mono font-bold text-sky-300">
                        +{hybridOnline.rls_parameters.theta_2_wave_height_weight} h/m
                      </span>
                    </div>
                  </div>
                </div>

                {(() => {
                  const hist: any[] = hybridOnline.convergence_history || [];
                  const w = 520;
                  const h = 190;
                  const padL = 40;
                  const padR = 20;
                  const padT = 18;
                  const padB = 28;
                  const pw = w - padL - padR;
                  const ph = h - padT - padB;

                  const allW = hist.flatMap((d) => [d.observed_wait_h, d.predicted_wait_h]);
                  const minW = Math.min(...allW, 20) - 0.8;
                  const maxW = Math.max(...allW, 27) + 0.8;

                  const obsPts = hist
                    .map((d, i) => {
                      const x = padL + (i / Math.max(1, hist.length - 1)) * pw;
                      const y = padT + ph - ((d.observed_wait_h - minW) / (maxW - minW)) * ph;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ");

                  const predPts = hist
                    .map((d, i) => {
                      const x = padL + (i / Math.max(1, hist.length - 1)) * pw;
                      const y = padT + ph - ((d.predicted_wait_h - minW) / (maxW - minW)) * ph;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ");

                  return (
                    <div className={`border rounded-xl p-3.5 space-y-2 ${bgSubCard}`}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">
                          Suivi Temps Réel : Attente Observée AIS (W_t) vs Prédite RLS (Ŵ_t)
                        </span>
                        <div className="flex items-center gap-3 text-[11px]">
                          <span className="text-emerald-400 font-semibold">— Observé AIS</span>
                          <span className="text-purple-400 font-semibold">-- Prédit Online RLS</span>
                        </div>
                      </div>
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
                        {[0, 0.5, 1].map((r, idx) => {
                          const y = padT + ph * (1 - r);
                          const val = (minW + (maxW - minW) * r).toFixed(1);
                          return (
                            <g key={idx}>
                              <line
                                x1={padL}
                                y1={y}
                                x2={w - padR}
                                y2={y}
                                stroke="#1e293b"
                                strokeDasharray="3 3"
                              />
                              <text
                                x={padL - 5}
                                y={y + 3}
                                textAnchor="end"
                                fill="#94a3b8"
                                fontSize="9.5"
                              >
                                {val}h
                              </text>
                            </g>
                          );
                        })}
                        {hist.length > 1 && (
                          <>
                            <polyline
                              fill="none"
                              stroke="#10b981"
                              strokeWidth="2.4"
                              points={obsPts}
                            />
                            <polyline
                              fill="none"
                              stroke="#c084fc"
                              strokeWidth="2.4"
                              strokeDasharray="5 4"
                              points={predPts}
                            />
                          </>
                        )}
                      </svg>
                    </div>
                  );
                })()}
              </div>

              <div className={`lg:col-span-6 border rounded-xl p-6 space-y-5 shadow-xl ${bgCard}`}>
                <div className="border-b border-slate-800 pb-3">
                  <h3 className="text-base font-bold text-white">
                    2. Filtre de Kalman (Salinité Estuaire du Komo) &amp; Jaugeage Hydrostatique
                  </h3>
                  <p className="text-xs text-slate-400">
                    La densité de l&apos;eau à Owendo (ρ_Komo ={" "}
                    <b className="text-emerald-300">
                      {hybridOnline.kalman_hydrostatic_calibration.estimated_komo_density_t_m3} t/m³
                    </b>
                    , Gain K = {hybridOnline.kalman_hydrostatic_calibration.kalman_gain}) est
                    filtrée en continu et injectée dans le calculateur ΔDraft × TPC ci-dessous.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div>
                    <label className="text-slate-400 block mb-1">Type d&apos;Architecture Navale</label>
                    <select
                      value={calcVesselType}
                      onChange={(e) => setCalcVesselType(e.target.value)}
                      className={`w-full border rounded-lg px-3 py-2 text-white ${bgSubCard}`}
                    >
                      <option value="Minéralier (Bulk Carrier)">
                        Minéralier (Bulk Carrier - C_WP = 0.86)
                      </option>
                      <option value="Pétrolier (Crude Oil Tanker)">
                        Pétrolier (Crude Oil Tanker - C_WP = 0.88)
                      </option>
                      <option value="Porte-conteneurs (Container Ship)">
                        Porte-conteneurs (Container Ship - C_WP = 0.76)
                      </option>
                      <option value="Centrale Flottante (Powership Karpowership)">
                        Karpowership (Centrale Flottante SEEG - C_WP = 0.85)
                      </option>
                      <option value="Ravitailleur Offshore (PSV/AHTS)">
                        Ravitailleur Offshore (PSV/AHTS - C_WP = 0.79)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">
                      Bassin Portuaire &amp; Densité Kalman (ρ_eau)
                    </label>
                    <select
                      value={calcHub}
                      onChange={(e) => setCalcHub(e.target.value as any)}
                      className={`w-full border rounded-lg px-3 py-2 text-white ${bgSubCard}`}
                    >
                      <option value="Owendo">
                        Owendo Estuaire Komo (Kalman ρ = {draftSurveyResult.rho} t/m³)
                      </option>
                      <option value="Port-Gentil">
                        Cap Lopez Port-Gentil (Océanique ρ = 1.02500 t/m³)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">
                      Longueur Hors-Tout LOA (m) : <b className="text-white">{calcLength} m</b>
                    </label>
                    <input
                      type="range"
                      min={70}
                      max={300}
                      step={1}
                      value={calcLength}
                      onChange={(e) => setCalcLength(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">
                      Largeur Bau / Beam (m) : <b className="text-white">{calcBeam} m</b>
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={50}
                      step={0.5}
                      value={calcBeam}
                      onChange={(e) => setCalcBeam(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">
                      Tirant d&apos;eau Arrivée T_arr (m) :{" "}
                      <b className="text-sky-300">{calcDraftArr} m</b>
                    </label>
                    <input
                      type="range"
                      min={3.5}
                      max={11.0}
                      step={0.1}
                      value={calcDraftArr}
                      onChange={(e) => setCalcDraftArr(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">
                      Tirant d&apos;eau Départ T_dep (m) :{" "}
                      <b className="text-amber-300">{calcDraftDep} m</b>
                    </label>
                    <input
                      type="range"
                      min={5.0}
                      max={18.0}
                      step={0.1}
                      value={calcDraftDep}
                      onChange={(e) => setCalcDraftDep(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>

                <div
                  className={`border border-amber-500/30 rounded-xl p-4 space-y-3 ${bgSubCard}`}
                >
                  <div className="text-xs font-mono text-amber-300">
                    Q_net = 100 · (T_dep - T_arr) · [(L · B · C_WP · ρ_Kalman) / 100] · (ρ_Kalman /
                    1.025) · (1 - δ_ballast)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Surface Flottaison</span>
                      <span className="font-mono font-bold text-white">
                        {draftSurveyResult.areaWp.toLocaleString("fr-FR")} m²
                      </span>
                    </div>
                    <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">TPC Kalman</span>
                      <span className="font-mono font-bold text-sky-300">
                        {draftSurveyResult.tpc} t/cm
                      </span>
                    </div>
                    <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Enfoncement ΔDraft</span>
                      <span className="font-mono font-bold text-amber-300">
                        +{draftSurveyResult.deltaDraftM} m
                      </span>
                    </div>
                    <div className="bg-slate-900/80 p-2.5 rounded-lg border border-emerald-500/40">
                      <span className="text-[10px] text-emerald-300 block">
                        Tonnage Net Chargé
                      </span>
                      <span className="font-mono font-bold text-emerald-300 text-sm">
                        {draftSurveyResult.netCargoTonnes.toLocaleString("fr-FR")} t
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            PAGE 6 (VISIBLE UNIQUEMENT EN LOCAL SUR LOCALHOST) : STUDIO LINKEDIN
           ===================================================================== */}
        {activePage === "linkedin_local" && showLinkedinTab && (
          <div className="space-y-4">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-200">
                <b className="text-amber-300 uppercase tracking-wider">
                  Mode Local Détecté (localhost / 127.0.0.1) :
                </b>{" "}
                Cet onglet <b>Studio LinkedIn</b> n&apos;est visible que sur votre machine locale.
                Dès que le site est déployé en ligne, seuls les 5 modules scientifiques sont
                affichés.
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewPublicMode(true);
                  setActivePage("radar");
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-200 border border-slate-700 hover:bg-slate-800 transition"
              >
                Aperçu Visiteur En Ligne (5 pages)
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <div className={`border rounded-xl p-5 space-y-3 ${bgCard}`}>
                  <h2 className="text-base font-bold text-white">
                    Sélectionnez votre Publication LinkedIn (Zéro Émoticône)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Incluant la cible Grand Public (Vulgarisation) et les 4 cibles techniques,
                    sauvegardées dans{" "}
                    <code className="text-emerald-300">POSTS_LINKEDIN_OBSERVATOIRE.md</code>.
                  </p>

                  <div className="space-y-2.5 pt-2">
                    {linkedinPosts.map((post, idx) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => setSelectedPostIndex(idx)}
                        className={`w-full text-left p-3.5 rounded-xl border transition ${
                          selectedPostIndex === idx
                            ? "bg-emerald-500/15 border-emerald-400 text-white shadow-md"
                            : `${bgSubCard} text-slate-300 hover:border-slate-700`
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 mb-0.5">
                          Cible : {post.targetAudience}
                        </div>
                        <div className="text-xs font-bold">{post.title}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className={`lg:col-span-7 border rounded-xl p-6 flex flex-col justify-between shadow-xl ${bgCard}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        Rédaction Humaine • Zéro Émoticône
                      </span>
                      <h3 className="text-base font-bold text-white mt-1.5">
                        {linkedinPosts[selectedPostIndex]?.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyPost}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition shadow-lg"
                    >
                      {copiedPost ? "Texte Copié" : "Copier le Texte LinkedIn"}
                    </button>
                  </div>

                  <pre
                    className={`mt-4 border rounded-xl p-4 text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-[380px] overflow-y-auto ${bgSubCard}`}
                  >
                    {linkedinPosts[selectedPostIndex]?.content}
                  </pre>

                  {/* Premier commentaire prêt à coller sous la publication LinkedIn (Liens Vercel & GitHub) */}
                  <div className="mt-4 pt-4 border-t border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-amber-300">
                        Premier Commentaire à publier sous le post (Liens Vercel &amp; GitHub Open
                        Source) :
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyComment}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-400 hover:bg-sky-300 text-slate-950 transition"
                      >
                        {copiedComment ? "Commentaire Copié" : "Copier le 1er Commentaire"}
                      </button>
                    </div>
                    <pre
                      className={`border rounded-xl p-3 text-xs text-sky-200 whitespace-pre-wrap font-mono leading-relaxed ${bgSubCard}`}
                    >
                      {linkedinPosts[selectedPostIndex]?.firstComment}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Pied de page */}
      <footer className={`border-t py-4 px-6 mt-8 ${bgHeader}`}>
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <div>
            <b className="text-slate-200">Observatoire Numérique du Gabon</b> — Mission II : Radar
            Maritime (AIS), Activité Portuaire &amp; Matières Premières
          </div>
          <div className="flex items-center gap-3">
            {isLocalEnv && previewPublicMode && (
              <button
                type="button"
                onClick={() => {
                  setPreviewPublicMode(false);
                  setActivePage("linkedin_local");
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 transition"
              >
                Réafficher Studio LinkedIn (Mode Local)
              </button>
            )}
            <div className="font-mono text-[11px] text-slate-400">
              Modélisation Mathématique &amp; SIG • Architecture Hybride (Batch OLS + Online RLS /
              Kalman)
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
