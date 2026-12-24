import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import {
  ChevronDownIcon,
  CopyIcon,
  Share2Icon,
  Volume2Icon,
} from "lucide-react";
import {
  explain,
  fareNote,
  money,
  shareMessage,
  verdict,
  verdictDescription,
  type Lang,
  type MarketResult,
} from "@/lib/calc";
import { t } from "@/lib/i18n";

interface ResultsPanelProps {
  pair: [MarketResult, MarketResult];
  quantity: number;
  lang: Lang;
  provenanceLine: string;
}

function Ledger({ m, isWinner, lang }: { m: MarketResult; isWinner: boolean; lang: Lang }) {
  const freightPct = m.gross > 0 ? ((m.transport / m.gross) * 100).toFixed(1) : "0.0";
  return (
    <Card className={isWinner ? "border-[#2f7a45] ring-1 ring-[#2f7a45]/40" : ""}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="font-editorial text-lg">{m.name}</CardTitle>
          {isWinner && (
            <Badge variant="outline" className="border-[#2f7a45]/50 bg-[#dcf0e2] text-[#14432a]">
              {t("winnerBadge", lang)}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs">{t("priceBreakdownTitle", lang)}</TableHead>
              <TableHead className="text-right text-xs">{lang === "en" ? "Amount" : "रकम"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableCell>{t("ledgerGross", lang)}</TableCell>
              <TableCell className="figure text-right">{money(m.gross)}</TableCell>
            </TableRow>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableCell className="text-muted-foreground">
                {t("ledgerFreight", lang)} <span className="figure text-xs">({freightPct}%)</span>
              </TableCell>
              <TableCell className="figure text-right text-destructive">−{money(m.transport)}</TableCell>
            </TableRow>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableCell className="text-muted-foreground">{t("ledgerOther", lang)}</TableCell>
              <TableCell className="figure text-right text-destructive">−{money(m.other)}</TableCell>
            </TableRow>
            <TableRow className="hover:bg-transparent">
              <TableCell className="font-semibold">{t("ledgerNet", lang)}</TableCell>
              <TableCell
                className={`figure text-right font-semibold ${m.net < 0 ? "text-destructive" : "text-[#14432a]"}`}
              >
                {money(m.net)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Verdict banner, per-market ledgers, comparison meter, explanations and sharing. */
export function ResultsPanel({ pair, quantity, lang, provenanceLine }: ResultsPanelProps) {
  const [a, b] = pair;
  const v = verdict(a, b);
  const maxNet = Math.max(a.net, b.net, 1);
  const minNet = Math.min(a.net, b.net, 0);
  const span = maxNet - minNet || 1;
  const width = (n: number) => `${Math.max(4, Math.round(((n - minNet) / span) * 100))}%`;

  const shareText = () => shareMessage(a, b, { quantity, provenance: provenanceLine }, lang);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText());
      toast(t("copied", lang));
    } catch {
      toast(lang === "en" ? "Couldn't copy — select and copy manually." : "कॉपी हो नहीं सका — स्वयं कॉपी करें।");
    }
  };

  const speak = async () => {
    if (typeof window === "undefined") return;
    const diff = Math.round(Math.abs(a.net - b.net));
    const winner = a.net >= b.net ? a : b;
    const shortLine =
      v.kind === "tie"
        ? lang === "hi"
          ? "दोनों मंडी बराबर हैं।"
          : lang === "mr"
            ? "दोन्ही बाजार समान आहेत."
            : "Both markets give the same net amount."
        : lang === "hi"
          ? `${winner.name} ${diff} रुपये से बेहतर है।`
          : lang === "mr"
            ? `${winner.name} ${diff} रुपयांनी चांगले आहे.`
            : `${winner.name} is better by ${diff} rupees.`;

    if ("speechSynthesis" in window) window.speechSynthesis.cancel();

    // Attempt 1: High-fidelity natural audio stream from /api/tts (same as original voice-verdict.js).
    try {
      const res = await fetch(
        `/api/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(shortLine)}`,
      );
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.onended = () => URL.revokeObjectURL(url);
          audio.onerror = () => URL.revokeObjectURL(url);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall through to browser speechSynthesis cleanly.
    }

    // Fallback: browser speech synthesis if /api/tts is unavailable.
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(shortLine);
    u.lang = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
  };

  const shareWhatsApp = () => {
    window.open(
      "https://api.whatsapp.com/send?text=" + encodeURIComponent(shareText()),
      "_blank",
      "noopener,noreferrer",
    );
  };

  const alertTone =
    v.kind === "tie"
      ? "border-[#1f5132]/30 border-l-[3px] bg-[#e7eee8] text-[#16301f] [&>svg]:text-[#1f5132]"
      : v.kind === "trap"
        ? "border-[#b3261e]/40 border-l-[3px] bg-[#fbe4e1] text-[#7f1d1a] [&>svg]:text-[#b3261e]"
        : "border-[#2f7a45]/40 border-l-[3px] bg-[#dcf0e2] text-[#14432a] [&>svg]:text-[#2f7a45]";

  return (
    <div className="flex flex-col gap-5" data-testid="results">
      <Alert role="status" className={`${alertTone} rounded-lg px-5! py-4!`}>
        <div className="flex w-full flex-wrap items-baseline justify-between gap-3">
          <div>
            <AlertTitle className="font-editorial text-xl leading-snug tracking-tight sm:text-2xl">
              {v.kind === "tie"
                ? t("verdictTieTitle", lang)
                : v.kind === "trap"
                  ? t("verdictTrapTitle", lang)
                  : t("verdictOpportunityTitle", lang)}
            </AlertTitle>
            <AlertDescription className="text-sm">{verdictDescription(v, lang)}</AlertDescription>
          </div>
          {v.kind !== "tie" && (
            <div className="font-mono text-3xl font-bold tracking-tight sm:text-4xl">
              +{money(v.delta).replace(".00", "")}
            </div>
          )}
        </div>
      </Alert>

      {/* Head-to-head meter: identical bar lengths when the estimate is a tie. */}
      <div className="sheet flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">{t("ledgerNet", lang)}</span>
          <span className="figure text-xs text-muted-foreground">
            {lang === "en" ? `for ${quantity} quintals` : `${quantity} क्विंटलसाठी`}
          </span>
        </div>
        {[a, b].map((m) => {
          const isWinner = v.kind !== "tie" && m === v.winner;
          return (
            <div key={m.name + m.net} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{m.name}</span>
                <span className={`figure font-semibold ${m.net < 0 ? "text-destructive" : ""}`}>
                  {money(m.net)} {isWinner && <span aria-hidden="true">✓</span>}
                </span>
              </div>
              <div
                className="h-3 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`${m.name}: ${money(m.net)}`}
              >
                <div
                  className={`h-full rounded-full ${v.kind === "tie" ? "bg-[#1f5132]" : isWinner ? "bg-[#2f7a45]" : "bg-[#e08a1e]"}`}
                  style={{ width: width(m.net) }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 min-[680px]:grid-cols-2">
        <Ledger m={a} isWinner={v.kind !== "tie" && a === v.winner} lang={lang} />
        <Ledger m={b} isWinner={v.kind !== "tie" && b === v.winner} lang={lang} />
      </div>

      <Collapsible defaultOpen={false} className="sheet overflow-hidden">
        <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-left text-sm font-medium hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:px-5">
          {t("explainTitle", lang)} · {t("fareHelpTitle", lang)}
          <ChevronDownIcon className="size-4 shrink-0 transition-transform [[aria-expanded=true]>&]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 px-4 pt-1 pb-4 sm:px-5">
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("explainTitle", lang)}
            </p>
            <p className="text-sm leading-relaxed">{explain(a, b, lang)}</p>
          </div>
          <Separator />
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("fareHelpTitle", lang)}
            </p>
            <p className="text-sm leading-relaxed">{fareNote(a, b, quantity, lang)}</p>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="min-h-11" onClick={shareWhatsApp}>
          <Share2Icon data-icon="inline-start" />
          {t("share", lang)}
        </Button>
        <Button size="lg" variant="outline" className="min-h-11" onClick={copy}>
          <CopyIcon data-icon="inline-start" />
          {t("copy", lang)}
        </Button>
        <Button size="lg" variant="outline" className="min-h-11" onClick={speak}>
          <Volume2Icon data-icon="inline-start" />
          {t("speak", lang)}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">{t("disclaimer", lang)}</p>
    </div>
  );
}
