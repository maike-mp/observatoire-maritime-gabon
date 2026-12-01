"use client";

import React, { useState, useMemo } from "react";

interface ObservatoryShowcasePortalProps {
  onOpenMaritimeModule: (targetTab?: string) => void;
  blackMode?: boolean;
  kpisRealtime?: any;
  liveSimulation?: any;
}

interface UrbanWatershedZone {
  id: string;
  name: string;
  city: "Grand Libreville" | "Port-Gentil";
  commune: string;
  population: number;
  meanElevationM: number;
  imperviousPct: number;
  drainageIndex: number;
  watershed: string;
  hotspots: string;
}

const URBAN_WATERSHEDS_MISSION_1: UrbanWatershedZone[] = [
  {
    id: "LBV-NZENG",
    name: "Bassin de Nzeng-Ayong & PK6",
    city: "Grand Libreville",
    commune: "Libreville (6e Arr.)",
    population: 118500,
    meanElevationM: 9.5,
    imperviousPct: 82,
    drainageIndex: 0.34,
    watershed: "Rivière Gué-Gué / Nzeng-Ayong",
    hotspots: "Carrefour Dragages, Rond-point Nzeng-Ayong, vallon PK6",
  },
  {
    id: "LBV-AKEBE",
    name: "Bassin d'Akébé & Vallée Sainte-Marie",
    city: "Grand Libreville",
    commune: "Libreville (3e Arr.)",
    population: 94200,
    meanElevationM: 8.2,
    imperviousPct: 86,
    drainageIndex: 0.31,
    watershed: "Rivière Batavéa / Sainte-Marie",
    hotspots: "Akébé-Plaine, Belle-Vue, pont Batavéa",
  },
  {
    id: "LBV-GUEGUE",
    name: "Bas de Gué-Gué, Kalikak & Louis",
    city: "Grand Libreville",
    commune: "Libreville (1er Arr.)",
    population: 62400,
    meanElevationM: 5.4,
    imperviousPct: 79,
    drainageIndex: 0.42,
    watershed: "Exutoire côtier Gué-Gué",
    hotspots: "Exutoire pont Gué-Gué, cuvette Kalikak",
  },
  {
    id: "LBV-LALALA",
    name: "Bassin de Lalala, Ozoungué & IAI",
    city: "Grand Libreville",
    commune: "Libreville (5e Arr.)",
    population: 88600,
    meanElevationM: 7.1,
    imperviousPct: 81,
    drainageIndex: 0.36,
    watershed: "Rivière Ogoumbié / Lowé",
    hotspots: "Carrefour IAI, Ozoungué, Lalala à droite",
  },
  {
    id: "LBV-OLOUMI",
    name: "Zone Industrielle d'Oloumi & Montagne Sainte",
    city: "Grand Libreville",
    commune: "Libreville (4e Arr.)",
    population: 54800,
    meanElevationM: 6.0,
    imperviousPct: 89,
    drainageIndex: 0.38,
    watershed: "Canal Batavéa / Estuaire",
    hotspots: "Axe commercial Oloumi, Gare Routière",
  },
  {
    id: "OWD-ALENAKIRI",
    name: "Owendo Centre, Alénakiri & Zone Portuaire",
    city: "Grand Libreville",
    commune: "Commune d'Owendo",
    population: 79400,
    meanElevationM: 6.8,
    imperviousPct: 76,
    drainageIndex: 0.48,
    watershed: "Rivière Igoumié / Estuaire du Komo",
    hotspots: "Alénakiri, cité OCTRA, accès port minéralier",
  },
  {
    id: "AKD-ANGONDJE",
    name: "Akanda — Angondjé, Sablière & Cap Estérias",
    city: "Grand Libreville",
    commune: "Commune d'Akanda",
    population: 68900,
    meanElevationM: 12.4,
    imperviousPct: 64,
    drainageIndex: 0.56,
    watershed: "Lagune / Mangroves Mondah",
    hotspots: "Zones basses Sablière, cités Angondjé",
  },
  {
    id: "POG-GRANDVILLAGE",
    name: "Port-Gentil — Grand Village & Mosquée",
    city: "Port-Gentil",
    commune: "Port-Gentil (2e Arr.)",
    population: 52300,
    meanElevationM: 2.4,
    imperviousPct: 85,
    drainageIndex: 0.28,
    watershed: "Nappe phréatique Île Mandji",
    hotspots: "Grand Village, Balise, cuvettes sableuses",
  },
  {
    id: "POG-SOGARES",
    name: "Port-Gentil — Sogares, Toboggan & Bac Aviation",
    city: "Port-Gentil",
    commune: "Port-Gentil (3e Arr.)",
    population: 44100,
    meanElevationM: 2.1,
    imperviousPct: 78,
    drainageIndex: 0.30,
    watershed: "Canaux Île Mandji / Baie du Cap Lopez",
    hotspots: "Quartier Sogares, axe Toboggan",
  },
  {
    id: "POG-LITTORAL",
    name: "Port-Gentil — Centre, Littoral & Base Pétrolière",
    city: "Port-Gentil",
    commune: "Port-Gentil (1er & 4e Arr.)",
    population: 39800,
    meanElevationM: 3.2,
    imperviousPct: 74,
    drainageIndex: 0.52,
    watershed: "Façade Maritime Baie de Lopez",
    hotspots: "Front de mer, zone portuaire Môle",
  },
];

interface ProvinceProfile {
  code: string;
  name: string;
  capital: string;
  populationEst: number;
  areaKm2: number;
  economicPillars: string;
  flagshipAssets: string;
  transportAndEnergy: string;
  gdpContributionSharePct: number;
  strategicFocus: string;
}

const GABON_9_PROVINCES: ProvinceProfile[] = [
  {
    code: "G1",
    name: "Estuaire",
    capital: "Libreville (Communes : Libreville, Owendo, Akanda, Ntoum)",
    populationEst: 935000,
    areaKm2: 20740,
    economicPillars:
      "Hub portuaire national (Owendo PMO/NOIP/OCT), transformation industrielle du bois (ZES de Nkok), services financiers, cimenterie (Ntoum), administration centrale.",
    flagshipAssets:
      "Complexe Portuaire d'Owendo, Zone Économique Spéciale de Nkok (GSEZ), Gare terminale SETRAG, Aéroport International Léon-Mba.",
    transportAndEnergy:
      "Barrages hydroélectriques de Kinguélé (57 MW) et Tchimbélé (68 MW), Centrales thermiques et flottantes Karpowership d'Alénakiri (70-150 MW), Terminus du Transgabonais.",
    gdpContributionSharePct: 38.5,
    strategicFocus:
      "Fluidité logistique port-rail à Owendo, résilience aux inondations urbaines et sécurisation de l'alimentation électrique du Grand Libreville.",
  },
  {
    code: "G8",
    name: "Ogooué-Maritime",
    capital: "Port-Gentil (Départements : Bendjé, Etimboué, Ndougou)",
    populationEst: 175000,
    areaKm2: 22890,
    economicPillars:
      "Capitale pétrolière et gazière du Gabon (production offshore et onshore Rabi/Gamba/Mandji), liquéfaction de gaz naturel (GNL Cap Lopez), raffinage (SOGARA), pêche industrielle.",
    flagshipAssets:
      "Terminal Pétrolier & Unité FSU GNL du Cap Lopez (Perenco), Terminal de Gamba (Assala Energy), Port en eau profonde de Port-Gentil.",
    transportAndEnergy:
      "Centrale thermique au gaz de Port-Gentil, corridor maritime Libreville - Port-Gentil, route Port-Gentil - Omboué.",
    gdpContributionSharePct: 31.0,
    strategicFocus:
      "Valorisation du gaz naturel (réduction du torchage), maintien du plateau pétrolier et protection côtière de l'Île Mandji (élévation moyenne < 3 m).",
  },
  {
    code: "G2",
    name: "Haut-Ogooué",
    capital: "Franceville (Pôles : Moanda, Mounana, Okondja, Léconi)",
    populationEst: 275000,
    areaKm2: 36547,
    economicPillars:
      "Premier pôle minier du pays : extraction mondiale de minerai de manganèse haute teneur (44% Mn) et transformation en silico-manganèse à Moanda (COMILOG / Eramet, Nouvelle Gabon Mining, CICMHZ).",
    flagshipAssets:
      "Plateaux de Bangombé et Okouma (Moanda), Complexe Métallurgique de Moanda (CMM), Université des Sciences et Techniques de Masuku (USTM).",
    transportAndEnergy:
      "Barrage hydroélectrique de Grand Poubara (160 MW sur l'Ogooué), Chemin de fer Transgabonais (SETRAG : Moanda - Franceville -> Owendo sur 648 km).",
    gdpContributionSharePct: 16.5,
    strategicFocus:
      "Augmentation de la capacité d'évacuation ferroviaire du manganèse et transformation locale à plus forte valeur ajoutée.",
  },
  {
    code: "G9",
    name: "Woleu-Ntem",
    capital: "Oyem (Pôles : Bitam, Mitzic, Minvoul, Médouneu)",
    populationEst: 168000,
    areaKm2: 38465,
    economicPillars:
      "Agro-industrie (hévéaculture à Mitzic/Bitam), agriculture vivrière et échanges commerciaux transfrontaliers majeurs (zone des Trois Frontières : Gabon - Cameroun - Guinée Équatoriale).",
    flagshipAssets:
      "Marché sous-régional d'Abang-Minko'o / Meyo-Kyè, plantations d'hévéa de Mitzic (SIAT), axe économique Oyem - Bitam.",
    transportAndEnergy:
      "Corridor routier RN2 (Ndzolè - Mitzic - Oyem - Bitam), projets de micro-hydroélectricité.",
    gdpContributionSharePct: 3.4,
    strategicFocus:
      "Structuration des corridors commerciaux terrestres CEMAC et souveraineté agro-alimentaire.",
  },
  {
    code: "G3",
    name: "Moyen-Ogooué",
    capital: "Lambaréné (Départements : Ogooué et des Lacs, Abanga-Bigné)",
    populationEst: 78000,
    areaKm2: 18535,
    economicPillars:
      "Carrefour fluvial et routier du centre du Gabon, agro-industrie de l'huile de palme (Olam Palm Gabon à Lambaréné/Kango), pêche continentale et foresterie durable.",
    flagshipAssets:
      "Gare ferroviaire et pont de Ndjolé (SETRAG), plantations et usines d'huile de palme, Centre de Recherches Médicales de Lambaréné (CERMEL).",
    transportAndEnergy:
      "Jonction stratégique RN1 / Fleuve Ogooué / Chemin de fer Transgabonais à Ndjolé.",
    gdpContributionSharePct: 2.8,
    strategicFocus:
      "Intermodalité fleuve Ogooué - rail - route et transformation agro-industrielle.",
  },
  {
    code: "G4",
    name: "Ngounié",
    capital: "Mouila (Pôles : Ndendé, Fougamou, Mbigou, Mandji)",
    populationEst: 112000,
    areaKm2: 37750,
    economicPillars:
      "Agro-industrie (palmier à huile à Mouila / Fougamou), exploitation forestière durable, potentiel hydroélectrique (Chutes de l'Impératrice Eugénie).",
    flagshipAssets:
      "Complexe agro-industriel de Mouila, site hydroélectrique de Fougamou.",
    transportAndEnergy:
      "Axe routier RN1 (Lambaréné - Fougamou - Mouila - Ndendé vers le Congo).",
    gdpContributionSharePct: 2.4,
    strategicFocus:
      "Développement hydroélectrique régional et désenclavement du corridor Sud.",
  },
  {
    code: "G6",
    name: "Ogooué-Ivindo",
    capital: "Makokou (Pôles : Booué, Mékambo, Ovan)",
    populationEst: 71000,
    areaKm2: 46075,
    economicPillars:
      "Gisement géant de minerai de fer à haute teneur de Belinga (Mékambo / Ivindo Iron), réserve forestière du Bassin du Congo (Parc National de l'Ivindo - UNESCO) et filière bois.",
    flagshipAssets:
      "Gisement de fer de Belinga (>1 milliard de tonnes de réserves estimées), Gares SETRAG de Booué et Ovan.",
    transportAndEnergy:
      "Traversée centrale par le Transgabonais (Booué), potentiel hydroélectrique des chutes de Kongou et Tsengué-Lélédi.",
    gdpContributionSharePct: 2.1,
    strategicFocus:
      "Mise en exploitation progressive du fer de Belinga et raccordement ferroviaire/portuaire dédié.",
  },
  {
    code: "G7",
    name: "Ogooué-Lolo",
    capital: "Koulamoutou (Pôles : Lastoursville, Pana, Iboundji)",
    populationEst: 73000,
    areaKm2: 25380,
    economicPillars:
      "Filière bois certifiée (1ère et 2e transformation autour de Lastoursville), orpaillage structuré et foresterie communautaire.",
    flagshipAssets:
      "Gare ferroviaire et pôle bois de Lastoursville (SETRAG), massifs forestiers de l'Ogooué-Lolo.",
    transportAndEnergy:
      "Corridor ferroviaire Transgabonais à Lastoursville permettant l'évacuation directe du bois vers Nkok et Owendo.",
    gdpContributionSharePct: 1.8,
    strategicFocus:
      "Traçabilité forestière et industrialisation locale du bois le long de l'axe ferroviaire.",
  },
  {
    code: "G5",
    name: "Nyanga",
    capital: "Tchibanga (Pôles : Mayumba, Moabi, Moulengui-Binza)",
    populationEst: 61000,
    areaKm2: 21285,
    economicPillars:
      "Champs pétroliers offshore Sud (Mayumba / Lucina), projet de port en eau profonde et centrale à gaz de Mayumba, pêche maritime et potentiel minier (fer de Baniaka / Milingui).",
    flagshipAssets:
      "Façade maritime de Mayumba, champs offshore Lucina / M'Bya (Perenco), Parc National de Mayumba.",
    transportAndEnergy:
      "Projet de centrale thermique au gaz de Mayumba et ouverture maritime du Sud-Gabon.",
    gdpContributionSharePct: 1.5,
    strategicFocus:
      "Création d'un troisième pôle portuaire et énergétique au Sud (Mayumba) en complément d'Owendo et de Port-Gentil.",
  },
];

export default function ObservatoryShowcasePortal({
  onOpenMaritimeModule,
  blackMode = false,
  kpisRealtime,
  liveSimulation,
}: ObservatoryShowcasePortalProps) {
  // État du Simulateur Interactif Mission I (Climat & Inondations Urbaines Libreville / Port-Gentil)
  const [rainShockMm24h, setRainShockMm24h] = useState<number>(115);
  const [drainageCleaningPct, setDrainageCleaningPct] = useState<number>(25);
  const [selectedCityFilter, setSelectedCityFilter] = useState<
    "ALL" | "Grand Libreville" | "Port-Gentil"
  >("ALL");

  // État de l'Explorateur des 9 Provinces du Gabon (Mission III / Atlas Territorial)
  const [selectedProvinceCode, setSelectedProvinceCode] = useState<string>("G1");

  const bgCard = blackMode
    ? "bg-[#080b11] border-slate-800/90"
    : "bg-slate-900/80 border-slate-800/90";
  const bgSubCard = blackMode
    ? "bg-[#030508] border-slate-800/80"
    : "bg-slate-950/90 border-slate-800/90";

  // Calcul du Modèle Hydro-Topographique ICVI (Mission I) en temps réel
  const mission1Simulation = useMemo(() => {
    const rainNorm = Math.min(1.0, Math.max(0.05, rainShockMm24h / 220.0));
    const cleaningBonus = (drainageCleaningPct / 100.0) * 0.35;

    const evaluatedZones = URBAN_WATERSHEDS_MISSION_1.filter(
      (z) => selectedCityFilter === "ALL" || z.city === selectedCityFilter
    ).map((z) => {
      const elevInv = Math.max(0.05, 1.0 - Math.min(1.0, z.meanElevationM / 22.0));
      const impermNorm = z.imperviousPct / 100.0;
      const effDrainage = Math.min(0.95, z.drainageIndex + cleaningBonus);

      // Équation ICVI : 100 * (0.34*Rain + 0.24*Elev_inv + 0.20*Imperm + 0.22*(1 - Drain_eff))
      const rawScore =
        100.0 *
        (0.34 * rainNorm +
          0.24 * elevInv +
          0.2 * impermNorm +
          0.22 * (1.0 - effDrainage));
      const icviScore = Number(Math.min(98.0, Math.max(12.0, rawScore)).toFixed(1));

      let riskLevel = "Faible";
      let badgeClass = "bg-emerald-500/20 text-emerald-300 border-emerald-500/30";
      if (icviScore >= 72) {
        riskLevel = "Critique";
        badgeClass = "bg-rose-500/20 text-rose-300 border-rose-500/30";
      } else if (icviScore >= 56) {
        riskLevel = "Élevé";
        badgeClass = "bg-amber-500/20 text-amber-300 border-amber-500/30";
      } else if (icviScore >= 40) {
        riskLevel = "Modéré";
        badgeClass = "bg-sky-500/20 text-sky-300 border-sky-500/30";
      }

      const exposedFraction = Math.min(0.68, Math.pow(icviScore / 100.0, 1.85) * 0.72);
      const exposedPop = Math.round(z.population * exposedFraction);

      return {
        ...z,
        effDrainage: Number((effDrainage * 100).toFixed(0)),
        icviScore,
        riskLevel,
        badgeClass,
        exposedPop,
      };
    });

    const totalExposedPop = evaluatedZones.reduce((acc, z) => acc + z.exposedPop, 0);
    const meanIcvi =
      evaluatedZones.reduce((acc, z) => acc + z.icviScore, 0) /
      Math.max(1, evaluatedZones.length);
    const criticalCount = evaluatedZones.filter((z) => z.icviScore >= 72).length;

    return {
      zones: evaluatedZones,
      totalExposedPop,
      meanIcvi: Number(meanIcvi.toFixed(1)),
      criticalCount,
    };
  }, [rainShockMm24h, drainageCleaningPct, selectedCityFilter]);

  const selectedProvince = useMemo(() => {
    return (
      GABON_9_PROVINCES.find((p) => p.code === selectedProvinceCode) ||
      GABON_9_PROVINCES[0]
    );
  }, [selectedProvinceCode]);

  return (
    <div className="space-y-6">
      {/* 1. Bannière de Présentation Globale de l'Observatoire Numérique du Gabon */}
      <div className={`border rounded-xl p-6 shadow-xl ${bgCard}`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Portail Central des Travaux
              </span>
              <span className="px-2.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Data Science • Cartographie SIG • Modélisation Mathématique &amp; Économique
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Observatoire Numérique du Gabon — Catalogue des Outils &amp; Modèles Interactifs
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Ce portail rassemble l&apos;ensemble des outils numériques, cartes interactives et
              simulateurs développés pour valoriser les données du Gabon et de l&apos;espace CEMAC.
              Chaque réalisation croise des données géospatiales, physiques et macro-économiques
              afin de rendre les dynamiques du pays accessibles, visuelles et directement
              exploitables.
            </p>
          </div>

          {/* 4 Chiffres Clés du Portail Global */}
          <div className="grid grid-cols-2 gap-3 shrink-0 sm:min-w-[320px]">
            <div className={`border rounded-xl p-3.5 ${bgSubCard}`}>
              <div className="text-[11px] text-slate-400">Outils Interactifs Actifs</div>
              <div className="text-xl font-bold text-emerald-400 font-mono mt-0.5">
                3 Modules
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Climat, Maritime AIS &amp; Atlas 9 Provinces
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${bgSubCard}`}>
              <div className="text-[11px] text-slate-400">Couverture Territoriale</div>
              <div className="text-xl font-bold text-amber-300 font-mono mt-0.5">
                9 Provinces
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Estuaire, Ogooué-Maritime, Haut-Ogooué...
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${bgSubCard}`}>
              <div className="text-[11px] text-slate-400">Modèles Mathématiques</div>
              <div className="text-xl font-bold text-sky-300 font-mono mt-0.5">7 Équations</div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                ICVI, ΔDraft×TPC, Erlang-C, OLS, RLS, Kalman
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${bgSubCard}`}>
              <div className="text-[11px] text-slate-400">Code &amp; Méthodologie</div>
              <div className="text-xl font-bold text-white font-mono mt-0.5">Open Source</div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Python GeoPandas • Django • Next.js
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cartes de Synthèse des Travaux (Accès Rapide aux 3 Réalisations Actives + 2 Travaux en Cours) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Carte Travail N°1 */}
        <div className={`border border-sky-500/35 rounded-xl p-5 flex flex-col justify-between ${bgCard}`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                Réalisation N°1 • Climat &amp; Urbanisme
              </span>
              <span className="text-[11px] font-mono text-emerald-400">Interactif ci-dessous</span>
            </div>
            <h3 className="text-base font-bold text-white">
              Observatoire Climatique, Pluviométrie ERA5 &amp; Risque d&apos;Inondation Urbaine
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Modélisation hydro-topographique de la vulnérabilité aux inondations (Indice ICVI) sur
              les bassins versants du Grand Libreville (Libreville, Owendo, Akanda) et de
              Port-Gentil (Île Mandji).
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-mono">10 Bassins Versants • ERA5</span>
            <a
              href="#module-climat-inondations"
              className="px-3 py-1.5 rounded-lg font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 transition"
            >
              Tester le Simulateur ICVI
            </a>
          </div>
        </div>

        {/* Carte Travail N°2 */}
        <div className={`border border-emerald-500/40 rounded-xl p-5 flex flex-col justify-between ${bgCard}`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Réalisation N°2 • Maritime &amp; Économie
              </span>
              <span className="text-[11px] font-mono text-emerald-400">
                AIS Temps Réel ({kpisRealtime?.active_vessels_count ?? 0})
              </span>
            </div>
            <h3 className="text-base font-bold text-white">
              Radar Maritime (AIS), Activité Portuaire &amp; Matières Premières du Gabon
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Suivi cartographique des navires à Owendo et au Cap Lopez (IMO/MMSI réels), jaugeage
              hydrostatique par tirant d&apos;eau (ΔDraft × TPC), fluidité Erlang-C et simulateur
              PIB / Loi de Finances ({liveSimulation?.simTotalAnnual || 5850} Mds FCFA FOB).
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-mono">5 Modules Analytiques</span>
            <button
              type="button"
              onClick={() => onOpenMaritimeModule("radar")}
              className="px-3 py-1.5 rounded-lg font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition"
            >
              Ouvrir le Radar Maritime
            </button>
          </div>
        </div>

        {/* Carte Travail N°3 */}
        <div className={`border border-amber-500/35 rounded-xl p-5 flex flex-col justify-between ${bgCard}`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Réalisation N°3 • Territoire &amp; Provinces
              </span>
              <span className="text-[11px] font-mono text-amber-300">G1 à G9</span>
            </div>
            <h3 className="text-base font-bold text-white">
              Atlas Numérique des 9 Provinces : Économie, Énergie &amp; Infrastructures
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Profilage territorial comparé des 9 provinces du Gabon : poids économique, actifs
              industriels et miniers (Moanda, Belinga, Nkok, Cap Lopez, Mayumba), barrages
              hydroélectriques et corridors de transport.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-mono">9 Provinces • SIG</span>
            <a
              href="#module-atlas-provinces"
              className="px-3 py-1.5 rounded-lg font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 transition"
            >
              Explorer les 9 Provinces
            </a>
          </div>
        </div>
      </div>

      {/* =========================================================================
          MODULE INTERACTIF A : RÉALISATION N°1 (CLIMAT & INONDATIONS URBAINES)
         ========================================================================= */}
      <div
        id="module-climat-inondations"
        className={`border rounded-xl p-6 space-y-5 shadow-xl ${bgCard}`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
              Simulateur Interactif — Réalisation N°1
            </span>
            <h3 className="text-lg font-bold text-white mt-1">
              Observatoire Climatique &amp; Vulnérabilité aux Inondations Urbaines (Libreville,
              Owendo, Akanda &amp; Port-Gentil)
            </h3>
            <p className="text-xs text-slate-400">
              Modèle mathématique ICVI croisant l&apos;intensité pluviométrique (mm/24h),
              l&apos;altitude topographique moyenne, le taux d&apos;imperméabilisation des sols et
              la capacité de drainage des bassins versants.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "Grand Libreville", "Port-Gentil"] as const).map((cityOpt) => (
              <button
                key={cityOpt}
                type="button"
                onClick={() => setSelectedCityFilter(cityOpt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  selectedCityFilter === cityOpt
                    ? "bg-sky-400 text-slate-950"
                    : `${bgSubCard} text-slate-300 border hover:border-slate-700`
                }`}
              >
                {cityOpt === "ALL" ? "Toutes les Zones (10)" : cityOpt}
              </button>
            ))}
          </div>
        </div>

        {/* Sliders de simulation Pluviométrie & Curage des canaux */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`lg:col-span-5 border rounded-xl p-4 space-y-4 ${bgSubCard}`}>
            <div className="text-xs font-bold text-white border-b border-slate-800 pb-2">
              Paramètres de Simulation Hydro-Météorologique
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">
                  1. Cumul Pluviométrique en 24h (Averse tropicale) :
                </span>
                <span className="font-mono font-bold text-sky-300">{rainShockMm24h} mm / 24h</span>
              </div>
              <input
                type="range"
                min={25}
                max={220}
                step={5}
                value={rainShockMm24h}
                onChange={(e) => setRainShockMm24h(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                <span>Pluie modérée (30 mm)</span>
                <span>Orage intense (115 mm)</span>
                <span>Crue centennale (220 mm)</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">
                  2. Taux de Curage &amp; Aménagement des Canaux de Drainage :
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  +{drainageCleaningPct}% de capacité
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={drainageCleaningPct}
                onChange={(e) => setDrainageCleaningPct(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                <span>Canaux obstrués (0%)</span>
                <span>Entretien partiel (50%)</span>
                <span>Curage intégral (100%)</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-800 text-xs">
              <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Indice ICVI Moyen</span>
                <span className="font-mono font-bold text-white text-sm">
                  {mission1Simulation.meanIcvi} / 100
                </span>
              </div>
              <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Zones Critiques</span>
                <span className="font-mono font-bold text-rose-400 text-sm">
                  {mission1Simulation.criticalCount} bassins
                </span>
              </div>
              <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Population Exposée</span>
                <span className="font-mono font-bold text-amber-300 text-sm">
                  {mission1Simulation.totalExposedPop.toLocaleString("fr-FR")} hab.
                </span>
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-400 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
              ICVI_z = 100 · [0.34·R_norm + 0.24·(1 - Z_alt/22) + 0.20·I_sol + 0.22·(1 - D_eff)]
            </div>
          </div>

          {/* Tableau des 10 Bassins Versants Urbains */}
          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                  <th className="py-2.5 px-2.5">Bassin Versant &amp; Points Chauds</th>
                  <th className="py-2.5 px-2.5">Ville / Commune</th>
                  <th className="py-2.5 px-2.5 text-right">Altitude Moy.</th>
                  <th className="py-2.5 px-2.5 text-right">Imperm. Sol</th>
                  <th className="py-2.5 px-2.5 text-right">Score ICVI</th>
                  <th className="py-2.5 px-2.5 text-right">Pop. Exposée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {mission1Simulation.zones.map((z) => (
                  <tr key={z.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-white">{z.name}</div>
                      <div className="text-[10px] text-slate-400">{z.hotspots}</div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span className="text-slate-200 font-medium">{z.city}</span>
                      <div className="text-[10px] text-slate-400">{z.commune}</div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">
                      {z.meanElevationM} m
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">
                      {z.imperviousPct}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border ${z.badgeClass}`}
                      >
                        {z.icviScore}/100 ({z.riskLevel})
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-bold text-amber-300">
                      {z.exposedPop.toLocaleString("fr-FR")} hab.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* =========================================================================
          MODULE INTERACTIF B : RÉALISATION N°3 (ATLAS DES 9 PROVINCES DU GABON)
         ========================================================================= */}
      <div
        id="module-atlas-provinces"
        className={`border rounded-xl p-6 space-y-5 shadow-xl ${bgCard}`}
      >
        <div className="border-b border-slate-800 pb-4">
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Explorateur Territorial — Réalisation N°3
          </span>
          <h3 className="text-lg font-bold text-white mt-1">
            Atlas Numérique des 9 Provinces du Gabon : Pôles Économiques, Ressources &amp;
            Infrastructures
          </h3>
          <p className="text-xs text-slate-400">
            Sélectionnez une province (G1 à G9) pour analyser sa contribution économique, ses actifs
            industriels/miniers et ses infrastructures de transport et d&apos;énergie.
          </p>
        </div>

        {/* Sélecteur des 9 Provinces (G1 à G9) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2">
          {GABON_9_PROVINCES.map((prov) => {
            const isSel = prov.code === selectedProvinceCode;
            return (
              <button
                key={prov.code}
                type="button"
                onClick={() => setSelectedProvinceCode(prov.code)}
                className={`p-2.5 rounded-xl border text-left transition ${
                  isSel
                    ? "bg-amber-400 text-slate-950 border-amber-300 font-bold shadow-md"
                    : `${bgSubCard} text-slate-300 hover:border-slate-700`
                }`}
              >
                <div className="text-[10px] font-mono opacity-80">{prov.code}</div>
                <div className="text-xs font-bold truncate">{prov.name}</div>
                <div
                  className={`text-[10px] font-mono mt-0.5 ${
                    isSel ? "text-slate-900" : "text-emerald-400"
                  }`}
                >
                  {prov.gdpContributionSharePct}% PIB
                </div>
              </button>
            );
          })}
        </div>

        {/* Fiche Détaillée de la Province Sélectionnée */}
        <div className={`border rounded-xl p-5 ${bgSubCard}`}>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-800 pb-3.5 mb-4">
            <div>
              <div className="text-xs font-mono text-amber-300">
                PROVINCE {selectedProvince.code} — CHEF-LIEU : {selectedProvince.capital}
              </div>
              <h4 className="text-xl font-bold text-white mt-0.5">
                Province de l&apos;{selectedProvince.name}
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <div className="bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px] font-sans">Population est.</span>
                <span className="text-white font-bold">
                  {selectedProvince.populationEst.toLocaleString("fr-FR")} hab.
                </span>
              </div>
              <div className="bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px] font-sans">Superficie</span>
                <span className="text-white font-bold">
                  {selectedProvince.areaKm2.toLocaleString("fr-FR")} km²
                </span>
              </div>
              <div className="bg-slate-900 px-3 py-1.5 rounded-lg border border-emerald-500/40">
                <span className="text-emerald-300 block text-[10px] font-sans">
                  Poids Économique
                </span>
                <span className="text-emerald-300 font-bold">
                  {selectedProvince.gdpContributionSharePct}% du PIB National
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-1">
              <div className="font-bold text-amber-300 uppercase text-[10px] tracking-wider">
                1. Filières Économiques &amp; Ressources Stratégiques
              </div>
              <p className="text-slate-200 leading-relaxed">{selectedProvince.economicPillars}</p>
            </div>

            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-1">
              <div className="font-bold text-sky-300 uppercase text-[10px] tracking-wider">
                2. Actifs Industriels, Miniers &amp; Scientifiques Majeurs
              </div>
              <p className="text-slate-200 leading-relaxed">{selectedProvince.flagshipAssets}</p>
            </div>

            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-1">
              <div className="font-bold text-emerald-300 uppercase text-[10px] tracking-wider">
                3. Infrastructures d&apos;Énergie &amp; Corridors de Transport
              </div>
              <p className="text-slate-200 leading-relaxed">
                {selectedProvince.transportAndEnergy}
              </p>
            </div>

            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-1">
              <div className="font-bold text-purple-300 uppercase text-[10px] tracking-wider">
                4. Enjeu Prioritaire de Modélisation &amp; Politique Publique
              </div>
              <p className="text-slate-200 leading-relaxed">{selectedProvince.strategicFocus}</p>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          3. FEUILLE DE ROUTE DES PROCHAINS TRAVAUX DE L'OBSERVATOIRE
         ========================================================================= */}
      <div className={`border rounded-xl p-6 space-y-4 ${bgCard}`}>
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
            Programme de Recherche &amp; Prochains Outils
          </span>
          <h3 className="text-base font-bold text-white mt-1">
            Prochaines Publications de l&apos;Observatoire Numérique du Gabon
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className={`border rounded-xl p-4 space-y-1.5 ${bgSubCard}`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">
                Réalisation N°4 — Observatoire Énergétique, Réseau SEEG &amp; Transition
                Hydro-Gazière
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                En préparation
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Cartographie des réseaux interconnectés (Estuaire, Louetsi, Haut-Ogooué), modélisation
              de la charge électrique entre barrages (Kinguélé, Tchimbélé, Grand Poubara, Ngoulmendjim)
              et centrales thermiques/flottantes, et réduction du torchage gazier.
            </p>
          </div>

          <div className={`border rounded-xl p-4 space-y-1.5 ${bgSubCard}`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">
                Réalisation N°5 — Observatoire de la Souveraineté Alimentaire, Inflation &amp;
                Flux Intra-CEMAC
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                En préparation
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Analyse quantitative de la dépendance aux importations alimentaires maritimes et
              terrestres (corridor Cameroun - Woleu-Ntem - Libreville), structure des prix et
              modélisation du potentiel de substitution par la production agricole locale.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
