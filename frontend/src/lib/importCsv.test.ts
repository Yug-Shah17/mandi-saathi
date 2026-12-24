import { describe, expect, it } from "vitest";
import { parseImportCsv } from "@/lib/importCsv";
import { recordKey, resolveSelection } from "@/lib/selection";
import type { PriceBundle } from "@/lib/data";

const HEADER = "State,District,Market,Commodity,Variety,Grade,Arrival_Date,Modal_Price";
const FIXTURE = [
  HEADER,
  "Maharashtra,Nashik,Market One,Onion,Unhali,Local,27/10/2026,4000",
  "Maharashtra,Nashik,Market Two,Onion,Unhali,Local,27/10/2026,4100",
  "Maharashtra,Nashik,Market Three,Onion,Red,Local,28/10/2026,3900",
].join("\n");

describe("valid CSV parsing", () => {
  it("parses the production test-fixture shape (DD/MM/YYYY, extra columns)", () => {
    const result = parseImportCsv(FIXTURE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows).toHaveLength(3);
    expect(result.errors).toHaveLength(0);
    const first = result.rows[0].record;
    expect(first).toMatchObject({
      state: "Maharashtra",
      district: "Nashik",
      market: "Market One",
      commodity: "Onion",
      variety: "Unhali",
      grade: "Local",
      modal_price: 4000,
      arrival_date: "2026-10-27",
    });
    expect(result.rows[2].record.arrival_date).toBe("2026-10-28");
  });

  it("handles quoted fields with embedded commas and escaped quotes", () => {
    const csv = [
      HEADER,
      'Maharashtra,Nashik,"Market, One",Onion,Unhali,Local,27/10/2026,4000',
      'Maharashtra,Nashik,"Say ""Hi"" Mandi",Onion,Unhali,Local,27/10/2026,4100',
    ].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0].record.market).toBe("Market, One");
    expect(result.rows[1].record.market).toBe('Say "Hi" Mandi');
  });

  it("handles CRLF line endings, a BOM prefix and trailing blank lines", () => {
    const csv = "\ufeff" + [HEADER, ...FIXTURE.split("\n").slice(1)].join("\r\n") + "\r\n\r\n  \r\n";
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].record.market).toBe("Market One");
  });

  it("strips whitespace around fields and collapses messy spacing", () => {
    const csv = [HEADER, "  Maharashtra ,  Nashik ,  Market One ,  Onion , , ,27/10/2026 , 4000 "].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0].record.market).toBe("Market One");
    expect(result.rows[0].record.modal_price).toBe(4000);
  });

  it("accepts Indian-style prices with grouping commas (never coerced to 0)", () => {
    const csv = [HEADER, "Maharashtra,Nashik,Market One,Onion,,,27/10/2026,\"4,000\""].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0].record.modal_price).toBe(4000);
    expect(result.rows[0].record.modal_price).not.toBe(0);
  });

  it("matches headers case-insensitively with aliases (mandi, crop, price, date)", () => {
    const csv = [
      "State,District,Mandi,Crop,Price,Date",
      "Maharashtra,Nashik,Market One,Onion,4000,27/10/2026",
    ].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0].record).toMatchObject({
      market: "Market One",
      commodity: "Onion",
      modal_price: 4000,
      arrival_date: "2026-10-27",
    });
  });

  it("accepts ISO dates as well as DD/MM/YYYY", () => {
    const csv = [HEADER, "Maharashtra,Nashik,Market One,Onion,,,2026-10-27,4000"].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0].record.arrival_date).toBe("2026-10-27");
  });
});

describe("file-level rejections", () => {
  it("rejects empty input", () => {
    for (const bad of ["", "   ", "\ufeff", "\n\r\n"]) {
      const result = parseImportCsv(bad);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe("empty_file");
      expect(result.error.message).toBeTruthy();
    }
  });

  it("rejects a header-only file", () => {
    const result = parseImportCsv(HEADER + "\n");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_file");
  });

  it("rejects missing required headers, naming what is absent", () => {
    const result = parseImportCsv("State,District,Market\nMaharashtra,Nashik,Market One");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("missing_headers");
    expect(result.error.missing).toEqual(
      expect.arrayContaining(["commodity", "date", "price"]),
    );
    expect(result.error.message).toContain("commodity");
  });

  it("rejects malformed quotes without throwing", () => {
    const unclosed = [HEADER, 'Maharashtra,Nashik,"Market One,Onion,,,27/10/2026,4000'].join("\n");
    const r1 = parseImportCsv(unclosed);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error.code).toBe("malformed_csv");

    const stray = [HEADER, 'Maharashtra,Nashik,Mar"ket One,Onion,,,27/10/2026,4000'].join("\n");
    const r2 = parseImportCsv(stray);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error.code).toBe("malformed_csv");
  });

  it("rejects a file where every data row fails validation", () => {
    const csv = [
      HEADER,
      "Maharashtra,Nashik,,Onion,,,27/10/2026,4000",
      "Maharashtra,Nashik,Market Two,Onion,,,27/10/2026,abc",
    ].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("no_valid_rows");
    expect(result.errors.map((e) => e.reason)).toEqual(["missing market", "non-numeric price"]);
  });
});

describe("row-level validation with clear reasons and row numbers", () => {
  const rowsOf = (...data: string[]) => {
    const result = parseImportCsv([HEADER, ...data].join("\n"));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected success");
    return result;
  };

  it("rejects a missing price and a missing market with spreadsheet row numbers", () => {
    const { rows, errors } = rowsOf(
      "Maharashtra,Nashik,Market One,Onion,,,27/10/2026,4000",
      "Maharashtra,Nashik,Market Two,Onion,,,27/10/2026,", // row 3: no price
      "Maharashtra,Nashik,,Onion,,,27/10/2026,4200", // row 4: no market
    );
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([
      { row: 3, reason: "missing price" },
      { row: 4, reason: "missing market" },
    ]);
  });

  it("rejects non-numeric prices instead of coercing them to 0", () => {
    const { rows, errors } = rowsOf(
      "Maharashtra,Nashik,Market One,Onion,,,27/10/2026,abc",
      "Maharashtra,Nashik,Market Two,Onion,,,27/10/2026,₹N/A",
      "Maharashtra,Nashik,Market Three,Onion,,,27/10/2026,4000kg",
      "Maharashtra,Nashik,Market Four,Onion,,,27/10/2026,4000",
    );
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => e.reason)).toEqual([
      "non-numeric price",
      "non-numeric price",
      "non-numeric price",
    ]);
    expect(rows[0].record.modal_price).toBe(4000);
  });

  it("rejects negative prices", () => {
    const { rows, errors } = rowsOf(
      "Maharashtra,Nashik,Market One,Onion,,,27/10/2026,-400",
      "Maharashtra,Nashik,Market Two,Onion,,,27/10/2026,4100",
    );
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([{ row: 2, reason: "negative price" }]);
  });

  it("rejects missing/invalid arrival dates", () => {
    const { rows, errors } = rowsOf(
      "Maharashtra,Nashik,Market One,Onion,,,,4000",
      "Maharashtra,Nashik,Market Two,Onion,,,31/02/2026,4100",
      "Maharashtra,Nashik,Market Three,Onion,,,27/10/2026,4200",
    );
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => e.reason)).toEqual([
      "invalid arrival_date",
      "invalid arrival_date",
    ]);
  });

  it("rejects rows missing state, district or commodity", () => {
    const { errors } = rowsOf(
      ",Nashik,Market One,Onion,,,27/10/2026,4000",
      "Maharashtra,,Market Two,Onion,,,27/10/2026,4100",
      "Maharashtra,Nashik,Market Three,,,27/10/2026,4200",
      "Maharashtra,Nashik,Market Four,Onion,,,27/10/2026,4300",
    );
    expect(errors.map((e) => e.reason)).toEqual([
      "missing state",
      "missing district",
      "missing commodity",
    ]);
  });
});

describe("honest provenance", () => {
  it("never marks an imported bundle as live or official", () => {
    const result = parseImportCsv(FIXTURE, "prices-dec.csv");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const b: PriceBundle = result.bundle;
    expect(b.data_status).toBe("demo");
    expect(b.is_demo).toBe(true);
    expect(b.is_live).toBe(false);
    expect(b.is_stale).toBe(false);
    expect(b.data_status).not.toBe("live");
    expect(b.reason).toBe("csv_import:prices-dec.csv");
    expect(b.fetched_at).toBeNull();
  });

  it("labels the bundle csv_import even without a source name", () => {
    const result = parseImportCsv(FIXTURE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bundle.reason).toBe("csv_import");
  });

  it("marks every imported record as demo, never as an official observation", () => {
    const result = parseImportCsv(FIXTURE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bundle.records).toHaveLength(3);
    expect(result.bundle.records.every((r) => r.is_demo === true)).toBe(true);
    expect(result.bundle.records.every((r) => Number.isFinite(r.modal_price) && r.modal_price >= 0)).toBe(true);
  });
});

describe("selection key compatibility", () => {
  it("gives same-name markets in different districts distinct, resolvable keys", () => {
    const csv = [
      HEADER,
      "Maharashtra,Nashik,APMC Market,Onion,,,27/10/2026,4000",
      "Maharashtra,Pune,APMC Market,Onion,,,27/10/2026,4100",
      "Madhya Pradesh,Indore,APMC Market,Onion,,,27/10/2026,3900",
    ].join("\n");
    const result = parseImportCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const [nashik, pune, indore] = result.rows;
    expect(new Set(result.rows.map((r) => r.key)).size).toBe(3);

    const rn = resolveSelection(nashik.key, result.bundle);
    expect(rn.found).toBe(true);
    if (rn.found) {
      expect(rn.record.district).toBe("Nashik");
      expect(rn.record.modal_price).toBe(4000);
    }
    const rp = resolveSelection(pune.key, result.bundle);
    expect(rp.found).toBe(true);
    if (rp.found) {
      expect(rp.record.district).toBe("Pune");
      expect(rp.record.modal_price).toBe(4100);
    }
    const ri = resolveSelection(indore.key, result.bundle);
    expect(ri.found).toBe(true);
    if (ri.found) expect(ri.record.state).toBe("Madhya Pradesh");
  });

  it("fails closed when the imported bundle no longer contains the key", () => {
    const result = parseImportCsv(FIXTURE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const key = result.rows[0].key;
    const otherBundle: PriceBundle = { ...result.bundle, records: [], data_status: "unavailable" };
    const resolved = resolveSelection(key, otherBundle);
    expect(resolved.found).toBe(false);
    if (!resolved.found) expect(resolved.reason).toBe("empty_bundle");
  });

  it("stores exactly recordKey(record) for every imported row", () => {
    const result = parseImportCsv(FIXTURE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const row of result.rows) {
      expect(row.key).toBe(recordKey(row.record));
      // and the key round-trips through the selection module
      const resolved = resolveSelection(row.key, result.bundle);
      expect(resolved.found).toBe(true);
      if (resolved.found) expect(resolved.record).toEqual(row.record);
    }
  });
});
