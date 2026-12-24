import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import type { PriceRecord } from "@/lib/data";
import { marketLabels } from "@/lib/marketLabels";
import { t, type Lang } from "@/lib/i18n";

export interface SideValues {
  name: string;
  price: string;
  transport: string;
  other: string;
}

interface MarketCardProps {
  side: "A" | "B";
  records: PriceRecord[];
  values: SideValues;
  onChange: (patch: Partial<SideValues>) => void;
  lang: Lang;
  disabled?: boolean;
}

/** Market A / Market B input panel: market picker, price, transport, other costs. */
export function MarketCard({ side, records, values, onChange, lang, disabled }: MarketCardProps) {
  const marketNames = marketLabels(records);
  const accent = side === "A" ? "bg-[#2f7a45]" : "bg-[#e08a1e]";
  const label = "font-mono text-[11px]! font-medium uppercase tracking-[0.12em] text-[#55654f]";

  return (
    <section
      aria-label={t(side === "A" ? "marketA" : "marketB", lang)}
      className="sheet relative overflow-hidden p-4 sm:p-6"
    >
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 ${accent}`} />

      <div className="mb-5 flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`flex size-7 items-center justify-center rounded-[4px] text-xs font-semibold ${
            side === "A" ? "bg-[#2f7a45] text-[#fbf8ef]" : "bg-[#e08a1e] text-[#2b1a04]"
          }`}
        >
          {side}
        </span>
        <h3 className="font-editorial text-xl font-semibold tracking-tight">
          {t(side === "A" ? "marketA" : "marketB", lang)}
        </h3>
      </div>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`market-${side}`} className={label}>{t("marketGeneric", lang)}</FieldLabel>
          <Combobox items={marketNames} value={values.name || null} disabled={disabled || !records.length}
            onValueChange={(v) => {
              const name = (v as string) ?? "";
              const rec = records[marketNames.indexOf(name)];
              onChange(rec ? { name, price: String(rec.modal_price) } : { name });
            }}>
            <ComboboxInput
              id={`market-${side}`}
              placeholder={records.length ? "Select a market" : t("noPrices", lang)}
              showClear
              className="h-11!"
            />
            <ComboboxContent>
              <ComboboxEmpty>{t("noPrices", lang)}</ComboboxEmpty>
              <ComboboxList>
                {(item: string) => {
                  const rec = records[marketNames.indexOf(item)];
                  return (
                    <ComboboxItem key={item} value={item}>
                      <span className="flex-1 truncate">{item}</span>
                      {rec && (
                        <span className="figure shrink-0 text-xs text-muted-foreground">
                          ₹{rec.modal_price.toLocaleString("en-IN")}
                        </span>
                      )}
                    </ComboboxItem>
                  );
                }}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          <FieldDescription>
            {records.length
              ? `${records.length} ${t("marketsSorted", lang)}`
              : t("manualPrices", lang)}
          </FieldDescription>
        </Field>

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3">
          <Field>
            <FieldLabel htmlFor={`price-${side}`} className={label}>{t("priceLabel", lang)}</FieldLabel>
            <Input
              id={`price-${side}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="figure h-11!"
              value={values.price}
              onChange={(e) => onChange({ price: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`transport-${side}`} className={label}>{t("transportLabel", lang)}</FieldLabel>
            <Input
              id={`transport-${side}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="figure h-11!"
              value={values.transport}
              onChange={(e) => onChange({ transport: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`other-${side}`} className={label}>{t("otherLabel", lang)}</FieldLabel>
            <Input
              id={`other-${side}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="figure h-11!"
              value={values.other}
              onChange={(e) => onChange({ other: e.target.value })}
            />
          </Field>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {lang === "hi"
            ? "अनुमानित (लगभग): किराया ₹300–₹3,500 · अन्य खर्च ₹50–₹500 (भार व दूरी अनुसार अलग)।"
            : lang === "mr"
              ? "अंदाजे: वाहतूक ₹300–₹3,500 · इतर खर्च ₹50–₹500 (अंतर व वजनानुसार बदलते)."
              : "Approx. example: Transport ₹300–₹3,500 · Other costs ₹50–₹500 (varies by distance & load)."}
        </p>
      </FieldGroup>
    </section>
  );
}
