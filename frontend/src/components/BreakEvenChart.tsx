import { money } from "@/lib/calc";

interface BreakEvenChartProps {
  marketA: string;
  priceA: number;
  fixedA: number;
  marketB: string;
  priceB: number;
  fixedB: number;
  currentQty: number;
}

/**
 * Crisp two-line SVG chart showing net proceeds vs. load size (quintals).
 * Highlights the exact crossing (break-even) point when the two lines intersect.
 */
export function BreakEvenChart({
  marketA,
  priceA,
  fixedA,
  marketB,
  priceB,
  fixedB,
  currentQty,
}: BreakEvenChartProps) {
  const denom = priceA - priceB;
  const crossRaw = denom !== 0 ? (fixedA - fixedB) / denom : null;
  const hasCrossing = crossRaw !== null && Number.isFinite(crossRaw) && crossRaw > 0;
  const maxQty = Math.max(
    10,
    Math.ceil(Math.max(currentQty * 1.4, hasCrossing ? crossRaw * 1.6 : 0)),
  );

  const netA = (q: number) => q * priceA - fixedA;
  const netB = (q: number) => q * priceB - fixedB;

  const yVals = [netA(0), netB(0), netA(maxQty), netB(maxQty)];
  const minY = Math.min(...yVals, 0);
  const maxY = Math.max(...yVals, 1);
  const ySpan = maxY - minY || 1;

  const W = 520;
  const H = 190;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const x = (q: number) => padL + (q / maxQty) * (W - padL - padR);
  const y = (v: number) => H - padB - ((v - minY) / ySpan) * (H - padT - padB);

  const crossX = hasCrossing && crossRaw <= maxQty ? x(crossRaw) : null;
  const crossY = hasCrossing && crossRaw <= maxQty ? y(netA(crossRaw)) : null;

  return (
    <div className="sm:col-span-2 rounded-lg border border-[#1b261c]/15 bg-[#fffdf9] p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-mono text-[11px] font-medium tracking-widest text-[#a84a2c] uppercase">
          Break-even curve
        </p>
        <p className="text-xs text-[#556156]">
          {hasCrossing ? (
            <>
              Lines cross at{" "}
              <strong className="font-mono text-[#1b261c]">
                {crossRaw.toFixed(1)} qtl
              </strong>
            </>
          ) : denom === 0 ? (
            "Same price per quintal — lower transport always wins"
          ) : (
            "One market stays ahead at every load size"
          )}
        </p>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Net proceeds vs load size chart comparing ${marketA} and ${marketB}`}
        className="h-auto w-full"
      >
        {/* Zero line */}
        <line
          x1={padL}
          x2={W - padR}
          y1={y(0)}
          y2={y(0)}
          stroke="#1b261c"
          strokeOpacity="0.18"
          strokeDasharray="3 3"
        />
        {/* Current quantity marker */}
        <line
          x1={x(Math.min(currentQty, maxQty))}
          x2={x(Math.min(currentQty, maxQty))}
          y1={padT}
          y2={H - padB}
          stroke="#a84a2c"
          strokeOpacity="0.35"
          strokeDasharray="4 4"
        />

        {/* Market A line */}
        <line
          x1={x(0)}
          y1={y(netA(0))}
          x2={x(maxQty)}
          y2={y(netA(maxQty))}
          stroke="#265432"
          strokeWidth="2.5"
        />
        {/* Market B line */}
        <line
          x1={x(0)}
          y1={y(netB(0))}
          x2={x(maxQty)}
          y2={y(netB(maxQty))}
          stroke="#e08a1e"
          strokeWidth="2.5"
        />

        {/* Crossing point */}
        {crossX !== null && crossY !== null && (
          <g>
            <circle cx={crossX} cy={crossY} r="9" fill="#265432" fillOpacity="0.16" />
            <circle cx={crossX} cy={crossY} r="4.5" fill="#1b261c" />
            <text
              x={crossX}
              y={Math.max(padT + 10, crossY - 12)}
              textAnchor="middle"
              fontSize="10"
              fill="#1b261c"
              fontFamily="IBM Plex Mono, monospace"
            >
              {crossRaw!.toFixed(1)} q
            </text>
          </g>
        )}

        {/* Axis labels */}
        <text x={padL} y={H - 8} fontSize="10" fill="#556156" fontFamily="IBM Plex Mono, monospace">
          0 qtl
        </text>
        <text
          x={W - padR}
          y={H - 8}
          textAnchor="end"
          fontSize="10"
          fill="#556156"
          fontFamily="IBM Plex Mono, monospace"
        >
          {maxQty} qtl
        </text>
        <text x={4} y={y(maxY) + 4} fontSize="9" fill="#556156" fontFamily="IBM Plex Mono, monospace">
          {money(Math.round(maxY)).replace(".00", "")}
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#556156]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded-sm bg-[#265432]" />
          {marketA}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded-sm bg-[#e08a1e]" />
          {marketB}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[#a84a2c]/60" />
          Your load ({currentQty} qtl)
        </span>
      </div>
    </div>
  );
}
