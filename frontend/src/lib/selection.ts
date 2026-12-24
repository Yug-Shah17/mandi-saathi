// Selection helpers preventing two provenance/identity bugs:
//  1. Ticker/calculator provenance disagreement — every consumer derives the
//     status/source/as-of from one shared `provenanceOf`, so the ticker and the
//     calculator can never show different sources for the same bundle.
//  2. Same-name market mixups — `selectionKey` is a normalized, district- and
//     date-aware canonical key, and `resolveSelection` matches only that exact
//     key (fails closed, never name-only), so identically named markets in
//     different districts/states/commodities are never confused.
//
// Pure and deterministic: no storage, network, DOM, or clock access.

import type { DataStatus, PriceBundle, PriceRecord } from "./data";

export interface SelectionKeyParts {
  state: string;
  district: string;
  market: string;
  commodity: string;
  arrival_date: string | null;
}

function normalizeText(v: string): string {
  return String(v ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeDate(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const trimmed = String(v).trim();
  return trimmed === "" ? null : trimmed;
}

export function selectionKey(parts: SelectionKeyParts): string {
  return "msk1:" + JSON.stringify([
    normalizeText(parts.state),
    normalizeText(parts.district),
    normalizeText(parts.market),
    normalizeText(parts.commodity),
    normalizeDate(parts.arrival_date),
  ]);
}

export function recordKey(record: PriceRecord): string {
  return selectionKey({
    state: record.state,
    district: record.district,
    market: record.market,
    commodity: record.commodity,
    arrival_date: record.arrival_date,
  });
}

const SOURCE_LABELS: Record<DataStatus, string> = {
  live: "Official observations via data.gov.in (local backend)",
  cached: "Saved official observations on this device",
  stale: "Outdated official observations",
  demo: "Illustrative sample data — not official",
  unavailable: "No price feed",
};

export interface SelectionProvenance {
  status: DataStatus;
  source: string;
  as_of: string | null;
  fetched_at: string | null;
}

export function provenanceOf(bundle: PriceBundle | null | undefined): SelectionProvenance {
  const records = Array.isArray(bundle?.records) ? bundle!.records : [];
  if (!bundle || records.length === 0 || bundle.data_status === "unavailable") {
    return {
      status: "unavailable",
      source: SOURCE_LABELS.unavailable,
      as_of: null,
      fetched_at: null,
    };
  }
  let as_of: string | null = null;
  for (const r of records) {
    const d = r?.arrival_date ?? null;
    if (typeof d === "string" && d.trim() !== "" && (as_of === null || d > as_of)) {
      as_of = d;
    }
  }
  return {
    status: bundle.data_status,
    source: SOURCE_LABELS[bundle.data_status] ?? SOURCE_LABELS.unavailable,
    as_of,
    fetched_at: bundle.fetched_at ?? null,
  };
}

export type SelectionFailureReason = "no_key" | "empty_bundle" | "not_found";

export type SelectionResult =
  | { found: true; key: string; record: PriceRecord; provenance: SelectionProvenance }
  | { found: false; key: string; reason: SelectionFailureReason; provenance: SelectionProvenance };

export function resolveSelection(
  key: string | null | undefined,
  bundle: PriceBundle | null | undefined,
): SelectionResult {
  const provenance = provenanceOf(bundle);
  const normalizedKey =
    typeof key === "string" && key.trim() !== "" ? key : null;
  if (normalizedKey === null) {
    return { found: false, key: "", reason: "no_key", provenance };
  }
  const records = Array.isArray(bundle?.records) ? bundle!.records : [];
  if (!bundle || records.length === 0) {
    return { found: false, key: normalizedKey, reason: "empty_bundle", provenance };
  }
  for (const record of records) {
    if (recordKey(record) === normalizedKey) {
      return { found: true, key: normalizedKey, record, provenance };
    }
  }
  return { found: false, key: normalizedKey, reason: "not_found", provenance };
}

export interface ScenarioSelectionState {
  bundle: PriceBundle | null;
  selectionKey: string | null;
}

export function applyScenarioPreset(
  bundle: PriceBundle | null | undefined,
  currentKey: string | null | undefined,
): ScenarioSelectionState {
  void currentKey; // always cleared; any live key is stale for a demo preset
  if (!bundle) {
    return { bundle: null, selectionKey: null };
  }
  return {
    bundle: {
      ...bundle,
      data_status: "demo",
      is_demo: true,
      is_live: false,
      is_stale: false,
      reason: "scenario_preset",
    },
    selectionKey: null,
  };
}
