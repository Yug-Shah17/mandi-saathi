import type { PriceRecord } from "@/lib/data";

/** Give each observation a distinct picker label, including same-name markets. */
export function marketLabels(records: PriceRecord[]): string[] {
  const counts = new Map<string, number>();
  for (const record of records) counts.set(record.market, (counts.get(record.market) ?? 0) + 1);
  const used = new Map<string, number>();
  return records.map((record) => {
    const detail = [record.district, record.variety, record.grade, record.arrival_date,
      `₹${record.modal_price}`].filter(Boolean).join(" · ");
    const label = (counts.get(record.market) ?? 0) > 1 ? `${record.market} — ${detail}` : record.market;
    const occurrence = (used.get(label) ?? 0) + 1;
    used.set(label, occurrence);
    return occurrence > 1 ? `${label} (${occurrence})` : label;
  });
}
