// Mandi Saathi decision helpers — pure, no DOM, no React.
// Implements the three locked-in decision tools:
//   #1  maxExtraTransport        — Max Extra Transport
//   #7  formatWhatsAppDecision   — One-Tap WhatsApp/SMS Decision Card
//   #10 evaluateHoldVsSell       — Hold vs. Sell Quick Check
//
// Honesty rules baked in:
//  - every returned figure is rounded to 2 decimals (no float noise leaks);
//  - decision cards always end with the provenance line for the data status
//    they were built from, and default to the "demo" wording — demo/example
//    figures can never read as official government prices;
//  - invalid inputs fail closed with { status: "invalid" }, never coerced.

import { money, type Lang } from "./calc";
import { PROVENANCE_GUIDE } from "./content";
import type { DataStatus } from "./data";

// --- shared helpers ---------------------------------------------------------

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const validQty = (v: unknown): v is number => isFiniteNumber(v) && v > 0;
const validNonNegative = (v: unknown): v is number => isFiniteNumber(v) && v >= 0;

/** Round to 2 decimals; normalizes -0 to 0 so status tests are stable. */
function round2(n: number): number {
  const r = Number(n.toFixed(2));
  return r === 0 ? 0 : r;
}

type Strings3 = Record<Lang, string>;
/** Locale pick with English fallback for any unexpected lang value. */
const pick = (lang: Lang, s: Strings3): string => (lang === "hi" || lang === "mr" ? s[lang] : s.en);

/** Trim a quantity for display: 5 → "5", 2.5 → "2.5", invalid → "—". */
const qtyText = (qty: number): string => {
  if (!isFiniteNumber(qty)) return "—";
  return Number.isInteger(qty) ? String(qty) : String(round2(qty));
};

// --- #1 Max Extra Transport -------------------------------------------------

export type MaxExtraTransportResult =
  | { status: "invalid" }
  | { status: "equal_price" }
  | {
      status: "ok";
      higherMarket: "A" | "B";
      lowerMarket: "A" | "B";
      /** Rupees per quintal separating the two prices (≥ 0, 2 dp). */
      priceDiffPerQtl: number;
      /** How much MORE transport you may spend on the higher-priced market and still break even (2 dp). */
      maxExtraCost: number;
    };

/**
 * The highest extra freight you can pay to reach the market that quotes the
 * higher price and still end up even with the cheaper-price market:
 *   maxExtraCost = |priceA − priceB| × qty   (rounded to 2 dp)
 */
export function maxExtraTransport(
  qty: number,
  priceA: number,
  priceB: number,
): MaxExtraTransportResult {
  if (!validQty(qty) || !validNonNegative(priceA) || !validNonNegative(priceB)) {
    return { status: "invalid" };
  }
  if (priceA === priceB) return { status: "equal_price" };
  const higherMarket: "A" | "B" = priceA > priceB ? "A" : "B";
  const diff = Math.abs(priceA - priceB);
  return {
    status: "ok",
    higherMarket,
    lowerMarket: higherMarket === "A" ? "B" : "A",
    priceDiffPerQtl: round2(diff),
    maxExtraCost: round2(diff * qty),
  };
}

// --- #7 One-Tap WhatsApp/SMS Decision Card ----------------------------------

export interface WhatsAppDecisionInput {
  qty: number;
  marketA: string;
  priceA: number;
  marketB: string;
  priceB: number;
  crop?: string;
  /** Data status the figures came from; defaults to "demo" (fail-safe honesty). */
  provenance?: DataStatus;
}

/**
 * Compact plain-text decision card for WhatsApp/SMS in en/hi/mr.
 * Always ends with the provenance line for `input.provenance` (default demo),
 * so example figures are never presented as official government prices.
 */
export function formatWhatsAppDecision(input: WhatsAppDecisionInput, lang: Lang): string {
  const data: WhatsAppDecisionInput = input ?? ({} as WhatsAppDecisionInput);
  const status: DataStatus = data.provenance ?? "demo";
  const gap = maxExtraTransport(data.qty, data.priceA, data.priceB);

  const priceText = (p: number) => (isFiniteNumber(p) ? money(p) : "—");
  const subject = data.crop
    ? `${data.crop} · ${qtyText(data.qty)} ${pick(lang, { en: "quintals", hi: "क्विंटल", mr: "क्विंटल" })}`
    : `${qtyText(data.qty)} ${pick(lang, { en: "quintals", hi: "क्विंटल", mr: "क्विंटल" })}`;

  const lines: string[] = [
    pick(lang, {
      en: "Mandi Saathi — decision card",
      hi: "मंडी साथी — निर्णय कार्ड",
      mr: "मंडी साथी — निर्णय कार्ड",
    }),
    subject,
    `${data.marketA ?? "—"}: ${priceText(data.priceA)} ${pick(lang, {
      en: "per quintal",
      hi: "प्रति क्विंटल",
      mr: "प्रति क्विंटल",
    })}`,
    `${data.marketB ?? "—"}: ${priceText(data.priceB)} ${pick(lang, {
      en: "per quintal",
      hi: "प्रति क्विंटल",
      mr: "प्रति क्विंटल",
    })}`,
  ];

  const perQtl = pick(lang, { en: "per quintal", hi: "प्रति क्विंटल", mr: "प्रति क्विंटल" });
  if (gap.status === "ok") {
    const higherName = gap.higherMarket === "A" ? data.marketA : data.marketB;
    lines.push(
      pick(lang, {
        en: `Price gap ${money(gap.priceDiffPerQtl)} ${perQtl} — you may pay up to ${money(gap.maxExtraCost)} extra transport to ${higherName} and still break even.`,
        hi: `भाव में ${money(gap.priceDiffPerQtl)} ${perQtl} का अंतर — ${higherName} तक ${money(gap.maxExtraCost)} तक अतिरिक्त ढुलाई देने पर भी बराबरी रहेगी।`,
        mr: `भावात ${money(gap.priceDiffPerQtl)} ${perQtl} चा फरक — ${higherName} पर्यंत ${money(gap.maxExtraCost)} पर्यंत अतिरिक्त वाहतूक दिले तरी समान राहते.`,
      }),
    );
  } else if (gap.status === "equal_price") {
    lines.push(
      pick(lang, {
        en: "Both mandis quote the same price.",
        hi: "दोनों मंडियों का भाव एक जैसा है।",
        mr: "दोन्ही मंड्यांचा भाव सारखाच आहे.",
      }),
    );
  }
  // status "invalid" → no gap line; the card still reports prices honestly.

  // Provenance line — always last, always honest.
  const entry =
    PROVENANCE_GUIDE.find((e) => e.status === status) ??
    PROVENANCE_GUIDE.find((e) => e.status === "demo")!;
  lines.push(
    pick(lang, { en: "Source: ", hi: "स्रोत: ", mr: "स्रोत: " }) + entry.explanation[lang === "hi" || lang === "mr" ? lang : "en"],
  );

  return lines.join("\n");
}

/** Safe wa.me share URL — the text is fully percent-encoded. */
export function whatsAppShareUrl(text: string): string {
  const safe = typeof text === "string" ? text : String(text ?? "");
  return "https://wa.me/?text=" + encodeURIComponent(safe);
}

// --- #10 Hold vs. Sell Quick Check ------------------------------------------

export interface HoldVsSellInput {
  qty: number;
  priceNow: number;
  expectedPriceLater: number;
  storageCostPerWeek: number;
  weeks: number;
}

export type HoldVsSellResult =
  | { status: "invalid" }
  | {
      status: "hold" | "sell" | "even";
      /** (later − now) × qty − storage × weeks, rounded to 2 dp. Positive → holding wins. */
      netGain: number;
      /** Storage cost spread over the load: how much the price must rise per quintal to break even (2 dp). */
      breakEvenGainPerQtl: number;
    };

/**
 * Quick hold-vs-sell check:
 *   netGain = (expectedPriceLater − priceNow) × qty − storageCostPerWeek × weeks
 * `status` is derived from the ROUNDED netGain so the label and the shown
 * number can never disagree.
 */
export function evaluateHoldVsSell(input: HoldVsSellInput | null | undefined): HoldVsSellResult {
  const qty = input?.qty;
  const priceNow = input?.priceNow;
  const expectedPriceLater = input?.expectedPriceLater;
  const storageCostPerWeek = input?.storageCostPerWeek;
  const weeks = input?.weeks;

  if (
    !validQty(qty) ||
    !validQty(weeks) ||
    !validNonNegative(priceNow) ||
    !validNonNegative(expectedPriceLater) ||
    !validNonNegative(storageCostPerWeek)
  ) {
    return { status: "invalid" };
  }

  const netGain = round2(
    (expectedPriceLater - priceNow) * qty - storageCostPerWeek * weeks,
  );
  const breakEvenGainPerQtl = round2((storageCostPerWeek * weeks) / qty);
  const status = netGain > 0 ? "hold" : netGain < 0 ? "sell" : "even";
  return { status, netGain, breakEvenGainPerQtl };
}
