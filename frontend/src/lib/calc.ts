// Core comparison math for Mandi Saathi.
// Ported from dist/app.js so the prototype preserves the production formulas:
//   net = quantity × price − transport − other costs
// All functions are pure so they can be unit-tested without a DOM.

export type Lang = "en" | "hi" | "mr";

export interface MarketInput {
  name: string;
  price: number;
  transport: number;
  other: number;
}

export interface MarketResult extends MarketInput {
  gross: number;
  net: number;
}

/** Difference below this (in rupees) counts as a tie. */
export const TIE_EPSILON = 0.005;

const t = (lang: Lang, en: string, mr: string, hi: string) =>
  lang === "hi" ? hi : lang === "mr" ? mr : en;

export function money(n: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
}

export function say(n: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
}

export function calculate(
  quantity: number,
  a: MarketInput,
  b: MarketInput,
): [MarketResult, MarketResult] {
  return [a, b].map((m) => {
    const gross = quantity * m.price;
    return { ...m, gross, net: gross - m.transport - m.other };
  }) as [MarketResult, MarketResult];
}

export type VerdictKind = "tie" | "trap" | "opportunity";

export interface Verdict {
  kind: VerdictKind;
  winner: MarketResult | null;
  loser: MarketResult | null;
  /** Absolute difference in net proceeds. */
  delta: number;
  /** Percentage gain of the winner over the loser (0.0 when not computable). */
  pctVariance: string;
  /** Market with the higher entered price (may still lose on net). */
  hiPrice: MarketResult;
  loPrice: MarketResult;
}

export function verdict(a: MarketResult, b: MarketResult): Verdict {
  const delta = Math.abs(a.net - b.net);
  const tie = delta < TIE_EPSILON;
  const winner = a.net > b.net ? a : b;
  const loser = a.net > b.net ? b : a;
  const lowerNet = Math.min(a.net, b.net);
  const pctVariance =
    lowerNet > 0 ? ((delta / lowerNet) * 100).toFixed(1) : "0.0";
  const hiPrice = a.price >= b.price ? a : b;
  const loPrice = hiPrice === a ? b : a;
  const negativeTrap =
    hiPrice.price > loPrice.price && hiPrice.net < loPrice.net;
  const kind: VerdictKind = tie ? "tie" : negativeTrap ? "trap" : "opportunity";
  return {
    kind,
    winner: tie ? null : winner,
    loser: tie ? null : loser,
    delta,
    pctVariance,
    hiPrice,
    loPrice,
  };
}

/** Why one market wins, including the break-even quantity when costs differ. */export function explain(a: MarketInput, b: MarketInput, lang: Lang): string {
  if (a.price === b.price)
    return t(
      lang,
      "Both entered prices are equal; the cost difference determines this comparison.",
      "दोन्ही भरलेले भाव समान आहेत; खर्चातील फरक तुलना ठरवतो.",
      "दोनों भरे हुए भाव बराबर हैं; खर्च का अंतर तुलना तय करता है।",
    );
  const hi = a.price > b.price ? a : b;
  const lo = hi === a ? b : a;
  const priceGap = hi.price - lo.price;
  const costGap = hi.transport + hi.other - (lo.transport + lo.other);
  if (costGap <= 0)
    return t(
      lang,
      `${hi.name} has the higher price and no greater entered costs.`,
      `${hi.name} चा भाव जास्त आहे आणि भरलेला खर्च जास्त नाही.`,
      `${hi.name} का भाव ज़्यादा है और भरा हुआ खर्च ज़्यादा नहीं है।`,
    );
  const threshold = costGap / priceGap;
  const fmt = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(threshold);
  return t(
    lang,
    `${hi.name} offers ${money(priceGap)} more per quintal but has ${money(costGap)} more in entered costs. At these fixed costs, the estimates are equal at approximately ${fmt} quintals.`,
    `${hi.name} चा भाव प्रति क्विंटल ${money(priceGap)} जास्त आहे, पण भरलेला खर्च ${money(costGap)} जास्त आहे. हे खर्च स्थिर मानल्यास अंदाजे ${fmt} क्विंटलवर अंदाज समान आहेत.`,
    `${hi.name} का भाव प्रति क्विंटल ${money(priceGap)} ज़्यादा है, पर भरा हुआ खर्च ${money(costGap)} ज़्यादा है। इन खर्चों को स्थिर मानने पर लगभग ${fmt} क्विंटल पर दोनों अनुमान बराबर हैं।`,
  );
}

export interface FareBreakEven {
  priceGap: number;
  totalGain: number;
  maxFareB: number;
  never: boolean;
}

/** Highest total fare to market B that still leaves B at least as good as A. */
export function fareBreakEven(
  q: number,
  priceA: number,
  priceB: number,
  transportA: number,
  otherA: number,
  otherB: number,
): FareBreakEven {
  const priceGap = priceB - priceA;
  const maxFareB = transportA + q * priceGap + (otherA - otherB);
  return { priceGap, totalGain: q * priceGap, maxFareB, never: maxFareB < 0 };
}

export function fareNote(
  a: MarketInput,
  b: MarketInput,
  q: number,
  lang: Lang,
): string {
  const f = fareBreakEven(q, a.price, b.price, a.transport, a.other, b.other);
  if (f.never)
    return t(
      lang,
      `At the entered prices and other costs, no fare to ${b.name} — not even a free trip — would make it as good as ${a.name}.`,
      `भरलेल्या भाव व इतर खर्चांप्रमाणे, ${b.name}पर्यंत कोणतेही भाडे — मोफत प्रवासही — ${a.name}इतका चांगला सौदा करू शकत नाही.`,
      `भरे हुए भाव और दूसरे खर्चों के हिसाब से ${b.name} तक कोई भी भाड़ा — मुफ़्त यात्रा भी — ${a.name} जितना अच्छा सौदा नहीं बना सकता।`,
    );
  if (f.priceGap === 0)
    return t(
      lang,
      `Both entered prices are ${money(a.price)} per quintal. For the whole trip to ${b.name}, only fares up to ${money(f.maxFareB)} keep ${b.name} at least as good as ${a.name}; anything higher makes ${a.name} the better choice. Ask a local transport operator instead of assuming a fare.`,
      `दोन्ही भरलेले भाव ${money(a.price)} प्रति क्विंटल आहेत. ${b.name}चा पूर्ण प्रवास ${money(f.maxFareB)}हून कमी झाला तरी तो ${a.name}इतका चांगला आहे; जास्त झाल्यास ${a.name} निवडा. भाडे गृहीत न धरता स्थानिक वाहतुकदाराला विचारा.`,
      `दोनों भरे हुए भाव ${money(a.price)} प्रति क्विंटल हैं। ${b.name} की पूरी यात्रा पर ${money(f.maxFareB)} तक का खर्च होने पर भी ${b.name}, ${a.name} जितना अच्छा है; उससे ज़्यादा होने पर ${a.name} चुनें। भाड़ा मान न लें, स्थानीय वाहन चालक से पूछें।`,
    );
  if (f.priceGap > 0)
    return t(
      lang,
      `${b.name} pays ${money(f.priceGap)} more per quintal — ${money(f.totalGain)} more for this lot of ${q} quintals. If the fare to ${b.name} is unknown: with your other entered costs unchanged, the trip to ${b.name} can cost up to ${money(f.maxFareB)} in total and ${b.name} still won't do worse than ${a.name}. Above that, ${a.name} is the better choice. Ask a tempo or truck operator for a real fare instead of estimating.`,
      `${b.name} प्रति क्विंटल ${money(f.priceGap)} जास्त देत आहे — ${q} क्विंटलच्या मालावर एकूण ${money(f.totalGain)}. ${b.name}चे भाडे अजून ठाऊक नसल्यास: इतर भरलेले खर्च तसेच असतील, तर प्रवासाचा एकूण खर्च ${money(f.maxFareB)} पर्यंत झाला तरी ${b.name}, ${a.name}इतका वाईट सौदा नाही. त्याहून जास्त झाल्यास ${a.name} निवडा. भाडे अंदाजे न धरता तेथील टेम्पो किंवा ट्रकचालकाला विचारा.`,
      `${b.name} प्रति क्विंटल ${money(f.priceGap)} ज़्यादा दे रही है — ${q} क्विंटल के इस माल पर कुल ${money(f.totalGain)} ज़्यादा। अगर ${b.name} का भाड़ा अभी पता नहीं: दूसरे भरे खर्च वही रहने पर, ${b.name} की पूरी यात्रा पर ${money(f.maxFareB)} तक खर्च होने पर भी ${b.name}, ${a.name} से खराब नहीं रहेगी। उससे ज़्यादा होने पर ${a.name} बेहतर है। अंदाज़ा न लगाएँ, टेम्पो या ट्रक चालक से असली भाड़ा पूछें।`,
    );
  return t(
    lang,
    `${b.name} pays ${money(f.priceGap)} per quintal less. To stay at least as good as ${a.name}, the whole trip to ${b.name} must cost no more than ${money(f.maxFareB)} — cheaper than reaching ${a.name}. Ask a transport operator before assuming.`,
    `${b.name} प्रति क्विंटल ${money(f.priceGap)} कमी देत आहे. ${a.name}इतका चांगला सौदा राहण्यासाठी ${b.name}पर्यंतचा पूर्ण प्रवास ${money(f.maxFareB)}हून जास्त नसावा — हा खर्च ${a.name}पेक्षा कमी असावा लागेल. गृहीत न धरता वाहतुकदाराला विचारा.`,
    `${b.name} प्रति क्विंटल ${money(f.priceGap)} कमी दे रही है। ${a.name} जितना अच्छा रहने के लिए ${b.name} की पूरी यात्रा ${money(f.maxFareB)} से ज़्यादा खर्च नहीं होनी चाहिए — ${a.name} तक पहुँचने से कम। मानने से पहले वाहन चालक से पूछें।`,
  );
}

/** Plain-text verdict for speech synthesis. */
export function speechText(
  a: MarketResult,
  b: MarketResult,
  lang: Lang,
): string {
  const d = Math.abs(a.net - b.net);
  const tie = d < TIE_EPSILON;
  const win = a.net >= b.net ? a : b;
  if (lang === "hi")
    return `ढुलाई और दूसरे खर्च निकालने के बाद: ${a.name}, ${say(a.net)} रुपये। ${b.name}, ${say(b.net)} रुपये। ${tie ? "दोनों अनुमान बराबर हैं।" : `${win.name} इस माल पर लगभग ${say(d)} रुपये आगे है।`} ये अनुमान आपके भरे हुए भाव और खर्च पर आधारित हैं। यात्रा से पहले आज का भाव जाँचें।`;
  if (lang === "mr")
    return `वाहतूक व इतर खर्चानंतर: ${a.name}, ${say(a.net)} रुपये. ${b.name}, ${say(b.net)} रुपये. ${tie ? "दोन्ही अंदाज सारखे आहेत." : `${win.name} सुमारे ${say(d)} रुपयांनी पुढे आहे.`} हे तुम्ही भरलेल्या भावावर आधारित अंदाज आहेत. प्रवासापूर्वी आजचा भाव तपासा.`;
  return `After transport and other costs: ${a.name}, ${say(a.net)} rupees. ${b.name}, ${say(b.net)} rupees. ${tie ? "The two estimates are the same." : `${win.name} is ahead by about ${say(d)} rupees for this lot.`} These are estimates from the prices and costs you entered. Check today's price before travelling.`;
}

/** One-line verdict description (delta and percentage for the winner). */
export function verdictDescription(v: Verdict, lang: Lang): string {
  if (v.kind === "tie")
    return t(
      lang,
      "Compare other factors before choosing.",
      "निवड करण्यापूर्वी इतर बाबी तपासा.",
      "चुनने से पहले दूसरी बातें देखें।",
    );
  if (v.kind === "trap") {
    const loss = v.loPrice.net - v.hiPrice.net;
    return t(
      lang,
      `Higher price at ${v.hiPrice.name} is wiped out by transport costs (₹${money(loss).replace("₹", "")} less in your hand).`,
      `${v.hiPrice.name} येथील जास्त बाजारभाव वाहतूक खर्चामुळे संपला (−${money(loss)} निव्वळ तोटा).`,
      `${v.hiPrice.name} का ज़्यादा भाव ढुलाई खर्च से खत्म हो गया (−${money(loss)} शुद्ध नुकसान)।`,
    );
  }
  const w = v.winner!;
  return t(
    lang,
    `${w.name} leaves ${money(v.delta)} more in your hand after transport.`,
    `${w.name} वाहतुकीनंतर +${money(v.delta)} (+${v.pctVariance}%) जास्त निव्वळ रक्कम देते.`,
    `${w.name} ढुलाई के बाद +${money(v.delta)} (+${v.pctVariance}%) ज़्यादा शुद्ध रकम देता है।`,
  );
}

export interface ShareContext {
  quantity: number;
  /** Provenance line for the prices used (may be empty). */
  provenance?: string;
}

/** Shareable summary of the comparison (WhatsApp / clipboard). */
export function shareMessage(
  a: MarketResult,
  b: MarketResult,
  ctx: ShareContext,
  lang: Lang,
): string {
  const q = ctx.quantity;
  const delta = Math.abs(a.net - b.net);
  const tie = delta < TIE_EPSILON;
  const winner = a.net > b.net ? a : b;
  const lines: string[] = [];
  if (ctx.provenance) lines.push(ctx.provenance, "");
  if (lang === "hi") {
    lines.push("मंडी साथी — मेरी तुलना", "");
    lines.push(`${a.name}: मंडी भाव ${money(a.price)} प्रति क्विंटल चालू दर × ${q} क्विंटल`);
    lines.push(`बिक्री ${money(a.gross)} − ढुलाई / गाड़ी भाड़ा ${money(a.transport)} − पल्लेदारी व तुलाई ${money(a.other)} = मुनाफा / हाथ में आने वाली रकम ${money(a.net)}`);
    lines.push(`${b.name}: मंडी भाव ${money(b.price)} प्रति क्विंटल चालू दर × ${q} क्विंटल`);
    lines.push(`बिक्री ${money(b.gross)} − ढुलाई / गाड़ी भाड़ा ${money(b.transport)} − पल्लेदारी व तुलाई ${money(b.other)} = मुनाफा / हाथ में आने वाली रकम ${money(b.net)}`);
    lines.push("", tie ? "दोनों अनुमान बराबर हैं।" : `${winner.name} में लगभग ${money(delta)} ज़्यादा बचेगा।`);
    lines.push("यह सिर्फ़ अनुमान है, पक्की बोली नहीं। यात्रा से पहले आज का मंडी भाव और अपने खर्च जाँचें।");
    return lines.join("\n");
  }
  if (lang === "mr") {
    lines.push("मंडी साथी — माझी तुलना", "");
    lines.push(`${a.name}: बाजारभाव ${money(a.price)} प्रति क्विंटल × ${q} क्विंटल`);
    lines.push(`विक्री ${money(a.gross)} − वाहतूक ${money(a.transport)} − इतर खर्च ${money(a.other)} = भरलेल्या खर्चानंतर अंदाजित रक्कम ${money(a.net)}`);
    lines.push(`${b.name}: बाजारभाव ${money(b.price)} प्रति क्विंटल × ${q} क्विंटल`);
    lines.push(`विक्री ${money(b.gross)} − वाहतूक ${money(b.transport)} − इतर खर्च ${money(b.other)} = भरलेल्या खर्चानंतर अंदाजित रक्कम ${money(b.net)}`);
    lines.push("", tie ? "दोन्ही अंदाज समान आहेत." : `${winner.name} येथे सुमारे ${money(delta)} जास्त राहील.`);
    lines.push("हा फक्त अंदाज आहे, हमीभाव नाही. प्रवासापूर्वी आजचा बाजारभाव आणि तुमचा खर्च तपासा.");
    return lines.join("\n");
  }
  lines.push("Mandi Saathi — my comparison", "");
  lines.push(`${a.name}: mandi price ${money(a.price)} per quintal × ${q} quintals`);
  lines.push(`Sale ${money(a.gross)} − transport ${money(a.transport)} − other costs ${money(a.other)} = estimated take-home ${money(a.net)}`);
  lines.push(`${b.name}: mandi price ${money(b.price)} per quintal × ${q} quintals`);
  lines.push(`Sale ${money(b.gross)} − transport ${money(b.transport)} − other costs ${money(b.other)} = estimated take-home ${money(b.net)}`);
  lines.push("", tie ? "Both estimates are equal." : `${winner.name} leaves about ${money(delta)} more.`);
  lines.push("This is an estimate, not a guaranteed bid. Check today's mandi price and your costs before travelling.");
  return lines.join("\n");
}
