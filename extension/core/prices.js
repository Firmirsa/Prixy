// Lecture des prix dans un texte, conversion, mise en forme. Aucun accès au DOM.
(() => {
  const P = globalThis.Prixy;

  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const anyOf = (words) => words.sort((a, b) => b.length - a.length).map(escape).join("|");
  const known = [...Object.keys(P.SIGNS), ...Object.keys(P.AMBIGUOUS), ...Object.keys(P.ALIASES), ...P.CODES];
  const signs = anyOf([...known]);
  const signsAndNames = anyOf([...known, ...Object.keys(P.NAMES)]);

  // Milliers : 1 299 / 1.299 / 1,299 / 1'299 / 1,00,000 — ou une suite de chiffres simple.
  const number = (gap) =>
    `(?:\\d{1,3}(?:[${gap}.,'’]\\d{3})+(?:[.,]\\d{1,2})?|\\d{1,2}(?:,\\d{2})+,\\d{3}(?:\\.\\d{1,2})?|\\d+(?:[.,]\\d+)?)(?!\\d)`;
  const NARROW = "\\u00a0\\u202f\\u2009";
  const SPACE = `[ ${NARROW}]?`;
  const MULTIPLIER =
    `(?:${SPACE}(?<NAME>k|K|M|B|bn|Bn|Md|Mds|[Mm]illions?|[Mm]illiards?|[Bb]illions?|[Tt]rillions?|[Tt]housand)(?![\\p{L}\\p{N}]))?`;

  // « $25 », « USD 25 », « $10–20 », « $25.00 CAD »
  const before =
    `(?<sign1>${signs})(?:${SPACE}\\$)?${SPACE}(?<num1>${number(NARROW)})` +
    `(?:(?:[-–—]| – )(?<max1>${number(NARROW)}))?${MULTIPLIER.replace("NAME", "mult1")}` +
    `(?:${SPACE}(?<code>${P.CODES.join("|")})(?![\\p{L}\\p{N}]| ?\\d))?`;
  // « 12€99 »
  const inside = `(?<num3>\\d+)(?<sign3>[€£$])(?<cents>\\d{2})(?!\\d)`;
  // « 13 929 ¥850 » : la traduction de Safari glisse parfois le ¥ dans le nombre.
  const moved =
    `(?<num4>\\d{1,3}(?:[ ${NARROW}.,]\\d{3})+)${SPACE}(?<sign4>[¥￥])(?<tail>\\d{3})(?![.,]?\\d)`;
  // « 25 € », « 10–20 € », « 3 millions d'€ » n'est pas géré
  const after =
    `(?:(?<min2>${number(" " + NARROW)})(?:[-–—]| – ))?(?<num2>${number(" " + NARROW)})` +
    `${MULTIPLIER.replace("NAME", "mult2")}${SPACE}(?<sign2>${signsAndNames})(?![\\p{L}\\p{N}])`;
  const PRICE = new RegExp(`(?<![\\p{L}\\p{N}.,])(?:${moved}|${before}|${inside}|${after})`, "gu");

  const HAS_SIGN = new RegExp(`(?:${signsAndNames})`, "u");

  const MULTIPLIERS = [
    [/^(k|thousand)$/i, 1e3],
    [/^(M|millions?)$/i, 1e6],
    [/^(B|bn|Md|Mds|milliards?|billions?)$/i, 1e9],
    [/^trillions?$/i, 1e12],
  ];

  function parseNumber(raw, currency, lang = "") {
    const s = raw.replace(/[\s\u00a0\u202f\u2009'’]/g, "");
    const lastDot = s.lastIndexOf(".");
    const lastComma = s.lastIndexOf(",");
    const last = Math.max(lastDot, lastComma);
    if (last === -1) return Number(s);

    const separators = s.match(/[.,]/g);
    const digitsAfter = s.length - last - 1;
    let decimal;
    if (lastDot !== -1 && lastComma !== -1) decimal = true;
    else if (separators.length > 1) decimal = false;
    else if (digitsAfter !== 3) decimal = true;
    else {
      // Un seul séparateur suivi de trois chiffres : presque toujours des milliers.
      // Exceptions : 0.999, les devises à trois décimales, et l'essence à $3.459.
      const englishDot = s[last] === "." && /^en/i.test(lang);
      decimal = s.startsWith("0") || P.THREE_DECIMALS.has(currency) || englishDot;
    }
    const whole = s.slice(0, last).replace(/[.,]/g, "");
    return decimal ? Number(`${whole}.${s.slice(last + 1)}`) : Number(whole + s.slice(last + 1));
  }

  /** Tous les prix d'un texte : [{ index, length, text, sign, currency, amount, max }] */
  function findPrices(text, context = {}) {
    if (!/\d/.test(text) || !HAS_SIGN.test(text)) return [];
    const found = [];
    for (const m of text.matchAll(PRICE)) {
      const g = m.groups;
      const rawSign = g.sign1 || g.sign2 || g.sign3 || g.sign4;
      const sign = P.ALIASES[rawSign] || P.NAMES[rawSign] || rawSign;
      let currency = P.resolveSign(rawSign, context);
      // « $25 CAD » : le code écrit après lève l'ambiguïté du signe.
      if (g.code && P.AMBIGUOUS[sign]?.options.includes(g.code)) currency = g.code;
      if (!currency) continue;

      // « FCFA 9 500 » : l'espace ordinaire n'est pas lu après un signe. Ces francs se comptent
      // en milliers, donc mieux vaut ne rien afficher que « 9 ».
      if (sign === "FCFA" && g.num1 && /^ \d{3}(?!\d)/.test(text.slice(m.index + m[0].length))) continue;

      const parse = (raw) => parseNumber(raw, currency, context.lang);
      let amount, max = null;
      if (g.num4) amount = Number(g.num4.replace(/\D/g, "") + g.tail);
      else if (g.num3) amount = Number(`${g.num3}.${g.cents}`);
      else if (g.num1) [amount, max] = [parse(g.num1), g.max1 ? parse(g.max1) : null];
      else if (g.min2) [amount, max] = [parse(g.min2), parse(g.num2)];
      else amount = parse(g.num2);

      const word = g.mult1 || g.mult2;
      const factor = word ? MULTIPLIERS.find(([re]) => re.test(word))[1] : 1;
      amount *= factor;
      if (max !== null) max *= factor;
      if (!Number.isFinite(amount) || amount === 0) continue;
      // « $5 TOP » : le code qui suit n'est pas celui du prix, il reste dans la page.
      const own = g.code && g.code !== currency ? m[0].slice(0, -g.code.length).trimEnd() : m[0];
      const code = own === m[0] ? g.code : undefined;
      found.push({
        index: m.index, length: own.length, text: own, sign, written: [rawSign, code].filter(Boolean), currency, amount, max,
        compact: factor > 1, ambiguous: sign in P.AMBIGUOUS && !code,
      });
    }
    return found;
  }

  /** rates : unités de chaque devise pour 1 euro. */
  function convert(amount, from, to, rates) {
    if (!rates?.[from] || !rates?.[to]) return null;
    return (amount / rates[from]) * rates[to];
  }

  function format(amount, currency, locale, compact = false) {
    const options = { style: "currency", currency, currencyDisplay: "narrowSymbol" };
    if (compact) Object.assign(options, { notation: "compact", maximumSignificantDigits: 3 });
    else if (amount >= 1000) Object.assign(options, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    else if (amount < 0.1) options.maximumSignificantDigits = 2;
    return new Intl.NumberFormat(locale, options).format(amount);
  }

  /** Texte converti d'un prix trouvé, ou null s'il n'y a rien à convertir. */
  function convertPrice(price, to, rates, locale) {
    if (price.currency === to) return null;
    const low = convert(price.amount, price.currency, to, rates);
    if (low === null) return null;
    const text = format(low, to, locale, price.compact);
    if (price.max === null) return text;
    return `${text} – ${format(convert(price.max, price.currency, to, rates), to, locale, price.compact)}`;
  }

  Object.assign(P, { findPrices, parseNumber, convert, format, convertPrice });
})();
