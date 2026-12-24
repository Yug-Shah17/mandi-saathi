// CSV import for Mandi Saathi — ported from dist/import.js into a pure module.
//
// Guarantees:
//  - Parsing is strict: quoted fields, CRLF/LF, BOM and stray whitespace are
//    handled; malformed quotes and bad prices are rejected with explicit
//    reasons — a bad price is never silently coerced to 0.
//  - Imported rows carry `recordKey` keys from ./selection, so same-name
//    markets in different districts/commodities/dates stay distinct and
//    resolve exactly through `resolveSelection`.
//  - Imported bundles are NEVER marked `live` or official: they are
//    `data_status: "demo"` with `reason: "csv_import[:name]"`, so the UI can
//    label them as an imported file that is not auto-updated.
//
// Pure: no storage, network, DOM, or clock access.

import type { PriceBundle, PriceRecord } from "./data";
import { recordKey } from "./selection";

export type CsvFileErrorCode =
  | "empty_file"
  | "missing_headers"
  | "malformed_csv"
  | "no_valid_rows";

export type CsvRowReason =
  | "missing state"
  | "missing district"
  | "missing market"
  | "missing commodity"
  | "missing price"
  | "non-numeric price"
  | "negative price"
  | "invalid arrival_date";

/** Spreadsheet-style row number: header is row 1, first data row is 2. */
export interface CsvRowError {
  row: number;
  reason: CsvRowReason;
}

export interface CsvFileError {
  code: CsvFileErrorCode;
  message: string;
  /** Canonical header names absent from the file (missing_headers only). */
  missing?: string[];
}

export interface ImportedRow {
  record: PriceRecord;
  /** selectionKey-compatible canonical key (see ./selection). */
  key: string;
}

export interface CsvImportSuccess {
  ok: true;
  rows: ImportedRow[];
  errors: CsvRowError[];
  bundle: PriceBundle;
}

export interface CsvImportFailure {
  ok: false;
  error: CsvFileError;
  /** Row-level rejections collected before the file-level failure (may be empty). */
  errors: CsvRowError[];
}

export type CsvImportResult = CsvImportSuccess | CsvImportFailure;

// --- header handling -------------------------------------------------------

/** dist/import.js normalization: strip BOM, lowercase, drop non-alphanumerics. */
function normHeader(s: string): string {
  return s.replace(/^\ufeff/, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

const HEADER_ALIASES: Record<string, string[]> = {
  state: ["state"],
  district: ["district"],
  market: ["market", "mandi"],
  commodity: ["commodity", "crop"],
  date: ["arrivaldate", "date"],
  price: ["modalprice", "price"],
  variety: ["variety"],
  grade: ["grade"],
};

const REQUIRED_HEADERS = ["state", "district", "market", "commodity", "date", "price"];

// --- tokenizer -------------------------------------------------------------

class CsvSyntaxError extends Error {}

/** RFC-4180-ish tokenizer: quotes, escaped "" , CRLF/LF/CR, blank-line skip. */
function tokenize(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\ufeff/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      if (field.trim()) throw new CsvSyntaxError("Malformed quote");
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (quoted) throw new CsvSyntaxError("Unclosed quote");
  row.push(field);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

// --- field parsers ---------------------------------------------------------

/** DD/MM/YYYY or YYYY-MM-DD → ISO YYYY-MM-DD; rejects impossible dates. */
function parseDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, mo: number, d: number;
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) {
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
  } else {
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) return null;
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type PriceParse =
  | { ok: true; value: number }
  | { ok: false; reason: "missing price" | "non-numeric price" | "negative price" };

/** Accepts Indian-style grouping ("4,000") and an optional ₹; never yields 0 from junk. */
function parsePrice(raw: string): PriceParse {
  const s = raw.trim();
  if (!s) return { ok: false, reason: "missing price" };
  const cleaned = s.replace(/,/g, "").replace(/^\u20b9/, "").trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return { ok: false, reason: "non-numeric price" };
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { ok: false, reason: "non-numeric price" };
  if (value < 0) return { ok: false, reason: "negative price" };
  return { ok: true, value };
}

// --- entry point -----------------------------------------------------------

/**
 * Parse CSV text into validated market rows plus an honestly labelled bundle.
 * Never throws; malformed input fails closed with an explicit error.
 */
export function parseImportCsv(text: string, sourceName?: string): CsvImportResult {
  if (typeof text !== "string" || text.replace(/\ufeff/g, "").trim() === "") {
    return failure({ code: "empty_file", message: "The CSV is empty." });
  }

  let grid: string[][];
  try {
    grid = tokenize(text);
  } catch (e) {
    const msg = e instanceof CsvSyntaxError ? e.message : "Malformed CSV";
    return failure({ code: "malformed_csv", message: `Could not read this CSV: ${msg}.` });
  }

  if (grid.length === 0) {
    return failure({ code: "empty_file", message: "The CSV is empty." });
  }

  const header = grid[0].map(normHeader);
  const indexOf = (field: string): number => {
    for (const alias of HEADER_ALIASES[field]) {
      const i = header.indexOf(alias);
      if (i >= 0) return i;
    }
    return -1;
  };
  const indexes = Object.fromEntries(
    Object.keys(HEADER_ALIASES).map((f) => [f, indexOf(f)]),
  ) as Record<string, number>;

  const missing = REQUIRED_HEADERS.filter((f) => indexes[f] < 0);
  if (missing.length) {
    return failure({
      code: "missing_headers",
      message:
        "Missing required columns: " +
        missing.join(", ") +
        ". Required: State, District, Market, Commodity, Arrival_Date, Modal_Price.",
      missing,
    });
  }

  const dataRows = grid.slice(1);
  if (dataRows.length === 0) {
    return failure({ code: "empty_file", message: "The CSV has no data rows." });
  }

  const errors: CsvRowError[] = [];
  const rows: ImportedRow[] = [];

  dataRows.forEach((row, i) => {
    const spreadsheetRow = i + 2; // header is row 1
    const val = (f: string): string =>
      indexes[f] < 0 ? "" : (row[indexes[f]] ?? "").trim();

    const reject = (reason: CsvRowReason) => errors.push({ row: spreadsheetRow, reason });

    const state = val("state");
    if (!state) return reject("missing state");
    const district = val("district");
    if (!district) return reject("missing district");
    const market = val("market");
    if (!market) return reject("missing market");
    const commodity = val("commodity");
    if (!commodity) return reject("missing commodity");

    const price = parsePrice(val("price"));
    if (!price.ok) return reject(price.reason);

    const arrivalDate = parseDate(val("date"));
    if (!arrivalDate) return reject("invalid arrival_date");

    const variety = val("variety");
    const grade = val("grade");
    const record: PriceRecord = {
      commodity,
      state,
      district,
      market,
      modal_price: price.value,
      arrival_date: arrivalDate,
      is_demo: true, // imported file rows are never official observations
      ...(variety ? { variety } : {}),
      ...(grade ? { grade } : {}),
    };
    rows.push({ record, key: recordKey(record) });
  });

  if (rows.length === 0) {
    return {
      ok: false,
      error: {
        code: "no_valid_rows",
        message: `No valid rows: all ${dataRows.length} data row(s) failed validation.`,
      },
      errors,
    };
  }

  return {
    ok: true,
    rows,
    errors,
    bundle: importedBundle(rows, sourceName),
  };
}

/**
 * Build the price bundle for imported rows: honest provenance only —
 * `demo` + `reason: "csv_import[:sourceName]"`, never live/official.
 * `state`/`district` reflect the first imported row (bundle context fields);
 * each record keeps its own state/district for exact key resolution.
 */
export function importedBundle(rows: ImportedRow[], sourceName?: string): PriceBundle {
  const records = rows.map((r) => r.record);
  const first = records[0];
  return {
    records,
    data_status: "demo",
    is_demo: true,
    is_live: false,
    is_stale: false,
    state: first.state,
    district: first.district,
    fetched_at: null,
    reason: sourceName ? `csv_import:${sourceName}` : "csv_import",
  };
}

function failure(error: CsvFileError): CsvImportFailure {
  return { ok: false, error, errors: [] };
}
