import { useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig, motion, type Variants } from "framer-motion";
import { Toaster } from "@/components/ui/sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TriangleAlertIcon } from "lucide-react";

import { DecisionToolsPanel } from "@/components/DecisionToolsPanel";
import { SearchSelect } from "@/components/SearchSelect";
import { MarketCard, type SideValues } from "@/components/MarketCard";
import { ProvenanceBadge } from "@/components/ProvenanceBadge";
import { ResultsPanel } from "@/components/ResultsPanel";
import { calculate, type Lang, type MarketInput, type MarketResult } from "@/lib/calc";
import {
  DEFAULT_REGION,
  SAMPLE_CROPS,
  SAMPLE_DISTRICTS,
  SAMPLE_STATES,
  loadPrices,
  type PriceBundle,
} from "@/lib/data";
import { LANGS, t } from "@/lib/i18n";
import { marketLabels } from "@/lib/marketLabels";

const DEFAULT_A: SideValues = { name: "APMC Lasalgaon", price: "3900", transport: "400", other: "0" };
const DEFAULT_B: SideValues = { name: "APMC Pimpalgaon Baswant", price: "4400", transport: "3200", other: "0" };

/** Example scenarios ported from dist/app.js — illustrative, never official. */
const SCENARIOS = {
  trap: { qty: "5", transportA: "400", transportB: "3200" },
  scale: { qty: "25", transportA: "400", transportB: "3200" },
  pool: { qty: "5", transportA: "160", transportB: "1280" },
} as const;
type ScenarioKey = keyof typeof SCENARIOS;

const num = (v: string): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const toInput = (s: SideValues): MarketInput => ({
  name: s.name.trim(),
  price: num(s.price),
  transport: num(s.transport),
  other: num(s.other),
});

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* Hero entrance — one staggered rise, honoured by MotionConfig reducedMotion="user". */
const heroGroup: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.12 } },
};
const heroItem: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } },
};

/** Segmented-control pill that slides between options (language, quantity). */
function SegmentPill({ id }: { id: string }) {
  return (
    <motion.span
      layoutId={id}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[#fffdf7] shadow-[0_1px_2px_rgb(22_48_31/0.12)] ring-1 ring-[#16301f]/10"
      transition={{ type: "spring", stiffness: 480, damping: 42 }}
    />
  );
}

/**
 * Full-bleed crossroad hero. The artwork's own paper is the page ground, so
 * the headline sits on clean paper with full contrast — no scrim over the
 * illustration, which keeps both roads, the farmer and both markets in frame.
 */
function CrossroadHero({
  lang,
}: {
  lang: Lang;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-[#f3efe4]">
      <div className="grid grid-cols-1 lg:grid-cols-2">
        {/* Artwork cell: full quality, right-weighted crop. */}
        <div className="relative order-1 aspect-[3/2] lg:order-2 lg:aspect-auto">
          <motion.img
            src="/hero-illustration.jpg"
            alt="Indian farmer at a Y-shaped crossroad choosing between a nearby mandi shed and a farther highway market"
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover object-[78%_50%]"
          />
          {/* Feather the artwork's paper into the page paper at the seam. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-20 bg-gradient-to-r from-[#f3efe4] via-[#f3efe4]/70 to-transparent lg:block"
          />
        </div>

        <motion.div
          variants={heroGroup}
          initial="hidden"
          animate="show"
          className="order-2 flex flex-col justify-center px-4 pt-9 pb-12 sm:px-6 lg:order-1 lg:py-24 lg:pr-10 lg:pl-[max(1.5rem,calc((100vw_-_1152px)/2_+_1.5rem))]"
        >
          <motion.h1
            variants={heroItem}
            className="font-editorial max-w-[32rem] text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] font-semibold text-[#16301f]"
          >
            {t("heroQuestion", lang)}
          </motion.h1>
          <motion.p
            variants={heroItem}
            className="mt-5 max-w-[38ch] text-base leading-relaxed text-[#3f4d40] sm:text-[1.0625rem]"
          >
            {lang === "hi"
              ? "किराया और खर्च घटाने के बाद हाथ में क्या बचता है, तुलना करें।"
              : lang === "mr"
                ? "वाहतूक आणि खर्च वजा केल्यावर हातात काय उरते, ते तपासा."
                : "See what actually stays after transport and charges."}
          </motion.p>
          <motion.div variants={heroItem} className="mt-8">
            <a
              href="#step-1"
              className="press-btn inline-flex min-h-12 items-center justify-center rounded-lg bg-[#16301f] px-7 text-sm font-semibold tracking-wide text-[#f6f2ea] transition-colors hover:bg-[#265432]"
            >
              Compare two mandis ↓
            </a>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [crop, setCrop] = useState<string>("");
  const [stateName, setStateName] = useState<string>("");
  const [district, setDistrict] = useState<string>("");
  const [cropOptions, setCropOptions] = useState<string[]>([]);
  const [cropsLoading, setCropsLoading] = useState(true);
  const [stateOptions, setStateOptions] = useState<string[]>([...SAMPLE_STATES]);

  const [bundle, setBundle] = useState<PriceBundle | null>(null);
  const [loading, setLoading] = useState(false);

  const [a, setA] = useState<SideValues>(DEFAULT_A);
  const [b, setB] = useState<SideValues>(DEFAULT_B);
  const [quantity, setQuantity] = useState("5");
  const [scenario, setScenario] = useState<ScenarioKey | null>(null);
  const [touched, setTouched] = useState(false);

  const [result, setResult] = useState<[MarketResult, MarketResult] | null>(null);
  const [resultQty, setResultQty] = useState(5);

  const resultsRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Fetch live crop directory (200+ commodities) when backend proxy is running.
  useEffect(() => {
    let cancelled = false;
    setCropsLoading(true);
    fetch("/api/commodities")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.commodities) ? data.commodities : [];
        setCropOptions(list.length > 0 ? list : [...SAMPLE_CROPS]);
      })
      .catch(() => {
        // Offline / no proxy — fall back to SAMPLE_CROPS cleanly.
        if (!cancelled) setCropOptions([...SAMPLE_CROPS]);
      })
      .finally(() => {
        if (!cancelled) setCropsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch live reporting states for the selected crop when backend proxy is running.
  useEffect(() => {
    let cancelled = false;
    if (!crop.trim()) return;
    fetch(`/api/states?commodity=${encodeURIComponent(crop.trim())}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data.states) ? data.states : [];
        if (list.length > 0) setStateOptions(list);
      })
      .catch(() => {
        // Offline / no proxy — keep SAMPLE_STATES fallback cleanly.
      });
    return () => {
      cancelled = true;
    };
  }, [crop]);

  // Load prices whenever the crop/state/district selection changes.
  useEffect(() => {
    if (!crop.trim() || !stateName.trim()) {
      setLoading(false);
      setBundle(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setBundle(null);
    loadPrices(crop, { state: stateName, district: district || "All" }).then((next) => {
      if (cancelled) return;
      const sorted = [...next.records].sort((x, y) => x.modal_price - y.modal_price);
      const withOrder = { ...next, records: sorted };
      setBundle(withOrder);
      setLoading(false);
      if (sorted.length) {
        const first = sorted[0];
        const second = sorted[1] ?? first;
        const labels = marketLabels(sorted);
        setA((prev) => ({ ...prev, name: labels[0], price: String(first.modal_price) }));
        setB((prev) => ({ ...prev, name: labels[sorted.length > 1 ? 1 : 0], price: String(second.modal_price) }));
      }
      setScenario(null);
      setResult(null);
    });
    return () => {
      cancelled = true;
    };
  }, [crop, stateName, district]);

  const records = bundle?.records ?? [];
  const recordLabels = marketLabels(records);
  const hasManualPrice = records.length > 0 && [a, b].some((side) =>
    !records.some((record, index) => recordLabels[index] === side.name && Number(side.price) === Number(record.modal_price)),
  );
  const districtOptions = useMemo(() => {
    const set = new Set<string>(["All"]);
    for (const d of SAMPLE_DISTRICTS[stateName] ?? []) set.add(d);
    for (const r of records) {
      if (r.district?.trim()) set.add(r.district.trim());
    }
    return [...set];
  }, [records, stateName]);
  const quantityNum = num(quantity);
  const invalidQuantity = touched && quantityNum <= 0;
  const invalidNames = touched && (!a.name.trim() || !b.name.trim());

  const provenanceLine = useMemo(() => {
    if (!bundle) return "";
    if (scenario) return "Example scenario figures — not official market prices.";
    if (hasManualPrice) return "Manually edited prices — not official market observations.";
    if (bundle.data_status === "demo") return "Sample data — illustrative, not official market observations.";
    if (bundle.data_status === "cached") return "Saved official observations from this device.";
    if (bundle.data_status === "stale") return "Outdated official observations — verify before travel.";
    if (bundle.data_status === "live") return "Official observations via data.gov.in.";
    return "Manually entered prices.";
  }, [bundle, scenario, hasManualPrice]);

  const invalidate = () => {
    setResult(null);
    setScenario(null);
  };

  const compare = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (quantityNum <= 0 || !a.name.trim() || !b.name.trim()) return;
    const pair = calculate(quantityNum, toInput(a), toInput(b));
    setResult(pair);
    setResultQty(quantityNum);
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
      headingRef.current?.focus();
    });
  };

  const applyScenario = (key: ScenarioKey) => {
    const preset = SCENARIOS[key];
    setCrop("Onion");
    setStateName(DEFAULT_REGION.state);
    setDistrict(DEFAULT_REGION.district);
    setQuantity(preset.qty);
    setA({ name: "APMC Lasalgaon", price: "3900", transport: preset.transportA, other: "0" });
    setB({ name: "APMC Pimpalgaon Baswant", price: "4400", transport: preset.transportB, other: "0" });
    setScenario(key);
    setTouched(false);
    const pair = calculate(
      num(preset.qty),
      { name: "APMC Lasalgaon", price: 3900, transport: num(preset.transportA), other: 0 },
      { name: "APMC Pimpalgaon Baswant", price: 4400, transport: num(preset.transportB), other: 0 },
    );
    setResult(pair);
    setResultQty(num(preset.qty));
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
      headingRef.current?.focus();
    });
  };

  const reset = () => {
    setCrop("Onion");
    setStateName(DEFAULT_REGION.state);
    setDistrict(DEFAULT_REGION.district);
    setA(DEFAULT_A);
    setB(DEFAULT_B);
    setQuantity("5");
    setScenario(null);
    setTouched(false);
    setResult(null);
  };

  const stepHeading = "mb-4 flex items-center gap-3 rounded-xl bg-[#16301f] px-4 py-3 text-[#f6f2ea]";
  const stepTitle = "font-editorial text-2xl font-semibold tracking-tight text-[#f6f2ea] sm:text-[1.75rem]";
  const stepChip = "eyebrow figure rounded-[4px] bg-[#e08a1e] px-2 py-1.5 text-[#2b1a04]";
  const stepRule = "hidden h-px flex-1 bg-[#f6f2ea]/20 sm:block";
  const fieldLabel = "font-mono text-[11px]! font-medium uppercase tracking-[0.12em] text-[#55654f]";

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh">
        <Toaster position="top-center" richColors />

        <header className="border-b border-[#b96e11] bg-[#E08A1E] text-[#16301F]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-9 items-center justify-center rounded-lg bg-[#16301F] text-base font-bold text-[#f6e2bd]"
              >
                मं
              </span>
              <div className="leading-tight">
                <p className="font-editorial text-lg font-semibold tracking-tight text-[#16301F]">Mandi Saathi</p>
                <p className="hidden text-xs text-[#2b1a04]/85 sm:block">{t("tagline", lang)}</p>
              </div>
            </div>
            <ToggleGroup
              size="sm"
              spacing={1}
              value={[lang]}
              onValueChange={(v) => {
                const next = v.filter((x) => x !== lang);
                if (next.length) setLang(next[next.length - 1] as Lang);
              }}
              aria-label="Language"
              className="rounded-lg bg-[#16301F]/12 p-1 text-[#16301F]"
            >
              {LANGS.map((l) => (
                <ToggleGroupItem key={l.code} value={l.code} className="relative min-h-11 px-3 text-[#081a0e]">
                  {lang === l.code && <SegmentPill id="lang-segment" />}
                  <span className="relative">{l.label}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </header>

        <CrossroadHero lang={lang} />

        <main className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-10 sm:px-6 sm:py-14">
          <form onSubmit={compare} noValidate className="flex flex-col gap-12">
            {/* Step 1 — crop & state */}
            <section aria-labelledby="step-1" className="flex flex-col">
              <h2 id="step-1" className={stepHeading}>
                <span className={stepChip} aria-hidden="true">01</span>
                <span className={stepTitle}>{t("step1", lang)}</span>
                <span aria-hidden="true" className={stepRule} />
              </h2>
              <div className="sheet p-4 sm:p-6">
                <FieldGroup className="min-[560px]:flex-row min-[560px]:flex-wrap min-[560px]:gap-5">
                  <Field className="min-[560px]:flex-1 min-[560px]:min-w-44">
                    <FieldLabel htmlFor="crop" className={fieldLabel}>{t("crop", lang)}</FieldLabel>
                    <SearchSelect
                      id="crop"
                      value={crop}
                      options={cropOptions}
                      onChange={setCrop}
                      placeholder={cropsLoading ? "Loading live crops..." : "Select crop"}
                    />
                  </Field>
                  <Field className="min-[560px]:flex-1 min-[560px]:min-w-44">
                    <FieldLabel htmlFor="state" className={fieldLabel}>{t("state", lang)}</FieldLabel>
                    <SearchSelect
                      id="state"
                      value={stateName}
                      options={stateOptions}
                      onChange={setStateName}
                      placeholder="Select state"
                    />
                  </Field>
                  <Field className="min-[560px]:flex-1 min-[560px]:min-w-44">
                    <FieldLabel htmlFor="district" className={fieldLabel}>{t("district", lang)}</FieldLabel>
                    <SearchSelect
                      id="district"
                      value={district}
                      options={districtOptions}
                      onChange={setDistrict}
                      placeholder="Select district"
                    />
                  </Field>
                </FieldGroup>
                <FieldDescription className="mt-4">
                  {lang === "en"
                    ? "Prices load automatically when the selection changes. With no live backend configured, the prototype uses labelled sample data."
                    : "निवड बदलल्यावर भाव आपोआप लोड होतात. लाइव्ह बॅकएंड सेट नसल्यास प्रोटोटाइप लेबल केलेल्या नमुना डेटावर चालतो."}
                </FieldDescription>
              </div>
            </section>

            {/* Step 2 — markets, quantity, costs */}
            <section aria-labelledby="step-2" className="flex flex-col">
              <h2 id="step-2" className={stepHeading}>
                <span className={stepChip} aria-hidden="true">02</span>
                <span className={stepTitle}>{t("step2", lang)}</span>
                <span aria-hidden="true" className={stepRule} />
              </h2>

              <div className="mb-4 flex flex-col gap-3">
                {!loading && <ProvenanceBadge bundle={bundle} forcedExample={!!scenario} manual={hasManualPrice} />}
                {loading && (
                  <div className="flex items-center gap-3 text-sm text-[#55654f]" role="status">
                    <Skeleton className="h-5 w-40" />
                    <span>{t("loading", lang)}</span>
                  </div>
                )}
                {!loading && bundle && bundle.data_status === "unavailable" && (
                  <Alert variant="destructive">
                    <TriangleAlertIcon />
                    <AlertTitle>{t("loadFailed", lang)}</AlertTitle>
                    <AlertDescription>{t("noPrices", lang)}</AlertDescription>
                  </Alert>
                )}
              </div>

              {/* Quick example scenarios */}
              <div className="mb-5 flex flex-col gap-3 rounded-lg border border-[#16301f]/12 bg-[#efe6d1]/70 px-4 py-4 min-[560px]:flex-row min-[560px]:items-center min-[560px]:justify-between">
                <div className="min-w-0">
                  <p className="eyebrow text-[#55654f]">{t("scenarios", lang)}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4a2c06]">{t("scenarioNote", lang)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["trap", "scenarioTrap"],
                      ["scale", "scenarioScale"],
                      ["pool", "scenarioPool"],
                    ] as [ScenarioKey, string][]
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      variant={scenario === key ? "default" : "outline"}
                      size="sm"
                      className="min-h-11 px-4"
                      aria-pressed={scenario === key}
                      onClick={() => applyScenario(key)}
                    >
                      {t(label, lang)}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 min-[680px]:grid-cols-2">
                <MarketCard side="A" records={records} values={a} lang={lang}
                  onChange={(patch) => { setA((p) => ({ ...p, ...patch })); invalidate(); }} />
                <MarketCard side="B" records={records} values={b} lang={lang}
                  onChange={(patch) => { setB((p) => ({ ...p, ...patch })); invalidate(); }} />
              </div>

              <div className="sheet mt-5 p-4 sm:p-6">
                <FieldGroup>
                  <div className="flex flex-col gap-4 min-[560px]:flex-row min-[560px]:items-end">
                    <Field className="min-w-40">
                      <FieldLabel htmlFor="quantity" className={fieldLabel}>{t("quantityLabel", lang)}</FieldLabel>
                      <Input
                        id="quantity"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        className={`figure h-11! ${invalidQuantity ? "aria-invalid:border-destructive" : ""}`}
                        value={quantity}
                        aria-invalid={invalidQuantity || undefined}
                        onChange={(e) => { setQuantity(e.target.value); invalidate(); }}
                        onBlur={() => setTouched(true)}
                      />
                      <FieldDescription>{t("quantityHelp", lang)}</FieldDescription>
                      {invalidQuantity && <FieldError>{lang === "en" ? "Enter a quantity greater than zero." : "शून्य से ज़्यादा मात्रा भरें।"}</FieldError>}
                    </Field>
                    <Field>
                      <FieldLabel className={fieldLabel}>{t("quantityChips", lang)}</FieldLabel>
                      <ToggleGroup
                        spacing={1}
                        value={[quantity]}
                        onValueChange={(v) => {
                          const next = v.filter((x) => x !== quantity);
                          if (next.length) {
                            setQuantity(next[next.length - 1]);
                            invalidate();
                          }
                        }}
                        aria-label={t("quantityChips", lang)}
                        className="rounded-lg bg-[#efe6d1] p-1"
                      >
                        {["5", "10", "25", "50"].map((q) => (
                          <ToggleGroupItem key={q} value={q} className="figure relative min-h-11 px-4">
                            {quantity === q && <SegmentPill id="qty-segment" />}
                            <span className="relative">{q}</span>
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                    </Field>
                  </div>
                </FieldGroup>
                {invalidNames && (
                  <p className="mt-3 text-sm text-destructive" role="alert">
                    {lang === "en" ? "Both markets need a name before comparing." : "तुलनेपूर्वी दोन्ही बाजारांचे नाव भरा."}
                  </p>
                )}
              </div>
            </section>

            {/* Step 3 — compare */}
            <section aria-labelledby="step-3" className="flex flex-col">
              <div className="flex flex-col gap-4 rounded-lg bg-[#16301f] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <h2 id="step-3" className="flex items-center gap-3">
                  <span
                    className="eyebrow figure rounded-[4px] bg-[#e08a1e] px-2 py-1.5 text-[#2b1a04]"
                    aria-hidden="true"
                  >
                    03
                  </span>
                  <span className="font-editorial text-2xl font-semibold tracking-tight text-[#f6f2ea] sm:text-[1.75rem]">
                    {t("step3", lang)}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" size="lg" className="min-h-12 bg-[#e08a1e]! px-8 text-base font-semibold text-[#2b1a04] hover:bg-[#f0a13a]!">
                    {t("compare", lang)}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className="min-h-11 text-[#f6f2ea] hover:bg-[#f6f2ea]/10 hover:text-[#f6f2ea]"
                    onClick={reset}
                  >
                    {t("reset", lang)}
                  </Button>
                </div>
              </div>
            </section>
          </form>

          {/* Results */}
          {result && (
            <section ref={resultsRef} aria-labelledby="results-heading" className="scroll-mt-6 flex flex-col gap-5">
              <h2
                id="results-heading"
                ref={headingRef}
                tabIndex={-1}
                className="flex items-center gap-3 font-editorial text-2xl font-semibold tracking-tight outline-none sm:text-[1.75rem]"
              >
                {t("resultsTitle", lang)}
                <span aria-hidden="true" className={stepRule} />
              </h2>
              <ResultsPanel pair={result} quantity={resultQty} lang={lang} provenanceLine={provenanceLine} />
              <DecisionToolsPanel
                crop={crop}
                qty={resultQty}
                marketA={result[0].name}
                priceA={result[0].price}
                marketB={result[1].name}
                priceB={result[1].price}
                fixedA={result[0].transport + result[0].other}
                fixedB={result[1].transport + result[1].other}
                netA={result[0].net}
                netB={result[1].net}
                provenance={scenario ? "demo" : hasManualPrice ? "unavailable" : bundle?.data_status ?? "unavailable"}
                lang={lang}
              />
            </section>
          )}
        </main>

        <footer className="border-t border-[#b96e11] bg-[#E08A1E] text-[#16301F]">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#16301F]">
              <span className="font-semibold">Made by Yug Shah</span>
              <a
                href="https://github.com/Yug-Shah17"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#16301F]/40 underline-offset-4 hover:text-[#2b1a04]"
              >
                GitHub
              </a>
              <a
                href="https://www.linkedin.com/in/yug-shah-lnkdn/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#16301F]/40 underline-offset-4 hover:text-[#2b1a04]"
              >
                LinkedIn
              </a>
              <span className="text-xs text-[#2b1a04]">Data: Agmarknet / data.gov.in</span>
            </div>
            <p className="max-w-[56ch] text-xs leading-relaxed text-[#2b1a04]/85">{t("disclaimer", lang)}</p>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
