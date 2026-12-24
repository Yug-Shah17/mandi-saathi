import { Badge } from "@/components/ui/badge";
import { describeStatus, type PriceBundle } from "@/lib/data";
import { cn } from "@/lib/utils";

const toneClasses: Record<string, string> = {
  example: "border-[#e08a1e]/50 bg-[#f6e2bd] text-[#4a2c06]",
  live: "border-[#2f7a45]/40 bg-[#dcf0e2] text-[#14432a]",
  cached: "border-[#1f5132]/30 bg-[#e7eee8] text-[#1f5132]",
  stale: "border-[#b3261e]/40 bg-[#fbe4e1] text-[#7f1d1a]",
  unavailable: "border-border bg-muted text-muted-foreground",
};

/**
 * Always-visible price provenance: sample data can never read as official.
 */
export function ProvenanceBadge({
  bundle,
  forcedExample = false,
  manual = false,
  className,
}: {
  bundle: PriceBundle | null;
  forcedExample?: boolean;
  manual?: boolean;
  className?: string;
}) {
  const status = describeStatus(bundle);
  const badge = forcedExample
    ? { ...status, badge: "Example figures", detail: "Scenario uses illustrative figures — not official market prices.", tone: "example" }
    : manual
      ? { ...status, badge: "Manually edited", detail: "Manually edited prices — not official market observations.", tone: "unavailable" }
    : status;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Badge variant="outline" className={cn("gap-1.5 font-medium", toneClasses[badge.tone])}>
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 rounded-full",
            badge.tone === "live" && "bg-[#2f7a45]",
            badge.tone === "example" && "bg-[#e08a1e]",
            badge.tone === "cached" && "bg-[#1f5132]",
            (badge.tone === "stale" || badge.tone === "unavailable") && "bg-[#b3261e]",
          )}
        />
        {badge.badge}
      </Badge>
      <p className="text-xs text-muted-foreground" data-testid="provenance-detail">
        {badge.detail}
      </p>
    </div>
  );
}
