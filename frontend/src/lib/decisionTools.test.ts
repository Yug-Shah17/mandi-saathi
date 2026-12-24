import { describe, expect, it } from "vitest";
import {
  evaluateHoldVsSell,
  formatWhatsAppDecision,
  maxExtraTransport,
  whatsAppShareUrl,
} from "@/lib/decisionTools";
import type { DataStatus } from "@/lib/data";

describe("maxExtraTransport (#1)", () => {
  it("returns ok with the higher/lower market and the full freight budget", () => {
    // 5 qtl: far mandi is ₹4,400 vs ₹3,900 → ₹500/qtl × 5 = ₹2,500 budget
    const r = maxExtraTransport(5, 3900, 4400);
    expect(r).toEqual({
      status: "ok",
      higherMarket: "B",
      lowerMarket: "A",
      priceDiffPerQtl: 500,
      maxExtraCost: 2500,
    });
  });

  it("mirrors correctly when market A is the higher-priced one", () => {
    const r = maxExtraTransport(5, 4400, 3900);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.higherMarket).toBe("A");
    expect(r.lowerMarket).toBe("B");
    expect(r.priceDiffPerQtl).toBe(500);
    expect(r.maxExtraCost).toBe(2500);
  });

  it("returns equal_price when both prices match", () => {
    expect(maxExtraTransport(10, 4000, 4000)).toEqual({ status: "equal_price" });
    expect(maxExtraTransport(1, 0, 0)).toEqual({ status: "equal_price" });
  });

  it("fails closed on missing, non-finite, zero/negative qty and negative prices", () => {
    expect(maxExtraTransport(0, 3900, 4400).status).toBe("invalid");
    expect(maxExtraTransport(-5, 3900, 4400).status).toBe("invalid");
    expect(maxExtraTransport(NaN, 3900, 4400).status).toBe("invalid");
    expect(maxExtraTransport(Infinity, 3900, 4400).status).toBe("invalid");
    expect(maxExtraTransport(undefined as unknown as number, 3900, 4400).status).toBe("invalid");
    expect(maxExtraTransport(5, -100, 4400).status).toBe("invalid");
    expect(maxExtraTransport(5, 3900, -0.01).status).toBe("invalid");
    expect(maxExtraTransport(5, NaN, 4400).status).toBe("invalid");
    expect(maxExtraTransport(5, 3900, undefined as unknown as number).status).toBe("invalid");
  });

  it("rounds priceDiffPerQtl and maxExtraCost to exactly 2 decimals", () => {
    const r = maxExtraTransport(3, 100.55, 100.5);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.priceDiffPerQtl).toBe(0.05); // raw diff has float noise
    expect(r.maxExtraCost).toBe(0.15);
    expect(Object.is(r.maxExtraCost, -0)).toBe(false);
  });

  it("handles fractional loads", () => {
    const r = maxExtraTransport(2.5, 3900, 4300);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.maxExtraCost).toBe(1000); // 400 × 2.5
  });
});

describe("formatWhatsAppDecision (#7)", () => {
  const input = {
    qty: 5,
    marketA: "APMC Lasalgaon",
    priceA: 3900,
    marketB: "APMC Pimpalgaon Baswant",
    priceB: 4400,
    crop: "Onion",
  };

  it("builds a compact plain-text English card with both prices and the gap line", () => {
    const text = formatWhatsAppDecision(input, "en");
    const lines = text.split("\n");
    expect(lines[0]).toBe("Mandi Saathi — decision card");
    expect(text).toContain("Onion · 5 quintals");
    expect(text).toContain("APMC Lasalgaon: ₹3,900.00 per quintal");
    expect(text).toContain("APMC Pimpalgaon Baswant: ₹4,400.00 per quintal");
    expect(text).toContain("₹500.00"); // price gap per qtl
    expect(text).toContain("₹2,500.00"); // max extra transport for 5 qtl
    expect(text).toContain("break even");
    expect(text).not.toMatch(/<[a-z/]/i); // plain text, no markup
    expect(lines.length).toBeGreaterThanOrEqual(5);
  });

  it("translates the card into Hindi", () => {
    const text = formatWhatsAppDecision(input, "hi");
    expect(text).toContain("निर्णय कार्ड");
    expect(text).toContain("प्रति क्विंटल");
    expect(text).toContain("अतिरिक्त ढुलाई"); // Hindi wording for the gap line
    expect(text).toContain("₹2,500.00");
  });

  it("translates the card into Marathi", () => {
    const text = formatWhatsAppDecision(input, "mr");
    expect(text).toContain("निर्णय कार्ड");
    expect(text).toContain("प्रति क्विंटल");
    expect(text).toContain("अतिरिक्त वाहतूक"); // Marathi wording for the gap line
    expect(text).toContain("₹2,500.00");
  });

  it("always ends with an honest provenance line (defaults to demo, never official)", () => {
    const fallback = formatWhatsAppDecision(input, "en");
    const last = fallback.split("\n").at(-1)!;
    expect(last).toMatch(/^Source: /);
    expect(last).toContain("never official prices");

    const demo = formatWhatsAppDecision({ ...input, provenance: "demo" }, "en");
    expect(demo.split("\n").at(-1)).toContain("never official prices");
  });

  it("carries the right provenance wording for every status", () => {
    const cases: [DataStatus, RegExp][] = [
      ["live", /data\.gov\.in/],
      ["cached", /device/],
      ["stale", /check the date/i],
      ["demo", /never official prices/],
      ["unavailable", /enter your own figures/i],
    ];
    for (const [status, pattern] of cases) {
      const text = formatWhatsAppDecision({ ...input, provenance: status }, "en");
      expect(text.split("\n").at(-1), status).toMatch(pattern);
    }
  });

  it("never lets demo figures read as official in hi/mr either", () => {
    for (const lang of ["hi", "mr"] as const) {
      const last = formatWhatsAppDecision({ ...input, provenance: "demo" }, lang)
        .split("\n")
        .at(-1)!;
      expect(last.startsWith("स्रोत:"), lang).toBe(true);
      expect(last, lang).toMatch(/भाव नहीं|भाव नाही/); // "never official prices" in hi/mr
    }
  });

  it("says prices are equal instead of quoting a gap when both match", () => {
    const text = formatWhatsAppDecision({ ...input, priceB: 3900 }, "en");
    expect(text).toContain("Both mandis quote the same price");
    expect(text).not.toContain("break even");
  });

  it("omits the gap line (but keeps prices) when inputs are invalid", () => {
    const text = formatWhatsAppDecision({ ...input, qty: 0 }, "en");
    expect(text).toContain("APMC Lasalgaon: ₹3,900.00");
    expect(text).not.toContain("break even");
    expect(text.split("\n").at(-1)).toMatch(/^Source: /);
  });

  it("makes the crop optional", () => {
    const withCrop = formatWhatsAppDecision(input, "en");
    const without = formatWhatsAppDecision({ ...input, crop: undefined }, "en");
    expect(withCrop).toContain("Onion · 5 quintals");
    expect(without).toContain("\n5 quintals\n");
    expect(without).not.toContain("Onion");
  });
});

describe("whatsAppShareUrl (#7)", () => {
  it("builds a safe https://wa.me/?text= URL that round-trips the message", () => {
    const text = formatWhatsAppDecision(
      { qty: 5, marketA: "A", priceA: 3900, marketB: "B", priceB: 4400 },
      "en",
    );
    const url = new URL(whatsAppShareUrl(text));
    expect(url.protocol).toBe("https:");
    expect(url.host).toBe("wa.me");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("text")).toBe(text); // decode → identical
    expect(whatsAppShareUrl(text)).toContain("https://wa.me/?text=");
  });

  it("percent-encodes newlines, the rupee sign and emoji", () => {
    const url = whatsAppShareUrl("₹100\n✅ done & dusted");
    expect(url).not.toContain("\n");
    expect(url).not.toContain(" ");
    expect(url).toContain("%E2%82%B9"); // ₹
    expect(url).toContain("%0A");
    expect(new URL(url).searchParams.get("text")).toBe("₹100\n✅ done & dusted");
  });

  it("coerces non-string input safely instead of throwing", () => {
    expect(() => whatsAppShareUrl(undefined as unknown as string)).not.toThrow();
    expect(whatsAppShareUrl(null as unknown as string)).toBe("https://wa.me/?text=");
    expect(whatsAppShareUrl(123 as unknown as string)).toBe("https://wa.me/?text=123");
  });
});

describe("evaluateHoldVsSell (#10)", () => {
  it("recommends hold when the later price beats storage cost", () => {
    // +₹100/qtl × 10 qtl = ₹1,000 gain − ₹100 storage (₹50 × 2 wk) = ₹900
    const r = evaluateHoldVsSell({
      qty: 10,
      priceNow: 2000,
      expectedPriceLater: 2100,
      storageCostPerWeek: 50,
      weeks: 2,
    });
    expect(r).toEqual({ status: "hold", netGain: 900, breakEvenGainPerQtl: 10 });
  });

  it("recommends sell when storage eats the expected gain", () => {
    // −₹50/qtl × 10 = −₹500 − ₹100 storage = −₹600
    const r = evaluateHoldVsSell({
      qty: 10,
      priceNow: 2000,
      expectedPriceLater: 1950,
      storageCostPerWeek: 50,
      weeks: 2,
    });
    expect(r.status).toBe("sell");
    if (r.status === "invalid") return;
    expect(r.netGain).toBe(-600);
    expect(r.breakEvenGainPerQtl).toBe(10);
  });

  it("reports even when holding gains exactly nothing", () => {
    // +₹10/qtl × 10 = ₹100 − ₹100 storage = 0
    const r = evaluateHoldVsSell({
      qty: 10,
      priceNow: 2000,
      expectedPriceLater: 2010,
      storageCostPerWeek: 50,
      weeks: 2,
    });
    expect(r.status).toBe("even");
    if (r.status === "invalid") return;
    expect(r.netGain).toBe(0);
    expect(Object.is(r.netGain, -0)).toBe(false);
  });

  it("derives status from the rounded netGain (no float-noise flips)", () => {
    // raw gain = +0.004 → rounds to 0 → "even", not "hold"
    const r = evaluateHoldVsSell({
      qty: 1,
      priceNow: 0,
      expectedPriceLater: 0.004,
      storageCostPerWeek: 0,
      weeks: 1,
    });
    expect(r.status).toBe("even");
    if (r.status === "invalid") return;
    expect(r.netGain).toBe(0);
  });

  it("rounds netGain and breakEvenGainPerQtl to 2 decimals", () => {
    const r = evaluateHoldVsSell({
      qty: 3,
      priceNow: 1000.5,
      expectedPriceLater: 1000.55, // +0.05 × 3 = 0.15
      storageCostPerWeek: 0.1,
      weeks: 1, // −0.1 → net 0.05; break-even = 0.1/3 = 0.0333… → 0.03
    });
    expect(r.status).toBe("hold");
    if (r.status === "invalid") return;
    expect(r.netGain).toBe(0.05);
    expect(r.breakEvenGainPerQtl).toBe(0.03);
  });

  it("allows zero storage cost and fractional weeks", () => {
    const r = evaluateHoldVsSell({
      qty: 2.5,
      priceNow: 3000,
      expectedPriceLater: 3100, // +100 × 2.5 = 250, no storage
      storageCostPerWeek: 0,
      weeks: 1.5,
    });
    expect(r.status).toBe("hold");
    if (r.status === "invalid") return;
    expect(r.netGain).toBe(250);
    expect(r.breakEvenGainPerQtl).toBe(0);
  });

  it("fails closed on qty/weeks ≤ 0, negative prices or costs, and non-finite values", () => {
    const base = { qty: 10, priceNow: 2000, expectedPriceLater: 2100, storageCostPerWeek: 50, weeks: 2 };
    expect(evaluateHoldVsSell({ ...base, qty: 0 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, qty: -1 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, weeks: 0 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, weeks: -3 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, priceNow: -1 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, expectedPriceLater: -0.01 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, storageCostPerWeek: -5 }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, qty: NaN }).status).toBe("invalid");
    expect(evaluateHoldVsSell({ ...base, priceNow: Infinity }).status).toBe("invalid");
    expect(
      evaluateHoldVsSell({ ...base, expectedPriceLater: undefined as unknown as number }).status,
    ).toBe("invalid");
    expect(evaluateHoldVsSell(null).status).toBe("invalid");
    expect(evaluateHoldVsSell(undefined).status).toBe("invalid");
    expect(() => evaluateHoldVsSell(null)).not.toThrow();
  });

  it("keeps working figures (no invalid field leaks into a valid result)", () => {
    const r = evaluateHoldVsSell({
      qty: 10,
      priceNow: 2000,
      expectedPriceLater: 2100,
      storageCostPerWeek: 50,
      weeks: 2,
    });
    expect(Object.keys(r).sort()).toEqual(["breakEvenGainPerQtl", "netGain", "status"]);
  });
});
