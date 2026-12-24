// UI strings for the comparison prototype in English, Hindi and Marathi.
// Result-stage messages (verdict, explanation, fare helper, share text) are
// translated in lib/calc.ts alongside the math they describe.

import type { Lang } from "@/lib/calc";

export type { Lang };

export const LANGS: { code: Lang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "mr", label: "मराठी" },
];

type Dict = Record<string, [en: string, mr: string, hi: string]>;

const strings: Dict = {
  tagline: [
    "Compare two mandis before you travel.",
    "प्रवासापूर्वी दोन मंडींची तुलना करा.",
    "यात्रा से पहले दो मंडियों की तुलना करें।",
  ],
  heroQuestion: [
    "Which mandi leaves more in your pocket?",
    "कोणती मंडी तुमच्या खिशात जास्त शिल्लक ठेवते?",
    "कौन सी मंडी आपकी जेब में ज़्यादा बचाती है?",
  ],
  heroSub: [
    "Enter the price you were offered and your travel costs. We show what actually stays with you — after transport and other charges.",
    "तुम्हाला मिळालेला भाव आणि प्रवासाचे खर्च भरा. वाहतूक व इतर खर्च काढल्यानंतर तुमच्यात काय उरते ते दाखवू.",
    "आपको मिला भाव और यात्रा का खर्च भरें। ढुलाई और दूसरे खर्च काटने के बाद आपके पास क्या बचता है, वही दिखाते हैं।",
  ],
  step1: ["Step 1 · Choose crop & state", "टप्पा 1 · पीक व राज्य निवडा", "चरण 1 · फ़सल और राज्य चुनें"],
  step2: ["Step 2 · Your two markets", "टप्पा 2 · तुमचे दोन बाजार", "चरण 2 · आपके दो बाज़ार"],
  step3: ["Step 3 · Compare proceeds", "टप्पा 3 · मिळती रक्कम तुलना करा", "चरण 3 · प्राप्ति की तुलना करें"],
  crop: ["Crop", "पीक", "फ़सल"],
  state: ["State", "राज्य", "राज्य"],
  district: ["District", "जिल्हा", "ज़िला"],
  marketA: ["Market A", "बाजार A", "बाज़ार A"],
  marketB: ["Market B", "बाजार B", "बाज़ार B"],
  marketGeneric: ["Market", "बाजार", "बाज़ार"],
  marketsSorted: [
    "markets · sorted by price (low → high)",
    "बाजार · भावानुसार क्रमबद्ध (कमी → जास्त)",
    "बाज़ार · भाव के अनुसार क्रमबद्ध (कम → ज़्यादा)",
  ],
  priceLabel: ["Price per quintal (₹)", "प्रति क्विंटल भाव (₹)", "प्रति क्विंटल भाव (₹)"],
  transportLabel: ["Transport (₹)", "वाहतूक (₹)", "ढुलाई (₹)"],
  otherLabel: ["Other costs (₹)", "इतर खर्च (₹)", "दूसरे खर्च (₹)"],
  quantityLabel: ["Quantity (quintals)", "जथा (क्विंटल)", "मात्रा (क्विंटल)"],
  quantityHelp: ["1 quintal = 100 kg", "१ क्विंटल = १०० किलो", "1 क्विंटल = 100 किलो"],
  compare: ["Compare proceeds", "मिळती रक्कम तुलना करा", "प्राप्ति की तुलना करें"],
  reset: ["Reset to example", "उदाहरणावर परत करा", "उदाहरण पर रीसेट करें"],
  loading: ["Loading prices…", "भाव लोड होत आहेत…", "भाव लोड हो रहे हैं…"],
  noPrices: [
    "No prices for this selection — enter prices manually.",
    "या निवडीसाठी भाव उपलब्ध नाहीत — स्वतः भाव भरा.",
    "इस चुनाव के लिए भाव उपलब्ध नहीं हैं — स्वयं भाव भरें।",
  ],
  loadFailed: [
    "Couldn't load prices. You can still compare with manually entered figures.",
    "भाव लोड करता आले नाहीत. तुम्ही स्वतः भरलेल्या आकड्यांनी तुलना करू शकता.",
    "भाव लोड नहीं हो सके। स्वयं भरे आँकड़ों से तुलना कर सकते हैं।",
  ],
  manualPrices: [
    "Manual / example prices — verify source and observation date.",
    "स्वतः भरलेले / उदाहरण भाव — स्रोत व नोंदीची तारीख तपासा.",
    "स्वयं भरे / उदाहरण भाव — स्रोत और नोंद की तारीख जाँचें।",
  ],
  scenarios: ["Quick examples", "झटपट उदाहरणे", "त्वरित उदाहरण"],
  scenarioNote: [
    "Example scenario — illustrative figures, not official market prices.",
    "नमुना उदाहरण — हे अधिकृत बाजारभाव नाहीत.",
    "उदाहरण परिदृश्य — ये आधिकारिक मंडी भाव नहीं हैं।",
  ],
  scenarioTrap: ["Distance Trap", "अंतराचा सापळा", "दूरी का जाल"],
  scenarioScale: ["Scale Flip", "जथा उलटी", "पैमाने का उलटाव"],
  scenarioPool: ["Vehicle Pooling", "गाडी सहभाग", "वाहन पूलिंग"],
  resultsTitle: ["Result", "निकाल", "परिणाम"],
  verdictTieTitle: ["Both estimates are equal.", "दोन्ही अंदाज समान आहेत.", "दोनों अनुमान बराबर हैं।"],
  verdictTieDesc: [
    "Compare other factors before choosing.",
    "निवड करण्यापूर्वी इतर बाबी तपासा.",
    "चुनने से पहले दूसरी बातें देखें।",
  ],
  verdictTrapTitle: ["Higher price, less profit", "जास्त दर, कमी नफा", "ज्यादा भाव, कम मुनाफा"],
  verdictOpportunityTitle: ["Better market found", "चांगला बाजार सापडला", "बेहतर मंडी मिली"],
  ledgerGross: ["Gross sale value", "एकूण विक्री मूल्य", "कुल बिक्री मूल्य"],
  ledgerFreight: ["Transport", "वाहतूक", "ढुलाई"],
  ledgerOther: ["Other costs", "इतर खर्च", "दूसरे खर्च"],
  ledgerNet: ["Estimated take-home", "अंदाजित हातात येणारी रक्कम", "अनुमानित हाथ में आने वाली रकम"],
  winnerBadge: ["Best take-home", "सर्वोत्तम निव्वळ रक्कम", "सर्वोत्तम शुद्ध प्राप्ति"],
  priceBreakdownTitle: ["How the figure is built", "आकडा कसा तयार होतो", "आँकडा कैसे बनता है"],
  fareHelpTitle: ["What if the fare is different?", "भाडे वेगळे झाल्यास?", "अगर भाड़ा अलग हो तो?"],
  explainTitle: ["Why", "का", "क्यों"],
  share: ["Share on WhatsApp", "व्हॉट्सअपवर शेअर करा", "WhatsApp पर साझा करें"],
  copy: ["Copy summary", "सारांश कॉपी करा", "सारांश कॉपी करें"],
  copied: ["Copied", "कॉपी झाले", "कॉपी हो गया"],
  speak: ["Read result aloud", "निकाल मुळातून वाचा", "परिणाम सुनाएँ"],
  disclaimer: [
    "Estimates from the figures you entered — not a guaranteed bid. Check today's mandi price before travelling.",
    "तुम्ही भरलेल्या आकड्यांवरील अंदाज — हमीभाव नाही. प्रवासापूर्वी आजचा मंडी भाव तपासा.",
    "आपके भरे आँकड़ों पर अनुमान — पक्की बोली नहीं। यात्रा से पहले आज का मंडी भाव जाँचें।",
  ],
  quantityChips: ["Quantity presets", "जथेची मुद्दे", "मात्रा के पूर्वनिर्धारित"],
  provenanceTitle: ["Price source", "भावाचा स्रोत", "भाव का स्रोत"],
};

export function t(key: keyof typeof strings | string, lang: Lang): string {
  const entry = strings[key];
  if (!entry) return key;
  return lang === "hi" ? entry[2] : lang === "mr" ? entry[1] : entry[0];
}
