// Public website copy & structured reference data for Mandi Saathi.
//
// Zero React, zero DOM — pure typed data only. Every user-facing string for
// the reference content lives here so the UI stays a renderer.
//
// Translation honesty: `en` is the source text; `hi`/`mr` are first-pass
// translations flagged for native-speaker review via REVIEW_NEEDED_LANGS.
//
// Scenario math is exact and verified (see content.test.ts):
//   net = qty × price − transport   (breakEvenQty = (transportB−transportA)/(priceB−priceA))
// All scenario figures are honest examples — `isExample: true` always.

import type { DataStatus } from "./data";

/** Locales shipped for content strings. */
export type ContentLang = "en" | "hi" | "mr";
export const CONTENT_LANGS: readonly ContentLang[] = ["en", "hi", "mr"];

/** First-pass translations needing native-speaker review before publishing. */
export const REVIEW_NEEDED_LANGS: readonly ContentLang[] = ["hi", "mr"];

export type Translations = Record<ContentLang, string>;

// ---------------------------------------------------------------------------
// 1. Scenario cards — verified example math (never official figures)
// ---------------------------------------------------------------------------

export type ScenarioId = "distance-trap" | "scale-flip" | "vehicle-pooling";

export interface ScenarioCard {
  id: ScenarioId;
  /** Nearest/cheaper-freight mandi side. */
  marketA: string;
  /** Farther/higher-price mandi side. */
  marketB: string;
  /** Load size in quintals for the shown example. */
  qty: number;
  priceA: number;
  transportA: number;
  priceB: number;
  transportB: number;
  /** Load (quintals) at which both sides net exactly the same amount. */
  breakEvenQty: number;
  /** Freight reduction applied in this scenario (0 = no cut). */
  freightCutPct: number;
  /** Scenario figures are illustrative examples, never official prices. */
  isExample: true;
  title: Translations;
  description: Translations;
}

const NEAR_MARKET = "APMC Lasalgaon";
const FAR_MARKET = "APMC Pimpalgaon Baswant";

export const SCENARIO_CARDS: readonly ScenarioCard[] = [
  {
    id: "distance-trap",
    marketA: NEAR_MARKET,
    marketB: FAR_MARKET,
    qty: 5,
    priceA: 3900,
    transportA: 400,
    priceB: 4400,
    transportB: 3200,
    breakEvenQty: 5.6,
    freightCutPct: 0,
    isExample: true,
    title: {
      en: "Distance Trap",
      hi: "दूरी का जाल",
      mr: "अंतराचा फांद",
    },
    description: {
      en: "At 5 quintals the far mandi's ₹500 higher price is wiped out by ₹2,800 extra freight — the near mandi keeps ₹300 more in your pocket.",
      hi: "5 क्विंटल पर दूर के मंडी का ₹500 ज़्यादा भाव ₹2,800 अतिरिक्त ढुलाई से मिट जाता है — नज़दीकी मंडी ₹300 ज़्यादा देती है।",
      mr: "5 क्विंटलला लांबच्या मंडीचा ₹500 जास्त भाव ₹2,800 अतिरिक्त वाहतूकीने संपतो — जवळची मंडी ₹300 जास्त देते.",
    },
  },
  {
    id: "scale-flip",
    marketA: NEAR_MARKET,
    marketB: FAR_MARKET,
    qty: 25,
    priceA: 3900,
    transportA: 400,
    priceB: 4400,
    transportB: 3200,
    breakEvenQty: 5.6,
    freightCutPct: 0,
    isExample: true,
    title: {
      en: "Scale Flip",
      hi: "पैमाना पलटा",
      mr: "प्रमाण बदल",
    },
    description: {
      en: "Freight is a fixed cost: at 25 quintals the far mandi's higher price wins by ₹9,700 (₹1,06,800 vs ₹97,100).",
      hi: "ढुलाई एक निश्चित खर्च है: 25 क्विंटल पर दूर की मंडी ₹9,700 आगे निकल जाती है (₹1,06,800 बनाम ₹97,100)।",
      mr: "वाहतूक स्थिर खर्च आहे: 25 क्विंटलला लांबची मंडी ₹9,700 ने अगाऊ होते (₹1,06,800 vs ₹97,100).",
    },
  },
  {
    id: "vehicle-pooling",
    marketA: NEAR_MARKET,
    marketB: FAR_MARKET,
    qty: 5,
    priceA: 3900,
    transportA: 160, // 400 − 60%
    priceB: 4400,
    transportB: 1280, // 3200 − 60%
    breakEvenQty: 2.24,
    freightCutPct: 60,
    isExample: true,
    title: {
      en: "Vehicle Pooling",
      hi: "वाहन साझेदारी",
      mr: "वाहन वाटप",
    },
    description: {
      en: "Share the truck and cut freight 60%: at 5 quintals the far mandi now wins by ₹1,380 (₹20,720 vs ₹19,340).",
      hi: "गाड़ी साझा करें और ढुलाई 60% घटाएँ: 5 क्विंटल पर अब दूर की मंडी ₹1,380 से आगे है (₹20,720 बनाम ₹19,340)।",
      mr: "ट्रकवाटून वाहतूक 60% कमी करा: 5 क्विंटलला आता लांबची मंडी ₹1,380 ने अगाऊ (₹20,720 vs ₹19,340).",
    },
  },
];

// ---------------------------------------------------------------------------
// 2. Provenance guide — one line per status (matches data.ts statuses)
// ---------------------------------------------------------------------------

export interface ProvenanceEntry {
  status: DataStatus;
  /** Short badge wording. */
  label: Translations;
  /** One-line explanation shown to farmers. */
  explanation: Translations;
}

export const PROVENANCE_GUIDE: readonly ProvenanceEntry[] = [
  {
    status: "live",
    label: { en: "Live", hi: "लाइव", mr: "लाइव्ह" },
    explanation: {
      en: "Fetched from data.gov.in just now — today's official mandi price.",
      hi: "अभी data.gov.in से प्राप्त — आज का आधिकारिक मंडी भाव।",
      mr: "आत्ता data.gov.in वरून मिळालेला — आजचा अधिकृत मंडी भाव.",
    },
  },
  {
    status: "cached",
    label: { en: "Cached", hi: "सहेजा गया", mr: "जतन केलेला" },
    explanation: {
      en: "Saved on this device earlier — official, but not fetched just now.",
      hi: "पहले इस डिवाइस पर सहेजा गया — आधिकारिक, पर अभी का नहीं।",
      mr: "मध्ये या उपकरणावर जतन केलेला — अधिकृत, पण आत्ताचा नाही.",
    },
  },
  {
    status: "stale",
    label: { en: "Outdated", hi: "पुराना", mr: "जुना" },
    explanation: {
      en: "Older than expected — check the date before you travel.",
      hi: "अपेक्षा से पुराना — जाने से पहले तारीख़ जाँचें।",
      mr: "अपेक्षेपेक्षा जुना — जाण्यापूर्वी दिनांक तपासा.",
    },
  },
  {
    status: "demo",
    label: { en: "Sample data", hi: "नमूना डेटा", mr: "नमुना डेटा" },
    explanation: {
      en: "Illustrative sample data for exploring the app — never official prices.",
      hi: "ऐप आज़माने के लिए नमूना डेटा — कभी आधिकारिक भाव नहीं।",
      mr: "अ‍ॅप तपासण्यासाठी नमुना डेटा — कधीही अधिकृत भाव नाही.",
    },
  },
  {
    status: "unavailable",
    label: { en: "Unavailable", hi: "अनुपलब्ध", mr: "उपलब्ध नाही" },
    explanation: {
      en: "No price feed for this selection — enter your own figures to compare.",
      hi: "इस चयन के लिए भाव उपलब्ध नहीं — तुलना के लिए अपने आँकड़े भरें।",
      mr: "या निवडीसाठी भाव उपलब्ध नाहीत — तुलनेसाठी स्वतःचे आकडे भरा.",
    },
  },
];

// ---------------------------------------------------------------------------
// 3. How it works — 3 farmer-friendly steps
// ---------------------------------------------------------------------------

export type HowStepId = "pick-crop" | "subtract-freight" | "decide";

export interface HowStep {
  id: HowStepId;
  order: 1 | 2 | 3;
  title: Translations;
  description: Translations;
}

export const HOW_IT_WORKS_STEPS: readonly HowStep[] = [
  {
    id: "pick-crop",
    order: 1,
    title: {
      en: "Pick crop & load",
      hi: "फ़सल चुनें और लोड करें",
      mr: "पीक निवडा आणि लोड करा",
    },
    description: {
      en: "Choose crop, state and district; today's mandi prices load with their source shown.",
      hi: "फ़सल, राज्य और ज़िला चुनें; आज के मंडी भाव स्रोत के साथ लोड होते हैं।",
      mr: "पीक, राज्य आणि जिल्हा निवडा; आजचे मंडी भाव स्रोतसह लोड होतात.",
    },
  },
  {
    id: "subtract-freight",
    order: 2,
    title: {
      en: "Subtract freight & charges",
      hi: "ढुलाई और खर्च घटाएँ",
      mr: "वाहतूक व खर्च वजा करा",
    },
    description: {
      en: "Add transport and other charges for each mandi — the headline price isn't what you keep.",
      hi: "हर मंडी की ढुलाई और अन्य खर्च जोड़ें — ऊपर का भाव ही हाथ में नहीं आता।",
      mr: "प्रत्येक मंडीची वाहतूक व इतर खर्च जोडा — वरचा भावच हाती येत नाही.",
    },
  },
  {
    id: "decide",
    order: 3,
    title: {
      en: "Decide before you drive",
      hi: "जाने से पहले फ़ैसला करें",
      mr: "जाण्यापूर्वी निर्णय घ्या",
    },
    description: {
      en: "See which mandi leaves more in your pocket, then share the verdict or hear it read aloud.",
      hi: "देखें कौन-सी मंडी ज़्यादा देती है, फिर नतीजा साझा करें या सुनें।",
      mr: "कोणती मंडी जास्त देते ते पहा, नंतर निकाल शेअर करा किंवा ऐका.",
    },
  },
];

// ---------------------------------------------------------------------------
// 4. Official portals & helpline — URLs verified reachable (see report)
// ---------------------------------------------------------------------------

export type PortalId = "agmarknet" | "enam" | "data-gov-in" | "msamb";

export interface Portal {
  id: PortalId;
  name: string; // proper noun — identical in every language
  url: string;
  description: Translations;
}

export const OFFICIAL_PORTALS: readonly Portal[] = [
  {
    id: "agmarknet",
    name: "Agmarknet",
    url: "https://agmarknet.gov.in",
    description: {
      en: "Government daily mandi prices from APMC markets across India.",
      hi: "देश भर के APMC मंडियों के आधिकारिक दैनिक भाव।",
      mr: "देशभरातील APMC मंड्यांचे अधिकृत दैनिक भाव.",
    },
  },
  {
    id: "enam",
    name: "e-NAM",
    url: "https://enam.gov.in",
    description: {
      en: "National e-trading platform linking APMC mandis into one market.",
      hi: "APMC मंडियों को एक बाज़ार में जोड़ने वाला राष्ट्रीय ई-ट्रेडिंग मंच।",
      mr: "APMC मंड्यांना एकाच बाजारात जोणारा राष्ट्रीय ई-ट्रेडिंग मंच.",
    },
  },
  {
    id: "data-gov-in",
    name: "data.gov.in",
    url: "https://data.gov.in",
    description: {
      en: "Open government data, including the mandi price API this app can use.",
      hi: "सरकारी खुला डेटा, जिसमें इस ऐप के लिए मंडी भाव API शामिल है।",
      mr: "सरकारी मुक्त डेटा, ज्यात या अ‍ॅपसाठीचा मंडी भाव API समाविष्ट आहे.",
    },
  },
  {
    id: "msamb",
    name: "MSAMB",
    // msamb.gov.in no longer exists in public DNS; msamb.com is the Board's
    // current site (confirmed by NIC-hosted Government of Maharashtra pages).
    url: "https://www.msamb.com",
    description: {
      en: "Maharashtra State Agriculture Marketing Board — APMC news and rates.",
      hi: "महाराष्ट्र राज्य कृषीविपणन बोर्ड — APMC समाचार और दर।",
      mr: "महाराष्ट्र राज्य कृषी विपणन मंडळ — APMC बातम्या व दर.",
    },
  },
];

export interface HelpLine {
  id: "kisan-call-centre";
  /** Display form. */
  number: string;
  /** dial: URI form for tel: links. */
  tel: string;
  name: string;
  description: Translations;
}

/** Kisan Call Centre — free Government of India farming helpline. */
export const KISAN_CALL_CENTRE: HelpLine = {
  id: "kisan-call-centre",
  number: "1800-180-1551",
  tel: "tel:18001801551",
  name: "Kisan Call Centre",
  description: {
    en: "Free government helpline for farming questions, 6 am–10 pm daily.",
    hi: "खेती के सवालों के लिए सरकारी मुफ़्त हेल्पलाइन, रोज़ सुबह 6 से रात 10 बजे तक।",
    mr: "शेतीच्या प्रश्नांसाठी सरकारी मोफत हेल्पलाइन, रोज सकाळी 6 ते रात्री 10 पर्यंत.",
  },
};
