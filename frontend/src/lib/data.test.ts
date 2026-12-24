import { afterEach, describe, expect, it, vi } from "vitest";
import { describeStatus, loadPrices, type PriceBundle, type PriceRecord } from "@/lib/data";

const region = { state: "Maharashtra", district: "Nashik" };

const sampleOnion: Record<string, PriceRecord[]> = {
  Onion: [
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "APMC Lasalgaon", modal_price: 3900, arrival_date: null, is_demo: true },
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "APMC Pimpalgaon Baswant", modal_price: 4400, arrival_date: null, is_demo: true },
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "Lasalgaon(Niphad)", modal_price: 3850, arrival_date: null, is_demo: true },
  ],
};

const liveBundle = (): PriceBundle => ({
  records: [
    {
      commodity: "Onion",
      state: "Maharashtra",
      district: "Nashik",
      market: "APMC Lasalgaon",
      modal_price: 4100,
      min_price: 3900,
      max_price: 4300,
      arrival_date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    },
  ],
  data_status: "live",
  is_demo: false,
  is_live: true,
  is_stale: false,
  state: "Maharashtra",
  district: "Nashik",
  fetched_at: new Date().toISOString(),
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("loadPrices provenance order", () => {
  it("uses live data through the API when available", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => liveBundle() })),
    );
    const bundle = await loadPrices("Onion", region);
    expect(bundle.data_status).toBe("live");
    expect(bundle.is_live).toBe(true);
    expect(bundle.is_demo).toBe(false);
    expect(describeStatus(bundle).badge).toBe("Live");
    // official observations are saved for later offline use
    expect(localStorage.getItem("mandi-proto:v1:Maharashtra::Nashik::Onion")).toContain("live");
  });

  it("falls back to saved official observations when the API is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => liveBundle() })),
    );
    await loadPrices("Onion", region);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("backend down");
      }),
    );
    const bundle = await loadPrices("Onion", region);
    expect(bundle.data_status).toBe("cached");
    expect(bundle.is_live).toBe(false);
    expect(describeStatus(bundle).badge).toBe("Cached");
    expect(describeStatus(bundle).detail).toContain("Saved official observations");
  });

  it("uses explicitly labelled sample data when nothing else exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/mandi-prices")) throw new Error("no backend");
        if (String(url).includes("sample-prices.json"))
          return { ok: true, json: async () => sampleOnion };
        throw new Error("unexpected fetch: " + url);
      }),
    );
    const bundle = await loadPrices("Onion", region);
    expect(bundle.data_status).toBe("demo");
    expect(bundle.is_demo).toBe(true);
    expect(bundle.records).toHaveLength(3);
    const status = describeStatus(bundle);
    expect(status.badge).toBe("Sample data");
    expect(status.tone).toBe("example");
    expect(status.detail).toMatch(/not official/);
  });

  it("reports unavailable when a selection has no data at all", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/mandi-prices")) throw new Error("no backend");
        if (String(url).includes("sample-prices.json"))
          return { ok: true, json: async () => ({ Onion: [] }) };
        throw new Error("unexpected fetch: " + url);
      }),
    );
    const bundle = await loadPrices("Onion", { state: "Karnataka", district: "Bengaluru" });
    expect(bundle.data_status).toBe("unavailable");
    expect(bundle.records).toHaveLength(0);
    expect(describeStatus(bundle).badge).toBe("Unavailable");
  });

  it("never labels sample data as cached official data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/mandi-prices")) throw new Error("no backend");
        return { ok: true, json: async () => sampleOnion };
      }),
    );
    await loadPrices("Onion", region);
    // A sample bundle must not be readable back as a cached official bundle.
    expect(localStorage.getItem("mandi-proto:v1:Maharashtra::Nashik::Onion")).toBeNull();
  });
});
