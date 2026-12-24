// Contract tests for src/lib/selection.ts: canonical selection keys,
// fail-closed invalidation, provenance and scenario presets.
//
// The builders below only shape fixtures. All behaviour under test goes
// through the real module exports (selectionKey / recordKey / provenanceOf /
// resolveSelection / applyScenarioPreset).

import { describe, expect, it } from "vitest";
import {
  applyScenarioPreset,
  provenanceOf,
  recordKey,
  resolveSelection,
  selectionKey,
} from "@/lib/selection";
import type { PriceBundle, PriceRecord } from "@/lib/data";

/* ---------- fixture builders ---------- */

const record = (overrides: Partial<PriceRecord> = {}): PriceRecord => ({
  commodity: "Onion",
  state: "Maharashtra",
  district: "Nashik",
  market: "APMC Market",
  modal_price: 2100,
  arrival_date: "2026-12-01",
  ...overrides,
});

const bundle = (overrides: Partial<PriceBundle> = {}): PriceBundle => ({
  records: [record()],
  data_status: "live",
  is_demo: false,
  is_live: true,
  is_stale: false,
  state: "Maharashtra",
  district: "Nashik",
  fetched_at: "2026-12-01T09:00:00.000Z",
  ...overrides,
});

const baseParts = {
  state: "Maharashtra",
  district: "Nashik",
  market: "APMC Market",
  commodity: "Onion",
  arrival_date: "2026-12-01",
};

/* ---------- structural views over the module's return values ---------- */

interface Provenance {
  status: string;
  source?: string;
  as_of: string | null;
  fetched_at: string | null;
}

interface FoundResult {
  found: true;
  record: PriceRecord;
  key: string;
  provenance: Provenance;
}

interface FailResult {
  found: false;
  reason: string;
  key?: string | null;
  provenance?: Provenance;
}

type ResolveResult = FoundResult | FailResult;

const resolve = (key: unknown, target: unknown): ResolveResult =>
  resolveSelection(key as string, target as PriceBundle) as unknown as ResolveResult;

const provenance = (target: unknown): Provenance =>
  provenanceOf(target as PriceBundle) as unknown as Provenance;

/** Reads the human-readable source label without assuming its exact property name. */
const sourceLabel = (p: Provenance): string => {
  const raw = p as unknown as Record<string, unknown>;
  const value = raw.source ?? raw.label ?? raw.detail ?? raw.source_label ?? raw.sourceLabel;
  return typeof value === "string" ? value : "";
};

const expectFound = (result: ResolveResult): FoundResult => {
  if (!result.found) throw new Error(`expected found:true, got reason "${result.reason}"`);
  return result;
};

const expectFailed = (result: ResolveResult): FailResult => {
  if (result.found) throw new Error("expected found:false");
  return result;
};

const provenanceOfFailure = (failed: FailResult): Provenance => {
  if (!failed.provenance) throw new Error(`expected provenance on "${failed.reason}" result`);
  return failed.provenance;
};

describe("same-name markets", () => {
  const nashikRec = record({ district: "Nashik", market: "APMC Market", modal_price: 2100 });
  const puneRec = record({ district: "Pune", market: "APMC Market", modal_price: 1850 });

  it("gives different districts different keys for the same market name", () => {
    expect(nashikRec.market).toBe(puneRec.market); // identical name on purpose
    expect(recordKey(nashikRec)).not.toBe(recordKey(puneRec));
  });

  it("resolves each key to its own exact record", () => {
    const both = bundle({ records: [nashikRec, puneRec] });

    const nashikResult = expectFound(resolve(recordKey(nashikRec), both));
    expect(nashikResult.record).toEqual(nashikRec);
    expect(nashikResult.record.district).toBe("Nashik");
    expect(nashikResult.record.modal_price).toBe(2100);
    expect(nashikResult.provenance).toEqual(provenance(both));

    const puneResult = expectFound(resolve(recordKey(puneRec), both));
    expect(puneResult.record).toEqual(puneRec);
    expect(puneResult.record.district).toBe("Pune");
    expect(puneResult.record.modal_price).toBe(1850);
    expect(puneResult.provenance).toEqual(provenance(both));

    expect(nashikResult.record.district).not.toBe(puneResult.record.district);
    expect(nashikResult.record.modal_price).not.toBe(puneResult.record.modal_price);
    expect(nashikResult.key).not.toBe(puneResult.key);
  });

  it("changes the key when state, arrival date or commodity differ", () => {
    const base = recordKey(record());
    expect(recordKey(record({ state: "Madhya Pradesh" }))).not.toBe(base);
    expect(recordKey(record({ arrival_date: "2026-12-02" }))).not.toBe(base);
    expect(recordKey(record({ commodity: "Pomegranate" }))).not.toBe(base);
    // control: an identical record keeps the same key
    expect(recordKey(record())).toBe(base);
  });

  it("returns the first record when duplicate keys exist", () => {
    const first = record({ modal_price: 2100 });
    const second = record({ modal_price: 9999 });
    const dupes = bundle({ records: [first, second] });

    const found = expectFound(resolve(recordKey(first), dupes));
    expect(found.record).toEqual(first);
    expect(found.record.modal_price).toBe(2100);
  });
});

describe("selection invalidation (fail closed)", () => {
  it("rejects a key from another commodity", () => {
    const onionKey = recordKey(record({ commodity: "Onion" }));
    const pomegranateBundle = bundle({
      records: [record({ commodity: "Pomegranate", modal_price: 3000 })],
    });

    const result = resolve(onionKey, pomegranateBundle);
    const failed = expectFailed(result);
    expect(failed.reason).toBe("not_found");
    expect(failed.key).toBe(onionKey);
    expect("record" in result).toBe(false);
    expect(failed.provenance).toEqual(provenance(pomegranateBundle));
    expect(() => resolveSelection(onionKey, pomegranateBundle)).not.toThrow();
  });

  it("rejects a key from another state", () => {
    const maharashtraKey = recordKey(record({ state: "Maharashtra" }));
    const mpBundle = bundle({
      records: [record({ state: "Madhya Pradesh", district: "Indore" })],
      state: "Madhya Pradesh",
      district: "Indore",
    });

    const result = resolve(maharashtraKey, mpBundle);
    const failed = expectFailed(result);
    expect(failed.reason).toBe("not_found");
    expect("record" in result).toBe(false);
    expect(failed.provenance).toEqual(provenance(mpBundle));
  });

  it("reports no_key for null, undefined or blank keys", () => {
    const target = bundle();
    for (const key of [null, undefined, "", "   ", "\t\n"]) {
      const result = resolve(key, target);
      const failed = expectFailed(result);
      expect(failed.reason).toBe("no_key");
      expect("record" in result).toBe(false);
    }
    expect(() => resolveSelection(undefined as unknown as string, target)).not.toThrow();
  });

  it("reports empty_bundle with unavailable provenance for null or empty bundles", () => {
    const key = recordKey(record());

    const nullResult = resolve(key, null);
    const nullFailed = expectFailed(nullResult);
    expect(nullFailed.reason).toBe("empty_bundle");
    expect("record" in nullResult).toBe(false);
    const nullProvenance = provenanceOfFailure(nullFailed);
    expect(nullProvenance.status).toBe("unavailable");
    expect(nullProvenance.as_of).toBeNull();
    expect(nullProvenance.fetched_at).toBeNull();

    const emptyResult = resolve(key, bundle({ records: [] }));
    const emptyFailed = expectFailed(emptyResult);
    expect(emptyFailed.reason).toBe("empty_bundle");
    expect("record" in emptyResult).toBe(false);
    expect(provenanceOfFailure(emptyFailed).status).toBe("unavailable");

    expect(() => resolveSelection(key, null as unknown as PriceBundle)).not.toThrow();
    expect(() => resolveSelection(key, bundle({ records: [] }))).not.toThrow();
  });

  it("never falls back to market-name matching", () => {
    const nashikMarket = record({ district: "Nashik", market: "APMC Market", modal_price: 2100 });
    const puneMarket = record({ district: "Pune", market: "APMC Market", modal_price: 1850 });
    const onlyPune = bundle({ records: [puneMarket], district: "Pune" });

    const result = resolve(recordKey(nashikMarket), onlyPune);
    const failed = expectFailed(result);
    expect(failed.reason).toBe("not_found");
    expect("record" in result).toBe(false);
    expect(failed.provenance).toEqual(provenance(onlyPune));
  });
});

describe("normalization", () => {
  it("trims, collapses internal whitespace and lowercases text parts", () => {
    expect(selectionKey({ ...baseParts, state: " maharashtra " })).toBe(
      selectionKey({ ...baseParts, state: "Maharashtra" }),
    );
    expect(selectionKey({ ...baseParts, market: "  APMC   Lasalgaon " })).toBe(
      selectionKey({ ...baseParts, market: "apmc lasalgaon" }),
    );
    expect(selectionKey({ ...baseParts, commodity: "ONION" })).toBe(
      selectionKey({ ...baseParts, commodity: "onion" }),
    );
    expect(selectionKey({ ...baseParts, district: "  NaSHiK  " })).toBe(
      selectionKey(baseParts),
    );
  });

  it("applies NFKC normalization before comparing", () => {
    const fullWidthState = "\uFF2D\uFF41\uFF48\uFF41\uFF52\uFF41\uFF53\uFF48\uFF54\uFF52\uFF41"; // Ｍａｈａｒａｓｈｔｒａ
    const fullWidthCommodity = "\uFF2F\uFF4E\uFF49\uFF2F\uFF4E"; // ＯＮＩＯＮ
    expect(
      selectionKey({ ...baseParts, state: fullWidthState, commodity: fullWidthCommodity }),
    ).toBe(selectionKey({ ...baseParts, state: "Maharashtra", commodity: "onion" }));
    // a no-break space collapses to an ordinary space under NFKC
    expect(selectionKey({ ...baseParts, market: "APMC\u00A0Lasalgaon" })).toBe(
      selectionKey({ ...baseParts, market: "apmc lasalgaon" }),
    );
  });

  it("treats null and blank arrival_date as the same", () => {
    expect(selectionKey({ ...baseParts, arrival_date: null })).toBe(
      selectionKey({ ...baseParts, arrival_date: "" }),
    );
    expect(selectionKey({ ...baseParts, arrival_date: "   " })).toBe(
      selectionKey({ ...baseParts, arrival_date: null }),
    );
  });

  it("builds msk1: keys with normalized parts in field order", () => {
    const key = selectionKey({
      ...baseParts,
      state: "  Maharashtra ",
      arrival_date: " 2026-12-01 ",
    });
    expect(key.startsWith("msk1:")).toBe(true);
    expect(JSON.parse(key.slice("msk1:".length))).toEqual([
      "maharashtra",
      "nashik",
      "apmc market",
      "onion",
      "2026-12-01",
    ]);
    expect(recordKey(record())).toBe(selectionKey(baseParts));
  });

  it("resolves a cleanly typed key against a messy-cased record", () => {
    const messy = record({
      state: "  MAHARASHTRA ",
      district: " nAsHiK ",
      market: "  APMC    Market ",
      commodity: " OnIoN ",
      arrival_date: " 2026-12-01 ",
      modal_price: 2450,
    });
    const target = bundle({ records: [messy] });
    const key = selectionKey(baseParts);

    const found = expectFound(resolve(key, target));
    expect(found.record).toEqual(messy);
    expect(found.record.modal_price).toBe(2450);
    expect(found.key).toBe(key);
    expect(found.provenance).toEqual(provenance(target));
  });
});

describe("provenance contract", () => {
  const provenanceCases: Array<{
    status: PriceBundle["data_status"];
    flags: Pick<PriceBundle, "is_demo" | "is_live" | "is_stale">;
    sourceFragment: string;
  }> = [
    {
      status: "live",
      flags: { is_demo: false, is_live: true, is_stale: false },
      sourceFragment: "data.gov.in",
    },
    {
      status: "cached",
      flags: { is_demo: false, is_live: false, is_stale: false },
      sourceFragment: "device",
    },
    {
      status: "stale",
      flags: { is_demo: false, is_live: false, is_stale: true },
      sourceFragment: "Outdated",
    },
    {
      status: "demo",
      flags: { is_demo: true, is_live: false, is_stale: false },
      sourceFragment: "not official",
    },
  ];

  it.each(provenanceCases)(
    "$status bundle reports status, source, as_of and fetched_at",
    ({ status, flags, sourceFragment }) => {
      const records = [
        record({ arrival_date: "2026-11-28", modal_price: 1900 }),
        record({ arrival_date: "2026-12-02", modal_price: 2100 }),
        record({ arrival_date: null, modal_price: 2050 }),
      ];
      const target = bundle({
        records,
        data_status: status,
        ...flags,
        fetched_at: "2026-12-02T07:30:00.000Z",
      });

      const p = provenance(target);
      expect(p.status).toBe(status);
      expect(sourceLabel(p)).toContain(sourceFragment);
      expect(p.as_of).toBe("2026-12-02");
      expect(p.fetched_at).toBe("2026-12-02T07:30:00.000Z");

      const found = expectFound(resolve(recordKey(records[1]), target));
      expect(found.provenance.status).toBe(status);
      expect(found.provenance).toEqual(p);
      expect(sourceLabel(found.provenance)).toContain(sourceFragment);
      expect(found.provenance.as_of).toBe("2026-12-02");
      expect(found.provenance.fetched_at).toBe(target.fetched_at);
    },
  );

  it("reports unavailable for an empty-records bundle", () => {
    const p = provenance(bundle({ records: [], data_status: "live" }));
    expect(p.status).toBe("unavailable");
    expect(p.as_of).toBeNull();
    expect(p.fetched_at).toBeNull();
  });

  it("reports unavailable when data_status is unavailable", () => {
    const p = provenance(
      bundle({ data_status: "unavailable", is_demo: false, is_live: false, is_stale: false }),
    );
    expect(p.status).toBe("unavailable");
    expect(p.as_of).toBeNull();
    expect(p.fetched_at).toBeNull();
  });

  it("keeps as_of null when every arrival_date is null", () => {
    const target = bundle({
      records: [record({ arrival_date: null }), record({ district: "Pune", arrival_date: null })],
      data_status: "demo",
      is_demo: true,
      is_live: false,
      is_stale: false,
      fetched_at: null,
    });
    const p = provenance(target);
    expect(p.status).toBe("demo");
    expect(p.as_of).toBeNull();
    expect(p.fetched_at).toBeNull();
  });
});

describe("scenario presets", () => {
  it("turns a live bundle into a demo preset without mutating the input", () => {
    const live = bundle({
      records: [record({ modal_price: 2100 }), record({ district: "Pune", modal_price: 1850 })],
    });
    const snapshot = JSON.parse(JSON.stringify(live)) as PriceBundle;
    const currentKey = recordKey(live.records[0]);

    const out = applyScenarioPreset(live, currentKey);
    expect(out.selectionKey).toBeNull();

    const preset = out.bundle;
    if (!preset) throw new Error("expected a preset bundle for a non-null input");
    expect(preset).not.toBe(live);
    expect(preset.data_status).toBe("demo");
    expect(preset.is_demo).toBe(true);
    expect(preset.is_live).toBe(false);
    expect(preset.is_stale).toBe(false);
    expect(preset.reason).toBe("scenario_preset");
    expect(preset.records).toEqual(live.records);

    expect(live).toEqual(snapshot); // input untouched
    expect(live.data_status).toBe("live");
  });

  it("applies the same preset to a cached bundle", () => {
    const cached = bundle({
      records: [record({ arrival_date: "2026-11-20", modal_price: 1750 })],
      data_status: "cached",
      is_demo: false,
      is_live: false,
      is_stale: false,
      fetched_at: "2026-11-20T18:00:00.000Z",
    });
    const snapshot = JSON.parse(JSON.stringify(cached)) as PriceBundle;

    const out = applyScenarioPreset(cached, recordKey(cached.records[0]));
    expect(out.selectionKey).toBeNull();

    const preset = out.bundle;
    if (!preset) throw new Error("expected a preset bundle for a non-null input");
    expect(preset).not.toBe(cached);
    expect(preset.data_status).toBe("demo");
    expect(preset.is_demo).toBe(true);
    expect(preset.is_live).toBe(false);
    expect(preset.is_stale).toBe(false);
    expect(preset.reason).toBe("scenario_preset");
    expect(preset.records).toEqual(cached.records);

    expect(cached).toEqual(snapshot);
    expect(cached.data_status).toBe("cached");
  });

  it("returns a null pair for a null bundle", () => {
    const key = recordKey(record());
    const out = applyScenarioPreset(null as unknown as PriceBundle, key);
    expect(out.bundle).toBeNull();
    expect(out.selectionKey).toBeNull();
    expect(() => applyScenarioPreset(null as unknown as PriceBundle, key)).not.toThrow();
  });
});

describe("missing/empty dataset", () => {
  it("never throws on null or undefined inputs", () => {
    expect(() =>
      resolveSelection(undefined as unknown as string, undefined as unknown as PriceBundle),
    ).not.toThrow();
    expect(() => resolveSelection(null as unknown as string, bundle())).not.toThrow();
    expect(() =>
      resolveSelection(recordKey(record()), undefined as unknown as PriceBundle),
    ).not.toThrow();
    expect(() =>
      resolveSelection("  ", null as unknown as PriceBundle),
    ).not.toThrow();
    expect(() => provenanceOf(null as unknown as PriceBundle)).not.toThrow();
    expect(() => provenanceOf(undefined as unknown as PriceBundle)).not.toThrow();
    expect(() =>
      applyScenarioPreset(null as unknown as PriceBundle, recordKey(record())),
    ).not.toThrow();
    expect(() =>
      applyScenarioPreset(undefined as unknown as PriceBundle, undefined as unknown as string),
    ).not.toThrow();

    // and they report empty states rather than leaking anything
    expect(provenance(null).status).toBe("unavailable");
    expect(provenance(undefined).status).toBe("unavailable");
    expect(expectFailed(resolve(undefined, undefined)).reason).toBe("no_key");
    expect(expectFailed(resolve(recordKey(record()), null)).reason).toBe("empty_bundle");
    expect(
      expectFailed(resolve(recordKey(record()), bundle({ records: [] }))).reason,
    ).toBe("empty_bundle");
  });

  it("exposes only key, reason and provenance on failure results", () => {
    const failures: ResolveResult[] = [
      resolve("", bundle()),
      resolve(undefined, bundle()),
      resolve(recordKey(record()), null),
      resolve(recordKey(record()), bundle({ records: [] })),
      resolve(
        recordKey(record({ commodity: "Onion" })),
        bundle({ records: [record({ commodity: "Pomegranate" })] }),
      ),
    ];

    for (const result of failures) {
      const failed = expectFailed(result);
      expect("record" in result).toBe(false);
      for (const property of Object.keys(result)) {
        expect(["found", "key", "reason", "provenance"]).toContain(property);
      }
      expect(failed.reason.length).toBeGreaterThan(0);
    }
  });
});
