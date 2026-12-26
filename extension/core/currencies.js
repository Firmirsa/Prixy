// Table des devises : quels signes on reconnaît, et comment lever les ambiguïtés
// ($ peut être américain, canadien, australien...). Script classique, partagé
// entre la page, la popup, le service worker et les tests via globalThis.
(() => {
  // Signes qui ne désignent qu'une seule devise.
  const SIGNS = {
    "€": "EUR", "£": "GBP", "₹": "INR", "₩": "KRW", "₺": "TRY", "₽": "RUB",
    "₴": "UAH", "₪": "ILS", "₫": "VND", "฿": "THB", "₱": "PHP", "₦": "NGN",
    "₸": "KZT", "₾": "GEL", "₼": "AZN", "₡": "CRC", "₲": "PYG", "₵": "GHS",
    "元": "CNY", "円": "JPY", "원": "KRW",
    "US$": "USD", "U$S": "USD", "CA$": "CAD", "C$": "CAD", "AU$": "AUD", "A$": "AUD",
    "NZ$": "NZD", "HK$": "HKD", "S$": "SGD", "SG$": "SGD", "NT$": "TWD",
    "R$": "BRL", "MX$": "MXN", "RD$": "DOP", "J$": "JMD", "TT$": "TTD",
    "N$": "NAD", "EC$": "XCD", "BZ$": "BZD", "FJ$": "FJD", "MOP$": "MOP",
    "KSh": "KES", "TSh": "TZS", "USh": "UGX", "₮": "MNT", "₭": "LAK", "៛": "KHR",
    "CN¥": "CNY", "JP¥": "JPY", "S/": "PEN",
    "zł": "PLN", "Kč": "CZK", "Ft": "HUF", "лв": "BGN", "руб": "RUB", "грн": "UAH",
    "SFr.": "CHF", "Fr.": "CHF", "Rp": "IDR", "Rs.": "INR", "Rs": "INR",
  };

  // Signes ambigus : devises possibles, puis choix par défaut (null = on s'abstient).
  const AMBIGUOUS = {
    "$": { options: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "TWD", "MXN", "ARS", "CLP", "COP", "UYU"], fallback: "USD" },
    "¥": { options: ["JPY", "CNY"], fallback: "JPY" },
    "kr": { options: ["SEK", "NOK", "DKK", "ISK"], fallback: null },
    "R": { options: ["ZAR"], fallback: null },
    "RM": { options: ["MYR"], fallback: null }, // « RM7 » est souvent une référence de produit
    "lei": { options: ["RON", "MDL"], fallback: "RON" },
    "FCFA": { options: ["XOF", "XAF"], fallback: "XOF" }, // deux monnaies, même valeur
  };
  const ALIASES = { "Kr": "kr", "kr.": "kr", "Kr.": "kr", "￥": "¥", "Lei": "lei", "KČ": "Kč", "ZŁ": "zł", "SFr": "SFr.", "F CFA": "FCFA", "CFA": "FCFA" };

  // Devises en toutes lettres, reconnues après le nombre seulement (« 300 yens »).
  // Les traducteurs automatiques écrivent souvent les prix ainsi. Absents exprès :
  // « won », « pounds », « livres » et « couronnes » seuls, trop souvent autre chose.
  const NAMES = {
    "yen": "JPY", "yens": "JPY", "yuan": "CNY", "yuans": "CNY", "baht": "THB", "bahts": "THB",
    "euro": "EUR", "euros": "EUR", "dollar": "$", "dollars": "$",
    "US dollars": "USD", "dollars américains": "USD", "dollars canadiens": "CAD", "dollars australiens": "AUD",
    "livres sterling": "GBP", "pounds sterling": "GBP", "francs suisses": "CHF", "Swiss francs": "CHF",
    "couronnes suédoises": "SEK", "couronnes norvégiennes": "NOK", "couronnes danoises": "DKK",
    "Swedish kronor": "SEK", "Norwegian kroner": "NOK", "Danish kroner": "DKK",
    "zloty": "PLN", "zlotys": "PLN",
  };

  // Codes ISO acceptés dans une page. Absents exprès : monnaies disparues (HRK, SLL, ZWL)
  // et unités de compte (CLF, XDR). Les dix premiers ouvrent la liste de la popup.
  const CODES = (
    "EUR USD GBP CHF CAD AUD NZD JPY CNY KRW INR SEK NOK DKK ISK PLN CZK HUF RON BGN TRY RUB UAH " +
    "ILS AED SAR QAR KWD BHD OMR JOD EGP MAD TND DZD ZAR NGN KES GHS XOF XAF XPF BRL MXN ARS CLP " +
    "COP PEN UYU CRC DOP JMD TTD PYG SGD HKD TWD THB VND IDR MYR PHP PKR BDT LKR KZT GEL AMD AZN " +
    "RSD MDL ALL MKD BAM MUR " +
    "AFN ANG AOA AWG BBD BIF BMD BND BOB BSD BTN BWP BYN BZD CDF CUP CVE DJF ERN ETB FJD FKP GIP GMD " +
    "GNF GTQ GYD HNL HTG IQD IRR KGS KHR KMF KYD LAK LBP LRD LSL LYD MGA MMK MNT MOP MRU MVR MWK MZN " +
    "NAD NIO NPR PAB PGK RWF SBD SCR SDG SHP SLE SOS SRD SSP STN SYP SZL TJS TMT TOP TZS UGX UZS VES " +
    "VUV WST XCD XCG YER ZMW ZWG"
  ).split(" ");

  // Ces codes sont aussi des mots ou des sigles (« ALL 50 states », « TOP 10 », « CVE 2024 ») :
  // on ne les croit que si le reste de la page confirme la devise.
  const WORDY_CODES = new Set((
    "ALL TRY COP PEN MAD GEL BAM AMD ANG AWG BMD BND BOB BSD BTN CDF CVE ERN GIP GMD LAK LSL MGA MNT " +
    "MOP NAD NIO PAB SCR SDG SHP SLE SOS SRD SSP STN TMT TOP WST YER"
  ).split(" "));

  // Devises à trois décimales : « 1.250 KWD » vaut 1,25 et non 1250.
  // Pas le dinar irakien : ses prix se comptent en milliers (« IQD 25,000 »).
  const THREE_DECIMALS = new Set(["KWD", "BHD", "OMR", "JOD", "TND", "LYD"]);

  const EURO_ZONE = "AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES MC SM VA AD ME XK";
  const COUNTRY = {
    US: "USD", GB: "GBP", UK: "GBP", CH: "CHF", LI: "CHF", CA: "CAD", AU: "AUD", NZ: "NZD",
    JP: "JPY", CN: "CNY", KR: "KRW", IN: "INR", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK",
    PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", RU: "RUB", UA: "UAH",
    IL: "ILS", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", BH: "BHD", OM: "OMR", JO: "JOD",
    EG: "EGP", MA: "MAD", TN: "TND", DZ: "DZD", ZA: "ZAR", NG: "NGN", KE: "KES", GH: "GHS",
    SN: "XOF", CI: "XOF", CM: "XAF", NC: "XPF", PF: "XPF", BR: "BRL", MX: "MXN", AR: "ARS",
    CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU", CR: "CRC", DO: "DOP", JM: "JMD", TT: "TTD",
    PY: "PYG", SG: "SGD", HK: "HKD", TW: "TWD", TH: "THB", VN: "VND", ID: "IDR", MY: "MYR",
    PH: "PHP", PK: "PKR", BD: "BDT", LK: "LKR", KZ: "KZT", GE: "GEL", AM: "AMD", AZ: "AZN",
    RS: "RSD", MD: "MDL", AL: "ALL", MK: "MKD", BA: "BAM", MU: "MUR",
    EC: "USD", SV: "USD", PR: "USD", GL: "DKK", FO: "DKK",
    BJ: "XOF", BF: "XOF", ML: "XOF", NE: "XOF", TG: "XOF", GW: "XOF",
    CF: "XAF", TD: "XAF", CG: "XAF", GA: "XAF", GQ: "XAF",
    AF: "AFN", AO: "AOA", AW: "AWG", BB: "BBD", BI: "BIF", BM: "BMD", BN: "BND", BO: "BOB", BS: "BSD",
    BT: "BTN", BW: "BWP", BY: "BYN", BZ: "BZD", CD: "CDF", CU: "CUP", CV: "CVE", CW: "XCG", SX: "XCG",
    DJ: "DJF", ER: "ERN", ET: "ETB", FJ: "FJD", FK: "FKP", GI: "GIP", GM: "GMD", GN: "GNF", GT: "GTQ",
    GY: "GYD", HN: "HNL", HT: "HTG", IQ: "IQD", IR: "IRR", KG: "KGS", KH: "KHR", KM: "KMF", KY: "KYD",
    LA: "LAK", LB: "LBP", LR: "LRD", LS: "LSL", LY: "LYD", MG: "MGA", MM: "MMK", MN: "MNT", MO: "MOP",
    MR: "MRU", MV: "MVR", MW: "MWK", MZ: "MZN", NA: "NAD", NI: "NIO", NP: "NPR", PA: "PAB", PG: "PGK",
    RW: "RWF", SB: "SBD", SC: "SCR", SD: "SDG", SH: "SHP", SL: "SLE", SO: "SOS", SR: "SRD", SS: "SSP",
    ST: "STN", SY: "SYP", SZ: "SZL", TJ: "TJS", TM: "TMT", TO: "TOP", TZ: "TZS", UG: "UGX", UZ: "UZS",
    VE: "VES", VU: "VUV", WS: "WST", YE: "YER", ZM: "ZMW", ZW: "ZWG",
    AG: "XCD", AI: "XCD", DM: "XCD", GD: "XCD", KN: "XCD", LC: "XCD", MS: "XCD", VC: "XCD",
  };
  for (const c of EURO_ZONE.split(" ")) COUNTRY[c] = "EUR";

  // Langues sans région : pays le plus probable.
  const LANGUAGE = {
    fr: "FR", de: "DE", es: "ES", it: "IT", nl: "NL", pt: "PT", en: "US", ja: "JP", ko: "KR",
    zh: "CN", sv: "SE", nb: "NO", nn: "NO", no: "NO", da: "DK", is: "IS", pl: "PL", cs: "CZ",
    hu: "HU", ro: "RO", tr: "TR", uk: "UA", he: "IL", th: "TH", vi: "VN", fi: "FI", el: "GR",
    be: "BY", fa: "IR", km: "KH", ky: "KG", lo: "LA", mn: "MN", my: "MM", ne: "NP", tg: "TJ", uz: "UZ",
  };

  // Extensions de domaine utilisées partout, sans rapport avec leur pays.
  const GENERIC_TLDS = new Set((
    "CO ME TT IS AM MD AG AI BZ CD CF DJ DM GA GD GG GQ LA LC LY ML MN MS NA SC SH SO SR ST TM TO VC WS"
  ).split(" "));

  function currencyFromLocale(locale) {
    const parts = String(locale || "").split(/[-_]/);
    const region = parts.slice(1).find((p) => /^[A-Za-z]{2}$/.test(p));
    const country = region ? region.toUpperCase() : LANGUAGE[parts[0].toLowerCase()];
    return COUNTRY[country] || null;
  }

  function currencyFromHost(host) {
    const labels = String(host || "").split(".");
    const tld = (labels.at(-1) || "").toUpperCase();
    // « .com.co » est colombien, mais « .co » tout court ne dit rien.
    const secondLevel = labels.length > 2 && /^(com?|net|org)$/.test(labels.at(-2));
    if (GENERIC_TLDS.has(tld) && !secondLevel) return null;
    return COUNTRY[tld] || null;
  }

  /**
   * Devise désignée par un signe trouvé dans la page.
   * context = { declared, host, lang, overrides } : devise annoncée par les
   * métadonnées du site, domaine, langue, et choix manuel de l'utilisateur.
   */
  function resolveSign(raw, context = {}) {
    const sign = ALIASES[raw] || NAMES[raw] || raw;
    if (SIGNS[sign]) return SIGNS[sign];
    const hints = [context.declared, currencyFromHost(context.host), currencyFromLocale(context.lang)];

    if (CODES.includes(sign)) {
      return !WORDY_CODES.has(sign) || hints.includes(sign) ? sign : null;
    }
    const entry = AMBIGUOUS[sign];
    if (!entry) return null;
    const chosen = context.overrides?.[sign];
    if (chosen && entry.options.includes(chosen)) return chosen;
    return hints.find((c) => c && entry.options.includes(c)) || entry.fallback;
  }

  globalThis.Prixy = Object.assign(globalThis.Prixy || {}, {
    SIGNS, AMBIGUOUS, ALIASES, NAMES, CODES, THREE_DECIMALS,
    currencyFromLocale, currencyFromHost, resolveSign,
  });
})();
