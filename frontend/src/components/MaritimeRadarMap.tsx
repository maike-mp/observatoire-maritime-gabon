"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface VesselRecord {
  mmsi: string;
  imo: string;
  vessel_id_gfw?: string;
  vessel_name: string;
  flag: string;
  vessel_type: string;
  status_ais: string;
  hub: string;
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
  last_seen_utc?: string;
  data_source?: string;
  event_type?: "port_visit" | "loitering" | "fishing";
  port_name_gfw?: string;
  duration_hours?: number;
  distance_from_shore_km?: number;
  event_start_utc?: string;
  event_end_utc?: string;
  at_dock?: boolean;
  confidence?: string;
  mpa_ids?: string[];
  in_mpa?: boolean;
  rfmo_list?: string[];
  protected_seas?: string[];
}

export interface TerminalRecord {
  terminal_id: string;
  name: string;
  city: string;
  hub: string;
  operator: string;
  primary_cargo: string;
  max_draft_m: number;
  num_berths: number;
  berth_occupancy_ratio: number;
  mean_wait_hours: number;
  handling_rate_tph: number;
  annual_throughput_mt: number;
  ifpp_score: number;
  ifpp_regime: string;
  erlang_c_wait_prob: number;
  center_lat: number;
  center_lon: number;
}

interface MaritimeRadarMapProps {
  vessels: VesselRecord[];
  portsGeoJson: any;
  corridorsGeoJson: any;
  selectedVessel: VesselRecord | null;
  onSelectVessel: (vessel: VesselRecord) => void;
  focusHub: "ALL" | "Owendo" | "Port-Gentil";
  onChangeFocusHub: (hub: "ALL" | "Owendo" | "Port-Gentil") => void;
  vesselTypeFilter?: string;
  showCorridors: boolean;
  blackMode?: boolean;
}

type BasemapMode = "osm_gabon" | "radar_dark" | "satellite";

const BASEMAPS: Record<
  BasemapMode,
  { url: string; attribution: string; label: string; overlayUrl?: string }
> = {
  osm_gabon: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> Gabon',
    label: "Carte du Gabon (Claire)",
  },
  radar_dark: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | Mode Radar Naval',
    label: "Radar Naval Sombre",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    overlayUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
    label: "Satellite + Villes",
  },
};

const VESSEL_COLORS: Record<string, { hex: string; badge: string; short: string }> = {
  "Minéralier (Bulk Carrier)": {
    hex: "#f59e0b",
    badge: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    short: "Minéralier (Manganèse)",
  },
  "Pétrolier (Crude Oil Tanker)": {
    hex: "#f43f5e",
    badge: "bg-rose-500/20 text-rose-300 border-rose-500/40",
    short: "Pétrolier / GNL",
  },
  "Porte-conteneurs (Container Ship)": {
    hex: "#10b981",
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    short: "Porte-conteneurs (Bois Nkok)",
  },
  "Ravitailleur Offshore (PSV/AHTS)": {
    hex: "#38bdf8",
    badge: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    short: "Support Offshore (PSV/AHTS)",
  },
  "Centrale Flottante (Powership Karpowership)": {
    hex: "#a855f7",
    badge: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    short: "Centrale Karpowership (SEEG)",
  },
  "Navire de Pêche (Satellite AIS)": {
    hex: "#06b6d4",
    badge: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    short: "Pêche Industrielle (ZEE)",
  },
};

const GABON_LANDMARKS = [
  {
    name: "LIBREVILLE (Capitale)",
    coords: [0.3924, 9.4536] as [number, number],
    color: "#38bdf8",
    bg: "rgba(15, 23, 42, 0.90)",
  },
  {
    name: "KARPOWERSHIP ALÉNAKIRI / OWENDO (SEEG)",
    coords: [0.2985, 9.484] as [number, number],
    color: "#a855f7",
    bg: "rgba(15, 23, 42, 0.94)",
  },
  {
    name: "COMPLEXE PORTUAIRE D'OWENDO (PMO / NOIP / OCT)",
    coords: [0.2815, 9.5125] as [number, number],
    color: "#f59e0b",
    bg: "rgba(15, 23, 42, 0.92)",
  },
  {
    name: "ZES DE NKOK (Bois Okoumé)",
    coords: [0.388, 9.692] as [number, number],
    color: "#10b981",
    bg: "rgba(15, 23, 42, 0.90)",
  },
  {
    name: "PORT-GENTIL (Ogooué-Maritime)",
    coords: [-0.7193, 8.7815] as [number, number],
    color: "#38bdf8",
    bg: "rgba(15, 23, 42, 0.90)",
  },
  {
    name: "TERMINAL PÉTROLIER DU CAP LOPEZ",
    coords: [-0.633, 8.718] as [number, number],
    color: "#f43f5e",
    bg: "rgba(15, 23, 42, 0.92)",
  },
];

export default function MaritimeRadarMap({
  vessels,
  portsGeoJson,
  corridorsGeoJson,
  selectedVessel,
  onSelectVessel,
  focusHub,
  onChangeFocusHub,
  vesselTypeFilter = "ALL",
  showCorridors,
  blackMode = false,
}: MaritimeRadarMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const labelsOverlayRef = useRef<L.TileLayer | null>(null);
  const seamarkLayerRef = useRef<L.TileLayer | null>(null);
  const layersGroupRef = useRef<L.LayerGroup | null>(null);
  const prevFocusHubRef = useRef<string>("ALL");
  const prevTypeFilterRef = useRef<string>("ALL");
  const onSelectVesselRef = useRef(onSelectVessel);
  onSelectVesselRef.current = onSelectVessel;

  const [basemapMode, setBasemapMode] = useState<BasemapMode>("osm_gabon");
  const [seamarkOverlay, setSeamarkOverlay] = useState<boolean>(true);
  const [showRadarRings, setShowRadarRings] = useState<boolean>(true);
  const [showLegendMobile, setShowLegendMobile] = useState<boolean>(false);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number }>({
    lat: -0.18,
    lon: 9.12,
  });

  // Initialisation de la carte Leaflet
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-0.18, 9.12],
      zoom: 8,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const initialCfg = BASEMAPS.osm_gabon;
    const baseLayer = L.tileLayer(initialCfg.url, {
      attribution: initialCfg.attribution,
      maxZoom: 19,
    }).addTo(map);
    baseTileLayerRef.current = baseLayer;

    const seamark = L.tileLayer("https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png", {
      opacity: 0.75,
      maxZoom: 18,
    }).addTo(map);
    seamarkLayerRef.current = seamark;

    const layerGroup = L.layerGroup().addTo(map);
    layersGroupRef.current = layerGroup;
    mapInstanceRef.current = map;

    map.on("mousemove", (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Number(e.latlng.lat.toFixed(4)),
        lon: Number(e.latlng.lng.toFixed(4)),
      });
    });

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Changement de fond de carte
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (baseTileLayerRef.current) {
      map.removeLayer(baseTileLayerRef.current);
    }
    if (labelsOverlayRef.current) {
      map.removeLayer(labelsOverlayRef.current);
      labelsOverlayRef.current = null;
    }

    const cfg = BASEMAPS[basemapMode];
    const newBase = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
    newBase.bringToBack();
    baseTileLayerRef.current = newBase;

    if (cfg.overlayUrl) {
      const overlay = L.tileLayer(cfg.overlayUrl, {
        maxZoom: 19,
        opacity: 0.95,
      }).addTo(map);
      labelsOverlayRef.current = overlay;
    }
  }, [basemapMode]);

  // Balisage nautique OpenSeaMap
  useEffect(() => {
    const map = mapInstanceRef.current;
    const seamark = seamarkLayerRef.current;
    if (!map || !seamark) return;

    if (seamarkOverlay) {
      if (!map.hasLayer(seamark)) seamark.addTo(map);
    } else {
      if (map.hasLayer(seamark)) map.removeLayer(seamark);
    }
  }, [seamarkOverlay]);

  // Recentrage fluide automatique quand l'utilisateur clique sur un Hub (Côte du Gabon / Owendo / Port-Gentil)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (prevFocusHubRef.current !== focusHub) {
      prevFocusHubRef.current = focusHub;
      map.invalidateSize();
      if (focusHub === "Owendo") {
        map.flyTo([0.278, 9.465], 12, { duration: 1.1 });
      } else if (focusHub === "Port-Gentil") {
        map.flyTo([-0.645, 8.735], 11, { duration: 1.1 });
      } else {
        map.flyTo([-0.18, 9.12], 8, { duration: 1.1 });
      }
    }
  }, [focusHub]);

  // Recentrage fluide automatique quand l'utilisateur filtre par catégorie de navire (ex: Pétroliers -> Cap Lopez, Karpowership -> Alénakiri/Owendo)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (prevTypeFilterRef.current !== vesselTypeFilter) {
      prevTypeFilterRef.current = vesselTypeFilter;
      if (vesselTypeFilter === "ALL") {
        if (focusHub === "Owendo") {
          map.flyTo([0.278, 9.465], 12, { duration: 1.0 });
        } else if (focusHub === "Port-Gentil") {
          map.flyTo([-0.645, 8.735], 11, { duration: 1.0 });
        } else {
          map.flyTo([-0.18, 9.12], 8, { duration: 1.0 });
        }
      } else if (vessels.length > 0) {
        const bounds = L.latLngBounds(vessels.map((v) => [v.lat, v.lon] as [number, number]));
        map.flyToBounds(bounds.pad(0.35), { maxZoom: 13, duration: 1.1 });
      }
    }
  }, [vesselTypeFilter, vessels, focusHub]);

  // Recentrage quand l'utilisateur sélectionne un navire spécifique
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedVessel) return;
    const currentZoom = map.getZoom();
    if (currentZoom >= 10) {
      map.panTo([selectedVessel.lat, selectedVessel.lon], { animate: true });
    }
  }, [selectedVessel]);

  // Rendu des repères, cercles Radar, Terminaux, Couloirs et Navires (style circulaire lumineux et élégant)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layersGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Repères Géographiques du Gabon
    GABON_LANDMARKS.forEach((lm) => {
      const labelIcon = L.divIcon({
        className: "gabon-landmark-label",
        html: `<div style="
          display:inline-flex;
          align-items:center;
          gap:5px;
          padding:2px 7px;
          border-radius:6px;
          background:${lm.bg};
          border:1px solid ${lm.color};
          color:#f8fafc;
          font-size:10px;
          font-weight:700;
          white-space:nowrap;
          box-shadow:0 4px 10px rgba(0,0,0,0.45);
          transform:translate(10px, -10px);
        ">
          <span style="width:6px;height:6px;border-radius:9999px;background:${lm.color};display:inline-block;"></span>
          ${lm.name}
        </div>`,
        iconSize: [0, 0],
      });
      L.marker(lm.coords, { icon: labelIcon, interactive: false }).addTo(group);
    });

    // Corridor ferroviaire Transgabonais
    L.polyline(
      [
        [0.165, 10.15],
        [0.388, 9.692],
        [0.2815, 9.5125],
      ],
      {
        color: "#f59e0b",
        weight: 2.5,
        dashArray: "6 6",
        opacity: 0.75,
      }
    )
      .bindTooltip("Axe Ferroviaire Transgabonais (SETRAG) : Moanda - ZES Nkok - Port d'Owendo")
      .addTo(group);

    // Cercles télémétriques Radar AIS
    if (showRadarRings) {
      const radarCenters = [
        [0.2815, 9.505] as [number, number],
        [-0.633, 8.718] as [number, number],
      ];
      radarCenters.forEach((coords) => {
        [6000, 14000, 26000].forEach((radiusMeters) => {
          L.circle(coords, {
            radius: radiusMeters,
            color: "#10b981",
            weight: 1.3,
            opacity: 0.45,
            fillColor: "#10b981",
            fillOpacity: radiusMeters === 6000 ? 0.06 : 0.02,
            dashArray: "4 8",
            interactive: false,
          }).addTo(group);
        });
      });
    }

    // Polygones des Terminaux Portuaires
    if (portsGeoJson && portsGeoJson.features) {
      L.geoJSON(portsGeoJson, {
        style: (feature) => {
          const ifpp = feature?.properties?.ifpp_score ?? 75;
          const isRade = feature?.properties?.terminal_id?.includes("RADE");
          const strokeColor = isRade
            ? "#0284c7"
            : ifpp >= 75
            ? "#10b981"
            : ifpp >= 65
            ? "#f59e0b"
            : "#f43f5e";
          return {
            color: strokeColor,
            weight: isRade ? 2.2 : 2.8,
            dashArray: isRade ? "6 6" : undefined,
            fillColor: strokeColor,
            fillOpacity: isRade ? 0.16 : 0.28,
          };
        },
        onEachFeature: (feature, layer) => {
          const p = feature.properties;
          layer.bindTooltip(
            `<div style="font-size:12px;line-height:1.45;">
              <div style="font-weight:700;color:#38bdf8;">${p.name}</div>
              <div>Opérateur : <b>${p.operator}</b></div>
              <div>Filière : ${p.primary_cargo}</div>
              <div>Indice Fluidité IFPP : <b style="color:#10b981;">${p.ifpp_score}/100</b> (${p.ifpp_regime})</div>
              <div>Attente moyenne rade : <b>${p.mean_wait_hours} h</b> | Tirant d'eau max : <b>${p.max_draft_m} m</b></div>
            </div>`,
            { sticky: true, direction: "top" }
          );
        },
      }).addTo(group);
    }

    // Couloirs maritimes & trajectoires AIS
    if (showCorridors && corridorsGeoJson && corridorsGeoJson.features) {
      const visibleMmsis = new Set(vessels.map((v) => v.mmsi));
      L.geoJSON(corridorsGeoJson, {
        filter: (feature) => visibleMmsis.has(feature?.properties?.mmsi),
        style: (feature) => {
          const vType = feature?.properties?.vessel_type || "";
          const c = VESSEL_COLORS[vType]?.hex || "#0284c7";
          return {
            color: c,
            weight: 2.6,
            opacity: 0.85,
            dashArray: "5 7",
          };
        },
      }).addTo(group);
    }

    // Dé-empilage visuel déterministe en éventail quand plusieurs navires GFW partagent le même centroïde de quai
    const coordGroups = new Map<string, VesselRecord[]>();
    vessels.forEach((v) => {
      const key = `${v.lat.toFixed(4)}_${v.lon.toFixed(4)}`;
      const arr = coordGroups.get(key) || [];
      arr.push(v);
      coordGroups.set(key, arr);
    });

    // Marqueurs circulaires lumineux et profilés des navires AIS
    vessels.forEach((vessel) => {
      const key = `${vessel.lat.toFixed(4)}_${vessel.lon.toFixed(4)}`;
      const peers = coordGroups.get(key) || [vessel];
      let displayLat = vessel.lat;
      let displayLon = vessel.lon;
      if (peers.length > 1) {
        const idx = peers.findIndex((p) => p.mmsi === vessel.mmsi);
        const ring = Math.floor(idx / 8);
        const posInRing = idx % 8;
        const countInRing = Math.min(8, peers.length - ring * 8);
        const angle = (2 * Math.PI * posInRing) / Math.max(1, countInRing) + ring * 0.4;
        const radiusDeg = 0.0022 * (1 + ring * 0.85);
        displayLat = vessel.lat + radiusDeg * Math.sin(angle);
        displayLon = vessel.lon + radiusDeg * Math.cos(angle);
      }

      const colorCfg = VESSEL_COLORS[vessel.vessel_type] || {
        hex: "#38bdf8",
        short: vessel.vessel_type,
      };
      const isSelected = selectedVessel?.mmsi === vessel.mmsi;
      const size = isSelected ? 36 : 28;

      const iconHtml = `
        <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
          <div class="ais-pulse-ring" style="position:absolute;inset:0;border-radius:9999px;border:2px solid ${
            colorCfg.hex
          };opacity:${isSelected ? 0.95 : 0.65};"></div>
          <div style="
            width:${isSelected ? 26 : 20}px;
            height:${isSelected ? 26 : 20}px;
            border-radius:9999px;
            background:rgba(15,23,42,0.94);
            border:2px solid ${isSelected ? "#ffffff" : colorCfg.hex};
            box-shadow:0 0 12px ${colorCfg.hex};
            display:flex;
            align-items:center;
            justify-content:center;
            transform:rotate(${vessel.heading_deg}deg);
          ">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="${colorCfg.hex}">
              <path d="M12 2L19 21L12 17L5 21L12 2Z" />
            </svg>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: iconHtml,
        className: "ais-vessel-marker",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([displayLat, displayLon], { icon: customIcon });
      marker.on("click", () => {
        onSelectVesselRef.current(vessel);
      });

      const obsDate = vessel.last_seen_utc
        ? new Date(vessel.last_seen_utc).toLocaleString("fr-FR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "Récent";

      const mpaTag = vessel.in_mpa
        ? `<div style="color:#fbbf24;font-weight:700;">Zone Aire Marine Protégée (AMP WDPA #${(vessel.mpa_ids || [])[0]})</div>`
        : "";

      marker.bindTooltip(
        `<div style="font-size:11.5px;line-height:1.45;">
          <div style="font-weight:700;color:${colorCfg.hex};">${vessel.vessel_name} (${vessel.flag})</div>
          <div>Statut : <b>${vessel.status_ais}</b></div>
          <div>MMSI : <b>${vessel.mmsi}</b> | Port / Zone : <b>${vessel.port_name_gfw || vessel.hub}</b></div>
          <div>Durée mesurée : <b>${vessel.duration_hours ?? 0} h</b> | Côte : <b>${vessel.distance_from_shore_km ?? 0} km</b></div>
          <div>GPS brut : <b>${vessel.lat.toFixed(4)}°, ${vessel.lon.toFixed(4)}°</b></div>
          <div>Dernière obs. : <b>${obsDate}</b></div>
          ${mpaTag}
          <div style="color:#34d399;font-size:10px;margin-top:2px;">Source : ${vessel.data_source || "Global Fishing Watch Satellite AIS v3"}</div>
        </div>`,
        { direction: "top", offset: [0, -12] }
      );

      marker.addTo(group);
    });
  }, [vessels, portsGeoJson, corridorsGeoJson, selectedVessel, showCorridors, showRadarRings]);

  return (
    <div
      className={`relative w-full rounded-xl overflow-hidden border ${
        blackMode ? "border-slate-800/90" : "border-slate-800"
      } shadow-2xl bg-[#071526] ${
        basemapMode === "radar_dark" ? "radar-dark-tiles" : ""
      }`}
    >
      {/* Barre supérieure responsive (placée au-dessus de la carte, hauteur fixe claire) */}
      <div className="relative z-[500] bg-slate-950 border-b border-slate-800 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 mr-0.5">
            Zone :
          </span>
          <button
            type="button"
            onClick={() => {
              onChangeFocusHub("ALL");
              mapInstanceRef.current?.flyTo([-0.18, 9.12], 8, { duration: 1.1 });
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium transition ${
              focusHub === "ALL"
                ? "bg-emerald-500 text-slate-950 font-bold"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Gabon ({vessels.length})
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeFocusHub("Owendo");
              mapInstanceRef.current?.flyTo([0.278, 9.465], 12, { duration: 1.1 });
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium transition ${
              focusHub === "Owendo"
                ? "bg-amber-400 text-slate-950 font-bold"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Owendo / Libreville
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeFocusHub("Port-Gentil");
              mapInstanceRef.current?.flyTo([-0.645, 8.735], 11, { duration: 1.1 });
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium transition ${
              focusHub === "Port-Gentil"
                ? "bg-rose-500 text-white font-bold"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Port-Gentil / Cap Lopez
          </button>
        </div>

        {/* Sélecteur de Fond Cartographique responsive */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(["osm_gabon", "radar_dark", "satellite"] as BasemapMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setBasemapMode(mode)}
              className={`text-[11px] px-2 py-1 rounded-lg font-medium transition ${
                basemapMode === mode
                  ? "bg-sky-400 text-slate-950 font-bold"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {BASEMAPS[mode].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowRadarRings(!showRadarRings)}
            className={`text-[11px] px-2 py-1 rounded-lg border transition ${
              showRadarRings
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            Cercles
          </button>
          <button
            type="button"
            onClick={() => setSeamarkOverlay(!seamarkOverlay)}
            className={`text-[11px] px-2 py-1 rounded-lg border transition ${
              seamarkOverlay
                ? "border-sky-500/50 bg-sky-500/20 text-sky-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            Balisage
          </button>
        </div>
      </div>

      {/* Conteneur Carte Leaflet avec hauteur explicite garantie sur Mobile et Desktop */}
      <div className="relative w-full h-[420px] sm:h-[520px]">
        <div
          ref={mapContainerRef}
          style={{ width: "100%", height: "100%", minHeight: "420px" }}
          className="w-full h-full z-10"
        />

        {/* Bouton compact sur mobile pour afficher/masquer la légende sans gêner la carte */}
        <button
          type="button"
          onClick={() => setShowLegendMobile(!showLegendMobile)}
          className="sm:hidden absolute bottom-2.5 left-2.5 z-[500] bg-slate-950/95 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg"
        >
          {showLegendMobile ? "Masquer Légende" : "Afficher Légende AIS"}
        </button>

        {/* Légende Radar AIS (toujours visible sur Desktop/Tablette, repliable sur Smartphone) */}
        <div
          className={`${
            showLegendMobile ? "block" : "hidden sm:block"
          } absolute bottom-11 sm:bottom-3 left-2.5 sm:left-3 z-[500] bg-slate-950/95 backdrop-blur-md border border-slate-700 rounded-xl p-2.5 sm:p-3 text-xs shadow-2xl max-w-[270px] sm:max-w-md pointer-events-auto`}
        >
          <div className="font-semibold text-slate-200 mb-1.5 flex items-center justify-between gap-3">
            <span className="text-[11px] sm:text-xs">Légende Flotte AIS</span>
            <span className="text-[10px] text-emerald-400 font-mono">
              {cursorCoords.lat}° | {cursorCoords.lon}°
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            {Object.entries(VESSEL_COLORS).map(([typeKey, cfg]) => (
              <div key={typeKey} className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                  style={{ backgroundColor: cfg.hex, boxShadow: `0 0 8px ${cfg.hex}` }}
                />
                <span className="text-slate-300 truncate text-[11px]">{cfg.short}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
