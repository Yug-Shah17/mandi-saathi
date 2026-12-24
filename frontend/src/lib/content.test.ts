import { describe, expect, it } from "vitest";
import {
  CONTENT_LANGS,
  HOW_IT_WORKS_STEPS,
  KISAN_CALL_CENTRE,
  OFFICIAL_PORTALS,
  PROVENANCE_GUIDE,
  REVIEW_NEEDED_LANGS,
  SCENARIO_CARDS,
  type ContentLang,
  type Translations,
} from "@/lib/content";
import type { DataStatus } from "@/lib/data";

const net = (qty: number, price: number, transport: number) => qty * price - transport;

/** Walk every Translations record in the module and assert honesty/quality. */
function expectCompleteTranslations(label: string, text: Translations): void {
  expect(Object.keys(text).sort(), `${label}: must translate all locales`).toEqual(
    [...CONTENT_LANGS].sort(),
  );
  for (const lang of CONTENT_LANGS) {
    const value = text[lang];
    expect(typeof value, `${label}/${lang}`).toBe("string");
    expect(value.trim(), `${label}/${lang} must be non-empty`).not.toBe("");
    expect(value, `${label}/${lang} must not have stray padding`).toBe(value.trim());
    expect(value, `${label}/${lang} must be a single line`).not.toMatch(/[\r\n]/);
  }
  for (const lang of ["hi", "mr"] as const) {
    // Devanagari script check — guards against untranslated English copies.
    expect(text[lang], `${label}/${lang} must contain Devanagari script`).toMatch(
      /[\u0900-\u097F]/,
    );
  }
}

describe("SCENARIO_CARDS — exact verified math", () => {
  it("ships exactly the three scenario cards, all flagged as examples", () => {
    expect(SCENARIO_CARDS.map((c) => c.id)).toEqual([
      "distance-trap",
      "scale-flip",
      "vehicle-pooling",
    ]);
    for (const card of SCENARIO_CARDS) {
      expect(card.isExample, `${card.id} must be honest about being an example`).toBe(true);
      expect(card.qty).toBeGreaterThan(0);
      expect(card.title).toBeTruthy();
      expect(card.description).toBeTruthy();
    }
  });

  it("Distance Trap: 5 qtl → gross 19,500/22,000, net 19,100 vs 18,800, A wins ₹300", () => {
    const c = SCENARIO_CARDS.find((x) => x.id === "distance-trap")!;
    expect(c.qty).toBe(5);
    const grossA = c.qty * c.priceA;
    const grossB = c.qty * c.priceB;
    expect(grossA).toBe(19500);
    expect(grossB).toBe(22000);
    const netA = net(c.qty, c.priceA, c.transportA);
    const netB = net(c.qty, c.priceB, c.transportB);
    expect(netA).toBe(19100);
    expect(netB).toBe(18800);
    expect(netA - netB).toBe(300); // near mandi keeps more
    expect(c.breakEvenQty).toBe(5.6);
    expect(c.freightCutPct).toBe(0);
  });

  it("Scale Flip: 25 qtl → net 97,100 vs 1,06,800, B wins ₹9,700", () => {
    const c = SCENARIO_CARDS.find((x) => x.id === "scale-flip")!;
    expect(c.qty).toBe(25);
    expect(c.qty * c.priceA).toBe(97500);
    expect(c.qty * c.priceB).toBe(110000);
    const netA = net(c.qty, c.priceA, c.transportA);
    const netB = net(c.qty, c.priceB, c.transportB);
    expect(netA).toBe(97100);
    expect(netB).toBe(106800);
    expect(netB - netA).toBe(9700); // far mandi wins at scale
    expect(c.breakEvenQty).toBe(5.6);
    expect(c.qty).toBeGreaterThan(c.breakEvenQty);
  });

  it("Vehicle Pooling: 60% freight cut → 160/1280, net 19,340 vs 20,720, B wins ₹1,380", () => {
    const c = SCENARIO_CARDS.find((x) => x.id === "vehicle-pooling")!;
    const trap = SCENARIO_CARDS.find((x) => x.id === "distance-trap")!;
    expect(c.freightCutPct).toBe(60);
    expect(c.transportA).toBe(trap.transportA * 0.4); // 400 → 160
    expect(c.transportB).toBe(trap.transportB * 0.4); // 3200 → 1280
    const netA = net(c.qty, c.priceA, c.transportA);
    const netB = net(c.qty, c.priceB, c.transportB);
    expect(netA).toBe(19340);
    expect(netB).toBe(20720);
    expect(netB - netA).toBe(1380);
    expect(c.breakEvenQty).toBe(2.24);
    expect(c.qty).toBeGreaterThan(c.breakEvenQty);
  });

  it("breakEvenQty is the exact crossing point of the two net lines", () => {
    for (const c of SCENARIO_CARDS) {
      const expected = (c.transportB - c.transportA) / (c.priceB - c.priceA);
      expect(c.breakEvenQty, `${c.id}`).toBeCloseTo(expected, 10);
      // nets are equal at breakEvenQty…
      expect(net(c.breakEvenQty, c.priceA, c.transportA)).toBeCloseTo(
        net(c.breakEvenQty, c.priceB, c.transportB),
        8,
      );
      // …and the winner flips across it
      const below = c.breakEvenQty - 0.5;
      const above = c.breakEvenQty + 0.5;
      const winnerBelow = net(below, c.priceA, c.transportA) > net(below, c.priceB, c.transportB);
      const winnerAbove = net(above, c.priceA, c.transportA) > net(above, c.priceB, c.transportB);
      expect(winnerBelow, `${c.id}: winner flips across break-even`).not.toBe(winnerAbove);
    }
  });
});

describe("PROVENANCE_GUIDE — all 5 statuses", () => {
  const ALL: DataStatus[] = ["live", "cached", "stale", "demo", "unavailable"];

  it("covers exactly the five provenance statuses, once each", () => {
    expect(PROVENANCE_GUIDE).toHaveLength(5);
    expect(PROVENANCE_GUIDE.map((e) => e.status)).toEqual(ALL);
    expect(new Set(PROVENANCE_GUIDE.map((e) => e.status)).size).toBe(5);
  });

  it("has unique badges and a one-line explanation in every language", () => {
    const labels = PROVENANCE_GUIDE.map((e) => e.label.en);
    expect(new Set(labels).size).toBe(5);
    for (const entry of PROVENANCE_GUIDE) {
      expectCompleteTranslations(`label:${entry.status}`, entry.label);
      expectCompleteTranslations(`explanation:${entry.status}`, entry.explanation);
    }
  });

  it("never lets demo or unavailable read as official", () => {
    const demo = PROVENANCE_GUIDE.find((e) => e.status === "demo")!;
    expect(demo.explanation.en.toLowerCase()).toContain("never official");
    const live = PROVENANCE_GUIDE.find((e) => e.status === "live")!;
    expect(live.explanation.en).toContain("data.gov.in");
  });
});

describe("HOW_IT_WORKS_STEPS — 3 farmer-friendly steps", () => {
  it("ships exactly 3 steps in order with the expected ids", () => {
    expect(HOW_IT_WORKS_STEPS.map((s) => s.id)).toEqual([
      "pick-crop",
      "subtract-freight",
      "decide",
    ]);
    expect(HOW_IT_WORKS_STEPS.map((s) => s.order)).toEqual([1, 2, 3]);
    expect(HOW_IT_WORKS_STEPS).toHaveLength(3);
  });

  it("translates every step title and description into en/hi/mr", () => {
    for (const step of HOW_IT_WORKS_STEPS) {
      expectCompleteTranslations(`step:${step.id}:title`, step.title);
      expectCompleteTranslations(`step:${step.id}:description`, step.description);
    }
  });
});

describe("OFFICIAL_PORTALS & Kisan Call Centre", () => {
  it("lists the four required portals with reachable https URLs", () => {
    expect(OFFICIAL_PORTALS.map((p) => p.id)).toEqual([
      "agmarknet",
      "enam",
      "data-gov-in",
      "msamb",
    ]);
    for (const portal of OFFICIAL_PORTALS) {
      const url = new URL(portal.url);
      expect(url.protocol, `${portal.id} must be https`).toBe("https:");
      expect(portal.name.trim()).not.toBe("");
      expectCompleteTranslations(`portal:${portal.id}`, portal.description);
    }
  });

  it("uses the verified MSAMB site (the .gov.in domain no longer exists)", () => {
    const msamb = OFFICIAL_PORTALS.find((p) => p.id === "msamb")!;
    expect(msamb.url).toBe("https://www.msamb.com");
    expect(msamb.url).not.toContain("msamb.gov.in");
  });

  it("carries the Kisan Call Centre number in display and dial forms", () => {
    expect(KISAN_CALL_CENTRE.number).toBe("1800-180-1551");
    expect(KISAN_CALL_CENTRE.tel).toBe("tel:" + KISAN_CALL_CENTRE.number.replace(/-/g, ""));
    expect(KISAN_CALL_CENTRE.name).toBe("Kisan Call Centre");
    expectCompleteTranslations("kcc:description", KISAN_CALL_CENTRE.description);
  });
});

describe("translation completeness & review flags", () => {
  it("exposes exactly en/hi/mr and flags hi/mr for native-speaker review", () => {
    expect([...CONTENT_LANGS]).toEqual(["en", "hi", "mr"]);
    expect([...REVIEW_NEEDED_LANGS]).toEqual(["hi", "mr"]);
    expect(REVIEW_NEEDED_LANGS).not.toContain("en" as ContentLang);
  });

  it("keeps every localized string single-line, padded-clean and Devanagari-backed in hi/mr", () => {
    for (const card of SCENARIO_CARDS) {
      expectCompleteTranslations(`scenario:${card.id}:title`, card.title);
      expectCompleteTranslations(`scenario:${card.id}:description`, card.description);
    }
    // The generic walker covered guide/steps/portals/kcc in their own suites;
    // this test guards the scenario cards, the group this task adds them to.
    expect(SCENARIO_CARDS).toHaveLength(3);
  });

  it("scenario descriptions state real numbers matching the card math", () => {
    const en = Object.fromEntries(SCENARIO_CARDS.map((c) => [c.id, c.description.en]));
    expect(en["distance-trap"]).toContain("₹300");
    expect(en["scale-flip"]).toContain("₹9,700");
    expect(en["vehicle-pooling"]).toContain("₹1,380");
    expect(en["vehicle-pooling"]).toContain("60%");
  });
});
