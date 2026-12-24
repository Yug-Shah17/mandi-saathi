// Provenance-aware price loading for the comparison prototype.
//
// Order of preference, mirroring dist/data-client.js:
//   1. live      — official observations from the local FastAPI backend
//                  (reaches data.gov.in only when that server has a key).
//                  Requires the documented Vite proxy: run `vite` with
//                  VITE_API_PROXY=http://127.0.0.1:8790
//   2. cached    — last official observations saved on this device.
//   3. demo      — explicitly labelled sample data shipped with the prototype.
//                  Never represented as official.
//   4. unavailable — nothing to show; the user enters prices manually.
//
// No API keys are read or stored here; the proxy target comes from an
// environment variable only.

export type DataStatus = "live" | "cached" | "stale" | "demo" | "unavailable";

export interface PriceRecord {
  commodity: string;
  state: string;
  district: string;
  market: string;
  modal_price: number;
  min_price?: number | null;
  max_price?: number | null;
  arrival_date: string | null;
  variety?: string;
  grade?: string;
  is_demo?: boolean;
}

export interface PriceBundle {
  records: PriceRecord[];
  data_status: DataStatus;
  is_demo: boolean;
  is_live: boolean;
  is_stale: boolean;
  state: string;
  district: string;
  fetched_at: string | null;
  reason?: string;
}

export interface Region {
  state: string;
  district: string;
}

export const DEFAULT_REGION: Region = { state: "Maharashtra", district: "Nashik" };

export const SAMPLE_CROPS = ["Onion", "Pomegranate", "Soybean", "Maize"] as const;
export const SAMPLE_STATES = ["Maharashtra", "Madhya Pradesh", "Karnataka", "Gujarat"] as const;
export const SAMPLE_DISTRICTS: Record<string, string[]> = {
  Maharashtra: ["Nashik", "Pune", "Nagpur", "Aurangabad"],
  "Madhya Pradesh": ["Indore", "Bhopal", "Guna"],
  Karnataka: ["Bengaluru", "Hubballi"],
  Gujarat: ["Ahmedabad", "Surat"],
};

const CACHE_PREFIX = "mandi-proto:v1";
const FETCH_TIMEOUT_MS = 8000;

function cacheKey(crop: string, region: Region): string {
  return `${CACHE_PREFIX}:${region.state}::${region.district}::${crop}`;
}

function readCache(crop: string, region: Region): PriceBundle | null {
  try {
    const raw = localStorage.getItem(cacheKey(crop, region));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PriceBundle;
    if (!parsed || !Array.isArray(parsed.records) || !parsed.records.length) return null;
    if (parsed.is_demo) return null; // never re-label sample data as cached official data
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(crop: string, region: Region, bundle: PriceBundle): void {
  try {
    localStorage.setItem(cacheKey(crop, region), JSON.stringify(bundle));
  } catch {
    // Storage may be full or blocked; calculations still work.
  }
}

function validRecord(r: PriceRecord, crop: string, region: Region, demo: boolean): boolean {
  if (!r || r.commodity !== crop || r.state !== region.state) return false;
  if (typeof r.market !== "string" || !r.market.trim()) return false;
  if (!Number.isFinite(Number(r.modal_price)) || Number(r.modal_price) <= 0) return false;
  if (demo) return r.is_demo === true && r.arrival_date === null;
  const d = r.arrival_date;
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return true;
}

function validate(data: PriceBundle, crop: string, region: Region): PriceBundle {
  const demo = data.data_status === "demo" && data.is_demo === true;
  const ok = Array.isArray(data.records) && data.records.length > 0 &&
    data.records.every((r) => validRecord(r, crop, region, demo));
  if (!ok) throw new Error("Invalid price observations");
  if (demo) return { ...data, is_live: false, is_stale: false };
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const stale = data.records.some(
    (r) => r.arrival_date && (Date.parse(today) - Date.parse(r.arrival_date)) / 86400000 > 1,
  );
  return {
    ...data,
    is_demo: false,
    is_stale: stale,
    data_status: stale ? "stale" : data.data_status,
    is_live: !stale && data.data_status === "live",
  };
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`Price service unavailable (${res.status})`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadSample(crop: string, region: Region): Promise<PriceBundle> {
  const all = await fetchJson("./sample-prices.json") as Record<string, PriceRecord[]>;
  const records = (all[crop] ?? []).filter(
    (r) => r.state === region.state && r.district === region.district,
  );
  if (!records.length) {
    return {
      records: [],
      data_status: "unavailable",
      is_demo: false,
      is_live: false,
      is_stale: false,
      state: region.state,
      district: region.district,
      fetched_at: null,
      reason: "no_sample_data",
    };
  }
  return validate(
    {
      records,
      data_status: "demo",
      is_demo: true,
      is_live: false,
      is_stale: false,
      state: region.state,
      district: region.district,
      fetched_at: null,
    },
    crop,
    region,
  );
}

export async function loadPrices(crop: string, region: Region): Promise<PriceBundle> {
  // 1. live via documented proxy (no key handled client-side)
  try {
    const raw = await fetchJson(
      `/api/mandi-prices?state=${encodeURIComponent(region.state)}` +
        `&district=${encodeURIComponent(region.district)}&commodity=${encodeURIComponent(crop)}`,
    );
    const bundle = validate(raw as PriceBundle, crop, region);
    if (!bundle.is_demo) {
      writeCache(crop, region, bundle);
      return bundle;
    }
  } catch {
    // fall through to cache / sample
  }
  // 2. last official observations saved on this device
  const cached = readCache(crop, region);
  if (cached) {
    return { ...cached, data_status: "cached", is_live: false, is_stale: false, reason: "device_cache" };
  }
  // 3. explicitly labelled sample data
  try {
    return await loadSample(crop, region);
  } catch {
    // 4. nothing usable
    return {
      records: [],
      data_status: "unavailable",
      is_demo: false,
      is_live: false,
      is_stale: false,
      state: region.state,
      district: region.district,
      fetched_at: null,
      reason: "fetch_failed",
    };
  }
}

export interface StatusLabels {
  badge: string;
  detail: string;
  tone: "example" | "live" | "cached" | "stale" | "unavailable";
}

/** Human-readable provenance label; never lets sample data read as official. */
export function describeStatus(bundle: PriceBundle | null): StatusLabels {
  if (!bundle || bundle.data_status === "unavailable" || bundle.records.length === 0) {
    return {
      badge: "Unavailable",
      detail: "No price feed — enter prices manually.",
      tone: "unavailable",
    };
  }
  const dates = [...new Set(bundle.records.map((r) => r.arrival_date).filter(Boolean))].sort().join(", ");
  const suffix = dates ? ` · ${dates}` : "";
  switch (bundle.data_status) {
    case "demo":
      return {
        badge: "Sample data",
        detail: "Illustrative example prices — not official market observations.",
        tone: "example",
      };
    case "live":
      return { badge: "Live", detail: `Official observations${suffix}`, tone: "live" };
    case "cached":
      return { badge: "Cached", detail: `Saved official observations${suffix}`, tone: "cached" };
    case "stale":
      return { badge: "Outdated", detail: `Old observations${suffix} — verify before travel`, tone: "stale" };
    default:
      return { badge: "Unavailable", detail: "Prices unavailable — enter prices manually.", tone: "unavailable" };
  }
}
