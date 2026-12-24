import { describe, expect, it } from "vitest";
import {
  calculate,
  explain,
  fareBreakEven,
  fareNote,
  money,
  shareMessage,
  verdict,
  verdictDescription,
} from "@/lib/calc";

const input = (name: string, price: number, transport: number, other = 0) => ({
  name,
  price,
  transport,
  other,
});

describe("calculate — net = quantity × price − transport − other", () => {
  it("matches the production fixtures from test-calculations.cjs", () => {
    const [a, b] = calculate(5, input("A", 2000, 400), input("B", 2150, 1200));
    expect(a.net).toBe(9600);
    expect(b.net).toBe(9550);
    expect(explain(a, b, "en")).toMatch(/5\.33 quintals/);

    const [a10, b10] = calculate(10, input("A", 2000, 400), input("B", 2150, 1200));
    expect(a10.net).toBe(19600);
    expect(b10.net).toBe(20300);
  });

  it("supports negative proceeds", () => {
    const [a] = calculate(5, input("A", 0, 400), input("B", 2150, 1200));
    expect(a.net).toBe(-400);
    expect(a.gross).toBe(0);
  });

  it("keeps the scenario fixtures from HANDOFF.md", () => {
    // Distance Trap: 5q — Lasalgaon ₹19,100 vs Pimpalgaon ₹18,800 → A wins by ₹300
    const trapA = calculate(5, input("Lasalgaon", 3900, 400), input("Pimpalgaon", 4400, 3200));
    expect(trapA[0].net).toBe(19100);
    expect(trapA[1].net).toBe(18800);
    expect(verdict(trapA[0], trapA[1]).winner?.name).toBe("Lasalgaon");
    expect(verdict(trapA[0], trapA[1]).delta).toBe(300);

    // Scale Flip: 25q — ₹97,100 vs ₹1,06,800 → B wins by ₹9,700
    const scale = calculate(25, input("Lasalgaon", 3900, 400), input("Pimpalgaon", 4400, 3200));
    expect(scale[0].net).toBe(97100);
    expect(scale[1].net).toBe(106800);
    expect(verdict(scale[0], scale[1]).delta).toBe(9700);

    // Vehicle Pooling: 5q, 60% freight reduction → B wins by ₹1,380
    const pool = calculate(5, input("Lasalgaon", 3900, 160), input("Pimpalgaon", 4400, 1280));
    expect(pool[0].net).toBe(19340);
    expect(pool[1].net).toBe(20720);
    expect(verdict(pool[0], pool[1]).delta).toBe(1380);
  });
});

describe("verdict", () => {
  it("declares a tie below ₹0.005", () => {
    const [a, b] = calculate(5, input("A", 2000, 400), input("B", 2000, 400));
    const v = verdict(a, b);
    expect(v.kind).toBe("tie");
    expect(v.winner).toBeNull();
    expect(verdictDescription(v, "en")).toBe("Compare other factors before choosing.");
  });

  it("flags the negative arbitrage trap (higher price, lower net)", () => {
    const [hiPrice, loPrice] = calculate(5, input("Costly", 4400, 3200), input("Cheap", 3900, 400));
    const v = verdict(hiPrice, loPrice);
    expect(v.kind).toBe("trap");
    expect(v.hiPrice.name).toBe("Costly");
    expect(verdictDescription(v, "en")).toMatch(/wiped out by transport/);
    expect(verdictDescription(v, "hi")).toMatch(/ढुलाई खर्च से खत्म/);
  });

  it("describes the opportunity with delta and percentage", () => {
    const [a, b] = calculate(5, input("A", 2000, 400), input("B", 2150, 600));
    const v = verdict(a, b);
    expect(v.kind).toBe("opportunity");
    expect(verdictDescription(v, "en")).toMatch(/leaves ₹550\.00 more in your hand/);
  });
});

describe("fare break-even", () => {
  it("matches every case from test-fare.cjs", () => {
    let f = fareBreakEven(5, 2000, 2150, 400, 0, 0);
    expect(f).toEqual({ priceGap: 150, totalGain: 750, maxFareB: 1150, never: false });
    expect(5 * 2000 - 400).toBe(5 * 2150 - 1150);

    f = fareBreakEven(5, 2000, 2000, 400, 0, 0);
    expect(f.maxFareB).toBe(400);
    expect(f.never).toBe(false);

    f = fareBreakEven(5, 2000, 1900, 400, 0, 0);
    expect(f.never).toBe(true);
    expect(f.maxFareB).toBe(-100);

    f = fareBreakEven(10, 2000, 2300, 800, 0, 0);
    expect(f.maxFareB).toBe(3800);
    expect(10 * 2300 - 3800).toBe(10 * 2000 - 800);

    f = fareBreakEven(5, 2000, 2150, 400, 200, 300);
    expect(f.maxFareB).toBe(1050);
  });

  it("produces the English/Marathi/Hindi fare notes", () => {
    const a = input("Market A", 2000, 400);
    const b = input("Market B", 2150, 1200);
    expect(fareNote(a, b, 5, "en")).toMatch(/1,150/);
    expect(fareNote(a, b, 5, "en")).toMatch(/Market B/);
    expect(fareNote(a, input("Market B", 2000, 1200), 5, "en")).toMatch(/400\.00/);
    expect(fareNote(a, input("Market B", 1900, 1200), 5, "en")).toMatch(/free trip|not even/);
    expect(fareNote(a, b, 5, "mr")).toMatch(/प्रति क्विंटल/);
    expect(fareNote(a, b, 5, "hi")).toMatch(/प्रति क्विंटल/);
    expect(fareNote(a, b, 5, "hi")).toMatch(/भाड़ा/);
  });
});

describe("share message", () => {
  it("keeps the Hindi share wording from the production app", () => {
    const [a, b] = calculate(5, input("A", 2000, 400), input("B", 2150, 1200));
    const share = shareMessage(a, b, { quantity: 5 }, "hi");
    expect(share).toMatch(/मंडी भाव/);
    expect(share).toMatch(/प्रति क्विंटल चालू दर/);
    expect(share).toMatch(/ढुलाई \/ गाड़ी भाड़ा/);
    expect(share).toMatch(/पल्लेदारी व तुलाई/);
    expect(share).toMatch(/मुनाफा \/ हाथ में आने वाली रकम/);
  });

  it("includes the provenance line when provided", () => {
    const [a, b] = calculate(5, input("A", 2000, 400), input("B", 2150, 1200));
    const share = shareMessage(a, b, { quantity: 5, provenance: "Sample data — not official." }, "en");
    expect(share.startsWith("Sample data — not official.")).toBe(true);
    expect(share).toMatch(/not a guaranteed bid/);
  });
});

describe("money", () => {
  it("formats rupees in the Indian grouping", () => {
    expect(money(106800)).toBe("₹1,06,800.00");
    expect(money(-400)).toBe("-₹400.00");
  });
});
