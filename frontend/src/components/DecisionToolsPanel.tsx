import { useMemo, useState } from "react";
import { BreakEvenChart } from "@/components/BreakEvenChart";
import { Input } from "@/components/ui/input";
import { money, type Lang } from "@/lib/calc";
import type { DataStatus } from "@/lib/data";
import { evaluateHoldVsSell, maxExtraTransport } from "@/lib/decisionTools";

interface DecisionToolsPanelProps {
  crop: string;
  qty: number;
  marketA: string;
  priceA: number;
  marketB: string;
  priceB: number;
  fixedA: number;
  fixedB: number;
  netA: number;
  netB: number;
  provenance: DataStatus;
  lang: Lang;
}

export function DecisionToolsPanel({
  qty,
  marketA,
  priceA,
  marketB,
  priceB,
  fixedA,
  fixedB,
  lang,
}: DecisionToolsPanelProps) {
  const [expectedLater, setExpectedLater] = useState(String(Math.max(priceA, priceB) + 200));
  const [storagePerWeek, setStoragePerWeek] = useState("150");
  const [weeks, setWeeks] = useState("4");

  const allowance = useMemo(
    () => maxExtraTransport(qty, priceA, priceB),
    [qty, priceA, priceB]
  );

  const holdCheck = useMemo(
    () =>
      evaluateHoldVsSell({
        qty,
        priceNow: Math.max(priceA, priceB),
        expectedPriceLater: Number(expectedLater),
        storageCostPerWeek: Number(storagePerWeek),
        weeks: Number(weeks),
      }),
    [qty, priceA, priceB, expectedLater, storagePerWeek, weeks]
  );

  return (
    <section
      aria-label="Decision tools"
      className="mt-6 grid grid-cols-1 gap-4 border-t-2 border-[#1b261c] pt-6"
    >
      {/* #1 Max Extra Transport */}
      <div className="rounded-lg border border-[#1b261c]/15 bg-[#f6f2ea] p-4">
        <p className="font-mono text-[11px] font-medium tracking-widest text-[#a84a2c] uppercase">
          {lang === "hi"
            ? "अधिकतम अतिरिक्त किराया"
            : lang === "mr"
              ? "जास्तीत जास्त अतिरिक्त भाडे"
              : "Max extra transport"}
        </p>
        {allowance.status === "ok" ? (
          <p className="mt-2 text-sm leading-relaxed text-[#1b261c]">
            <strong>
              {allowance.higherMarket === "A" ? marketA : marketB}
            </strong>{" "}
            quotes <strong>{money(allowance.priceDiffPerQtl)}/qtl</strong> more. On{" "}
            <strong>{qty} qtl</strong>, only take the farther road if extra transport &amp; charges stay under{" "}
            <strong className="font-mono text-[#265432]">
              {money(allowance.maxExtraCost)}
            </strong>
            .
          </p>
        ) : allowance.status === "equal_price" ? (
          <p className="mt-2 text-sm text-[#1b261c]">
            Both markets quote the same rate per quintal — the lower-cost road always wins.
          </p>
        ) : (
          <p className="mt-2 text-sm text-[#556156]">
            Enter a valid quantity and prices to calculate your transport limit.
          </p>
        )}
      </div>

      {/* #1 Break-Even Crossing Chart */}
      <BreakEvenChart
        marketA={marketA}
        priceA={priceA}
        fixedA={fixedA}
        marketB={marketB}
        priceB={priceB}
        fixedB={fixedB}
        currentQty={qty}
      />

      {/* #10 Hold vs. Sell Quick Check */}
      <div className="rounded-lg border border-[#1b261c]/15 bg-[#fffdf9] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-[11px] font-medium tracking-widest text-[#a84a2c] uppercase">
            {lang === "hi"
              ? "रोकें या बेचें (त्वरित जांच)"
              : lang === "mr"
                ? "थांबा की विका (झटपट तपासणी)"
                : "Hold vs. sell quick check"}
          </p>
          {holdCheck.status !== "invalid" && (
            <span
              className={`font-mono text-xs font-semibold ${
                holdCheck.status === "hold"
                  ? "text-[#265432]"
                  : holdCheck.status === "sell"
                    ? "text-[#a84a2c]"
                    : "text-[#556156]"
              }`}
            >
              {holdCheck.status === "hold"
                ? `HOLD · +${money(holdCheck.netGain)} est. gain`
                : holdCheck.status === "sell"
                  ? `SELL NOW · ${money(holdCheck.netGain)} vs waiting`
                  : "BREAK-EVEN"}
            </span>
          )}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-[#556156]">
            Expected later price (₹/qtl)
            <Input
              type="number"
              min={0}
              value={expectedLater}
              onChange={(e) => setExpectedLater(e.target.value)}
              className="h-11! font-mono"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#556156]">
            Storage cost / week (₹ total)
            <Input
              type="number"
              min={0}
              value={storagePerWeek}
              onChange={(e) => setStoragePerWeek(e.target.value)}
              className="h-11! font-mono"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#556156]">
            Weeks to hold
            <Input
              type="number"
              min={1}
              value={weeks}
              onChange={(e) => setWeeks(e.target.value)}
              className="h-11! font-mono"
            />
          </label>
        </div>
        {holdCheck.status !== "invalid" && (
          <p className="mt-2.5 text-xs text-[#556156]">
            Price must rise at least{" "}
            <strong className="font-mono text-[#1b261c]">
              {money(holdCheck.breakEvenGainPerQtl)}/qtl
            </strong>{" "}
            to cover storage costs.
          </p>
        )}
      </div>
    </section>
  );
}
