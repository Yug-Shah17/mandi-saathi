import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PriceRecord } from "@/lib/data";

const sampleOnion: Record<string, PriceRecord[]> = {
  Onion: [
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "APMC Lasalgaon", modal_price: 3900, arrival_date: null, is_demo: true },
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "APMC Pimpalgaon Baswant", modal_price: 4400, arrival_date: null, is_demo: true },
    { commodity: "Onion", state: "Maharashtra", district: "Nashik", market: "Lasalgaon(Niphad)", modal_price: 3850, arrival_date: null, is_demo: true },
  ],
};

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const s = String(url);
      if (s.includes("/api/commodities")) return { ok: false, json: async () => ({}) };
      if (s.includes("/api/states")) return { ok: false, json: async () => ({}) };
      if (s.includes("/api/mandi-prices")) throw new Error("no backend in tests");
      if (s.includes("sample-prices.json"))
        return { ok: true, json: async () => sampleOnion };
      throw new Error("unexpected fetch: " + url);
    }),
  );
}

async function selectOnionMaharashtra(user: ReturnType<typeof userEvent.setup>) {
  const cropInput = screen.getByLabelText("Crop");
  await user.click(cropInput);
  await user.click(await screen.findByRole("option", { name: "Onion" }));
  const stateInput = screen.getByLabelText("State");
  await user.click(stateInput);
  await user.click(await screen.findByRole("option", { name: "Maharashtra" }));
  const districtInput = screen.getByLabelText("District");
  await user.click(districtInput);
  await user.click(await screen.findByRole("option", { name: "Nashik" }));
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("comparison flow", () => {
  it("loads labelled sample data and shows the full comparison", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<App />);

    // Hero and steps render.
    expect(
      screen.getByRole("heading", { name: /Which mandi leaves more in your pocket/i }),
    ).toBeInTheDocument();

    // Sample provenance is visible after picking a crop and state.
    await selectOnionMaharashtra(user);
    expect(await screen.findByText("Sample data")).toBeInTheDocument();

    // Compare with the automatically loaded markets.
    await user.click(screen.getByRole("button", { name: /Compare proceeds/i }));

    const results = await screen.findByTestId("results");
    expect(results).toBeInTheDocument();
    // Autosorted lowest price first: Lasalgaon(Niphad) ₹3,850 × 5 − ₹400 = ₹18,850
    expect(results).toHaveTextContent("₹18,850.00");
    expect(results).toHaveTextContent(/Higher price, less profit|Better market found/i);
    expect(results).toHaveTextContent(/not a guaranteed bid/i);
  });

  it("keeps example scenarios labelled as examples", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<App />);

    await selectOnionMaharashtra(user);
    await screen.findByText("Sample data");
    await user.click(screen.getByRole("button", { name: /Distance Trap/i }));

    const results = await screen.findByTestId("results");
    // HANDOFF fixture: 5q → ₹19,100 vs ₹18,800; the higher-priced market
    // loses after freight, so the verdict is the negative arbitrage trap.
    expect(results).toHaveTextContent("₹19,100.00");
    expect(results).toHaveTextContent("₹18,800.00");
    expect(results).toHaveTextContent(/Higher price, less profit/i);
    expect(screen.getAllByText(/illustrative figures/i).length).toBeGreaterThan(0);
  });

  it("reports unavailable selections without blocking manual entry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/mandi-prices")) throw new Error("no backend");
        return { ok: true, json: async () => ({ Onion: [] }) };
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getAllByText(/enter prices manually/i).length).toBeGreaterThan(0);

    // Manual comparison still works: type a price, then compare.
    const priceA = screen.getAllByLabelText(/Price per quintal/i)[0];
    await user.clear(priceA);
    await user.type(priceA, "2000");
    await user.click(screen.getByRole("button", { name: /Compare proceeds/i }));
    expect(await screen.findByTestId("results")).toBeInTheDocument();
  });

  it("switches language to Hindi for the verdict", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<App />);

    await selectOnionMaharashtra(user);
    await screen.findByText("Sample data");
    await user.click(screen.getByRole("button", { name: /Compare proceeds/i }));
    const results = await screen.findByTestId("results");
    expect(results).toHaveTextContent(/Better market found|Higher price, less profit/i);

    await user.click(screen.getByRole("button", { name: /हिन्दी/ }));
    expect(results).toHaveTextContent(/बेहतर मंडी मिली|ज्यादा भाव, कम मुनाफा/);
    expect(results).toHaveTextContent(/अनुमानित हाथ में आने वाली रकम/);
  });
});
