import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 10;

// Cache serveur 1 heure par vesselId GFW (données d'identité quasi-statiques)
const VESSEL_IDENTITY_CACHE = new Map<string, { ts: number; data: any }>();
const IDENTITY_TTL_MS = 60 * 60 * 1000;

function sanitizeToken(raw?: string): string {
  return (raw || "")
    .replace(/^['"`\s]+|['"`\s]+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .replace(/\s+/g, "");
}

function formatVesselClass(rawClass?: string | null): string {
  if (!rawClass) return "Non classifié";
  const map: Record<string, string> = {
    tug: "Remorqueur / Pousseur (Tug)",
    cargo: "Cargo / Vraquier (Cargo)",
    bulk_carrier: "Vraquier Minéralier (Bulk Carrier)",
    tanker: "Pétrolier / Chimiquier (Tanker)",
    container: "Porte-conteneurs (Container)",
    fishing: "Navire de Pêche",
    trawlers: "Chalutier Industriel (Trawler)",
    tuna_purse_seines: "Thonier Senneur (Purse Seine)",
    drifting_longlines: "Palangrier (Longliner)",
    supply_vessel: "Ravitailleur Offshore (Supply/PSV)",
    support: "Navire de Support Offshore",
    passenger: "Navire Passagers / Navette",
    dredge: "Drague Portuaire",
    bunker: "Souteur / Ravitailleur Carburant",
    other_non_fishing: "Navire Commercial / Services",
  };
  const key = rawClass.toLowerCase().trim();
  return map[key] || rawClass.replace(/_/g, " ");
}

export async function GET(request: NextRequest) {
  const vesselId = (request.nextUrl.searchParams.get("id") || "").trim();
  if (!vesselId || vesselId.length < 6) {
    return NextResponse.json(
      { ok: false, error: "Paramètre id (vesselId GFW) manquant ou invalide." },
      { status: 400 }
    );
  }

  const now = Date.now();
  const cached = VESSEL_IDENTITY_CACHE.get(vesselId);
  if (cached && now - cached.ts < IDENTITY_TTL_MS) {
    return NextResponse.json(cached.data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const token = sanitizeToken(process.env.GFW_API_TOKEN);
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Token GFW_API_TOKEN absent de l'environnement serveur." },
      { status: 503 }
    );
  }

  try {
    const url = `https://gateway.api.globalfishingwatch.org/v3/vessels/${encodeURIComponent(
      vesselId
    )}?dataset=public-global-vessel-identity:latest`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return NextResponse.json(
        { ok: false, error: `GFW Vessel API HTTP ${res.status}: ${txt.slice(0, 120)}` },
        { status: res.status }
      );
    }

    const raw = await res.json();
    const selfList = Array.isArray(raw?.selfReportedInfo) ? raw.selfReportedInfo : [];
    const combinedList = Array.isArray(raw?.combinedSourcesInfo) ? raw.combinedSourcesInfo : [];
    const regInfoList = Array.isArray(raw?.registryInfo) ? raw.registryInfo : [];
    const regOwners = Array.isArray(raw?.registryOwners) ? raw.registryOwners : [];
    const regAuths = Array.isArray(raw?.registryPublicAuthorizations)
      ? raw.registryPublicAuthorizations
      : [];

    const latestSelf = selfList[0] || {};
    const combined = combinedList[0] || {};
    const latestReg = regInfoList[0] || {};

    const imo = latestReg?.imoNumber || latestSelf?.imo || null;
    const callsign = latestReg?.callsign || latestSelf?.callsign || null;
    const lengthM =
      latestReg?.lengthM ?? combined?.bestLengthM?.[0]?.value ?? null;
    const tonnageGt =
      latestReg?.tonnageGt ?? combined?.bestTonnageGt?.[0]?.value ?? null;
    const enginePowerKw =
      latestReg?.enginePowerKw ?? combined?.bestEnginePowerKw?.[0]?.value ?? null;
    const maxSpeedKn = combined?.maxSpeedKn?.[0]?.value ?? null;

    const rawClass =
      combined?.atomicClassSc?.[0]?.value ||
      combined?.vesselClassSc?.[0]?.value ||
      combined?.geartypes?.[0]?.name ||
      combined?.shiptypes?.[0]?.name ||
      null;
    const classScore = combined?.atomicClassScoreSc?.[0]?.value ?? null;

    const owners = regOwners
      .map((o: any) => o?.name)
      .filter((n: any) => typeof n === "string" && n.trim().length > 0);
    const uniqueOwners = Array.from(new Set(owners)).slice(0, 3);

    const authorizations = regAuths
      .map((a: any) => a?.sourceCode)
      .filter((s: any) => typeof s === "string" && s.trim().length > 0);
    const uniqueAuths = Array.from(new Set(authorizations)).slice(0, 5);

    const payload = {
      ok: true,
      vessel_id_gfw: vesselId,
      imo: imo ? String(imo) : null,
      callsign: callsign ? String(callsign) : null,
      shipname: latestSelf?.shipname || latestReg?.shipname || null,
      ssvid: latestSelf?.ssvid || latestReg?.ssvid || null,
      flag_iso3: latestSelf?.flag || latestReg?.flag || null,
      vessel_class_raw: rawClass,
      vessel_class_label: formatVesselClass(rawClass),
      vessel_class_confidence_pct:
        typeof classScore === "number" ? Number((classScore * 100).toFixed(1)) : null,
      length_m: typeof lengthM === "number" ? Number(lengthM.toFixed(1)) : null,
      tonnage_gt: typeof tonnageGt === "number" ? Math.round(tonnageGt) : null,
      engine_power_kw: typeof enginePowerKw === "number" ? Math.round(enginePowerKw) : null,
      max_speed_kn: typeof maxSpeedKn === "number" ? Number(maxSpeedKn.toFixed(1)) : null,
      owners: uniqueOwners,
      public_authorizations: uniqueAuths,
      transmission_date_from: latestSelf?.transmissionDateFrom || null,
      transmission_date_to: latestSelf?.transmissionDateTo || null,
      source: "Global Fishing Watch Vessel Identity Registry v3",
    };

    VESSEL_IDENTITY_CACHE.set(vesselId, { ts: now, data: payload });

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Erreur réseau GFW Vessel Identity" },
      { status: 500 }
    );
  }
}
