// Construit le site dans docs/, le dossier que GitHub Pages publie.
//   npm run site            garde les taux de la dernière construction
//   npm run site -- --taux  télécharge les taux du jour
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import "../extension/core/currencies.js";
import "../extension/core/prices.js";
import "../site/demo.js";
import texts from "../site/texts.mjs";

// À remplir quand Prixy sera publié : les boutons du site changent tout seuls.
const STORES = { chrome: null, safari: null };

const REPO = "https://github.com/Firmirsa/Prixy";
const SITE = "https://firmirsa.github.io/Prixy/";
const CURRENCIES = "EUR USD GBP CHF CAD AUD JPY SEK NOK DKK PLN CZK TRY BRL MXN INR CNY KRW SGD THB MAD".split(" ");

// La boutique de l'avant/après : nom, dessin, prix, et prix de rechange si le visiteur paie en yens.
const SHOP = [
  ["Fountain pen", `<g transform="rotate(-32 100 75)"><rect x="22" y="65" width="92" height="20" rx="10" fill="#22364f"/><rect x="104" y="63" width="8" height="24" fill="#c9a26a"/><path d="M112 66h34l12 5v8l-12 5h-34z" fill="#31507a"/><path d="M158 70l24 5-24 5z" fill="#c9a26a"/></g>`, "¥12,800", "$86.00"],
  ["Dotted notebook", `<rect x="58" y="20" width="88" height="112" rx="5" fill="#a5493f"/><rect x="58" y="20" width="14" height="112" rx="5" fill="#7f342c"/><rect x="88" y="42" width="42" height="22" rx="2" fill="#f3e9dc"/><path d="M124 132v12l5-4 5 4v-12z" fill="#22364f"/>`, "¥1,650", "$11.00"],
  ["Brass ruler", `<g transform="rotate(-20 100 75)"><rect x="18" y="58" width="164" height="34" rx="3" fill="#c9a26a"/><path d="M30 58v14M42 58v9M54 58v9M66 58v14M78 58v9M90 58v9M102 58v14M114 58v9M126 58v9M138 58v14M150 58v9M162 58v9" stroke="#6b4f26" stroke-width="2.5"/></g>`, "¥2,400", "$16.00", "¥3,200", "$21.00"],
  ["Indigo ink, 50 ml", `<rect x="80" y="18" width="40" height="26" rx="4" fill="#1d2430"/><path d="M72 50h56l14 18v56a8 8 0 0 1-8 8H66a8 8 0 0 1-8-8V68z" fill="#31507a"/><rect x="72" y="80" width="56" height="32" rx="2" fill="#f3e9dc"/>`, "¥1,980", "$13.00"],
];

const root = new URL("../", import.meta.url);
const at = (path) => new URL(path, root);
const { demoPrice } = globalThis.Prixy;

if (process.argv.includes("--taux") || !existsSync(at("site/rates.json"))) {
  const answer = await (await fetch("https://open.er-api.com/v6/latest/EUR")).json();
  if (answer.result !== "success") throw new Error("Taux indisponibles");
  const rates = Object.fromEntries(CURRENCIES.map((c) => [c, answer.rates[c]]));
  writeFileSync(at("site/rates.json"), JSON.stringify({ date: answer.time_last_update_unix * 1000, rates }, null, 2) + "\n");
}
const { date, rates } = JSON.parse(readFileSync(at("site/rates.json"), "utf8"));

// Apostrophes courbes, et espaces insécables du français devant : ; ? ! et dans « ».
const polish = (value, french) => {
  if (Array.isArray(value)) return value.map((v) => polish(v, french));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, polish(v, french)]));
  if (typeof value !== "string") return value;
  const text = value.replace(/(\p{L})'(?=\p{L})/gu, "$1’");
  return french ? text.replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0") : text;
};

function page(lang, source) {
  const t = polish(source, lang === "fr");
  const base = t.path ? "../" : "";
  const day = new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  const price = (text, l, old = false, other = "") =>
    `<span class="${old ? "old" : "now"}" data-price="${text}"${other && ` data-other="${other}"`} data-lang="${l}">${demoPrice(text, { lang: l, to: t.currency, rates, locale: t.locale, old }).html}</span>`;
  const shop = `
        <div class="shop-top"><b>Kumo</b><span>Pens</span><span>Paper</span><span>Tools</span></div>
        <ul>${SHOP.map(([name, art, now, other, was, wasOther]) => `
          <li><svg viewBox="0 0 200 150" aria-hidden="true">${art}</svg><span class="item">${name}</span>${price(now, "en", false, other)}${was ? price(was, "en", true, wasOther) : ""}</li>`).join("")}
        </ul>`;
  const rows = t.items.map(([city, l, name, now, old]) => `
          <li><span class="city">${city}</span><span class="name" lang="${l}">${name}</span><span class="price">${old ? price(old, l, true) : ""}${price(now, l, false)}</span></li>`).join("");
  const names = new Intl.DisplayNames(t.locale, { type: "currency" });
  const options = CURRENCIES.map((c) => `<option value="${c}"${c === t.currency ? " selected" : ""}>${c} – ${names.of(c)}</option>`).join("");
  const chrome = STORES.chrome
    ? `<p>${t.storeText}</p><a class="button" href="${STORES.chrome}">${t.addChrome}</a>`
    : `<ol>${t.steps.map((s) => `<li>${s}</li>`).join("")}</ol><a class="button" href="${REPO}/archive/refs/heads/main.zip">${t.download}</a>`;
  const safari = STORES.safari
    ? `<p>${t.storeText}</p><a class="button" href="${STORES.safari}">${t.addSafari}</a>`
    : `<p>${t.safariText}</p><a href="${REPO}#safari-mac-iphone-ipad">${t.safariLink}</a>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<meta name="description" content="${t.description}">
<meta name="theme-color" content="#ffd02e">
<link rel="canonical" href="${SITE}${t.path}">
<link rel="alternate" hreflang="fr" href="${SITE}">
<link rel="alternate" hreflang="en" href="${SITE}en/">
<meta property="og:title" content="${t.title}">
<meta property="og:description" content="${t.description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${t.path}">
<meta property="og:image" content="${SITE}images/partage-${lang}.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${base}images/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}tokens.css">
<link rel="stylesheet" href="${base}style.css">
</head>
<body>
<div class="top">
  <header class="wrap">
    <a class="home" href="./"><img src="${base}images/logo.svg" alt="Prixy"></a>
    <a class="section" href="#lire">${t.nav.how}</a>
    <a class="section" href="#prive">${t.nav.privacy}</a>
    <a href="${REPO}">${t.nav.code}</a>
    <a href="${t.other}" lang="${t.otherLang}" hreflang="${t.otherLang}">${t.otherName}</a>
  </header>
  <div class="wrap hero">
    <div>
      <h1 data-prixy="off">${price("¥39,800", "ja", false, "$129.99").replace(' <span class="tag">', `<span class="ask">, ${t.ask}</span><span class="tag">`)}</h1>
      <p class="lead">${t.lead}</p>
      <div class="cta"><a class="button" href="#installer">${t.install}</a><small>${t.free}</small></div>
    </div>
    <div class="pay">
      <label for="currency">${t.pay}</label>
      <div class="field">
        <span class="code" aria-hidden="true">${t.currency}</span>
        <select id="currency">${options}</select>
        <svg viewBox="0 0 32 20" fill="none" stroke="currentColor" stroke-width="5" aria-hidden="true"><path d="M4 4l12 12L28 4"/></svg>
      </div>
      <p>${t.hint}</p>
    </div>
  </div>
</div>
<main>
  <section class="wrap compare">
    <div class="bar"><h2>${t.shopTitle}</h2><p>${t.shopHint}</p></div>
    <div class="browser" lang="en" data-prixy="off">
      <div class="chrome" aria-hidden="true"><span>kumo-stationery.example</span><img src="${base}images/icon.svg" alt="" width="26" height="26"></div>
      <div class="stage">
        <div class="shop plain" aria-hidden="true">${shop}</div>
        <div class="shop">${shop}</div>
        <span class="side left" lang="${lang}">${t.without}</span><span class="side right" lang="${lang}">${t.with}</span>
        <div class="handle"><input type="range" min="0" max="100" value="50" aria-label="${t.compare}" lang="${lang}"><svg viewBox="0 0 28 16" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M9 2L3 8l6 6M19 2l6 6-6 6"/></svg></div>
      </div>
    </div>
    <p class="note">${t.shopNote}</p>
  </section>
  <section class="wrap shelf">
    <div class="bar">
      <h2>${t.shelfTitle}</h2>
      <fieldset class="mode" aria-label="${t.modeLabel}">
        <label><input type="radio" name="mode" value="beside" checked><span>${t.beside}</span></label>
        <label><input type="radio" name="mode" value="replace"><span>${t.replace}</span></label>
      </fieldset>
    </div>
    <ul class="rows" data-prixy="off">${rows}
    </ul>
    <p class="note">${polish(t.rates(day), lang === "fr")}</p>
  </section>
  <section class="wrap how" id="lire">
    <h2>${t.howTitle}</h2>
    <dl>${t.how.map(([a, b]) => `
      <div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}
    </dl>
  </section>
  <section class="window">
    <div class="wrap">
      <div>
        <h2>${t.popupTitle}</h2>
        <p>${t.popup}</p>
        <div class="private" id="prive">
          <h2>${t.privacyTitle}</h2>
          <p>${t.privacy}</p>
          <p><a href="${REPO}/blob/main/PRIVACY.md">${t.privacyLink}</a></p>
        </div>
      </div>
      <img src="${base}images/popup-${lang}.png" width="640" height="1280" loading="lazy" alt="${t.popupAlt}">
    </div>
  </section>
  <section class="install" id="installer">
    <div class="wrap">
      <h2>${t.installTitle}</h2>
      ${STORES.chrome ? "" : `<p class="intro">${t.storeSoon}</p>`}
      <div class="ways">
        <div><h3>${t.chrome}</h3>${chrome}</div>
        <div><h3>${t.safari}</h3>${safari}</div>
      </div>
    </div>
  </section>
</main>
<footer><div class="wrap"><span>${t.footer} <a href="https://www.exchangerate-api.com">Exchange Rate API</a></span><a href="${REPO}/blob/main/LICENSE">${t.license}</a><a href="${REPO}">GitHub</a></div></footer>
<script type="application/json" id="rates">${JSON.stringify({ rates, locale: t.locale })}</script>
<script src="${base}currencies.js"></script>
<script src="${base}prices.js"></script>
<script src="${base}demo.js"></script>
</body>
</html>
`;
}

mkdirSync(at("docs/images/"), { recursive: true });
mkdirSync(at("docs/en/"), { recursive: true });
for (const [from, to] of [
  ["design/tokens.css", "tokens.css"], ["site/style.css", "style.css"], ["site/demo.js", "demo.js"],
  ["extension/core/currencies.js", "currencies.js"], ["extension/core/prices.js", "prices.js"],
  ["design/logo/icon.svg", "images/icon.svg"], ["design/logo/logo-ink.svg", "images/logo.svg"],
]) copyFileSync(at(from), at(`docs/${to}`));
writeFileSync(at("docs/.nojekyll"), "");
for (const [lang, t] of Object.entries(texts)) writeFileSync(at(`docs/${t.path}index.html`), page(lang, t));
console.log("Site construit dans docs/");
