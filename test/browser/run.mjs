// Test dans un vrai Chrome, sans dépendance :
//   CHROME=/chemin/vers/Chrome-for-Testing node test/browser/run.mjs [dossier de captures]
// (Chrome grand public ignore --load-extension : utiliser Chrome for Testing ou Chromium.)
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const extension = fileURLToPath(new URL("../../extension", import.meta.url)).replace(/\/$/, "");
const shots = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createServer((request, response) => {
  // Script tiers qui ne répond jamais, et page géante.
  if (request.url === "/never.js") return;
  if (request.url === "/stuck" || request.url === "/huge") {
    response.setHeader("content-type", "text/html");
    response.end(request.url === "/stuck"
      ? `<html lang="en"><p id="p">Only $25</p><script defer src="/never.js"></script></html>`
      : `<html lang="en">${Array.from({ length: 5000 }, (_, i) => `<div><b>Item ${i}</b><p>From $${i + 1}.50 each</p></div>`).join("")}</html>`);
    return;
  }
  const css = request.url.endsWith(".css");
  response.setHeader("content-type", css ? "text/css" : "text/html");
  // Politique stricte, sans style en ligne : l'étiquette doit s'afficher malgré elle.
  response.setHeader("content-security-policy", "default-src 'self'; script-src 'unsafe-inline'");
  response.end(readFileSync(new URL(css ? "fixture.css" : "fixture.html", import.meta.url)));
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const profile = mkdtempSync(join(tmpdir(), "prixy-"));
const chrome = spawn(process.env.CHROME, [
  "--headless=new", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--lang=fr-FR",
  "--accept-lang=fr-FR", `--load-extension=${extension}`, "--window-size=900,1000", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, LANGUAGE: "fr" } });

const endpoint = await new Promise((r) => {
  let log = "";
  chrome.stderr.on("data", (d) => { const m = (log += d).match(/ws:\/\/\S+/); if (m) r(m[0]); });
});
const socket = new WebSocket(endpoint);
await new Promise((r) => socket.addEventListener("open", r));
let id = 0;
const waiting = new Map();
socket.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  if (m.error) console.error(m.error);
  waiting.get(m.id)?.(m.result);
});
const send = (method, params = {}, sessionId) =>
  new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params, sessionId })); });

async function open(address, size) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  if (size) await send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 2, mobile: false }, sessionId);
  await send("Page.navigate", { url: address }, sessionId);
  await wait(1500);
  return {
    async run(expression) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    },
    async shot(name) {
      if (!shots) return;
      const { data } = await send("Page.captureScreenshot", {}, sessionId);
      writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
    },
    dark: (on) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: on ? "dark" : "light" }] }, sessionId),
    before: (source) => send("Page.addScriptToEvaluateOnNewDocument", { source }, sessionId),
    front: () => send("Target.activateTarget", { targetId }),
  };
}

let failures = 0;
const check = (name, actual, expected) => {
  try { assert.deepEqual(actual, expected); console.log("✔", name); }
  catch (e) { failures++; console.log("✖", name, "\n", e.message); }
};

try {
  // Chrome dérive l'identifiant d'une extension non empaquetée de son chemin.
  const hash = createHash("sha256").update(realpathSync(extension)).digest("hex").slice(0, 32);
  const extensionId = [...hash].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
  const extensionUrl = `chrome-extension://${extensionId}/`;
  await wait(1500);

  // Taux figés, pour des résultats stables et sans réseau.
  const popup = await open(`${extensionUrl}popup/popup.html`, { width: 320, height: 640 });
  const freeze = (extra) => popup.run(`chrome.storage.local.set(${JSON.stringify({
    rates: { rates: { EUR: 1, USD: 1.25, GBP: 0.8, JPY: 160, CAD: 1.6, THB: 40 }, date: Date.now(), fetchedAt: Date.now() }, ...extra,
  })})`);
  await freeze({ currency: "EUR" });

  const page = await open(url, { width: 900, height: 900 });
  const labels = (css) => page.run(`[...document.querySelector(${JSON.stringify(css)}).querySelectorAll("prixy-price")].map(e => e.shadowRoot.querySelector("span").dataset.price.replace(/\\s/g, " "))`);
  const text = (css) => page.run(`document.querySelector(${JSON.stringify(css)}).textContent.replace(/[\\u00a0\\u202f]/g, " ")`);

  check("paragraphe", await labels("#para"), ["20,00 €", "1 040 €", "50,00 €"]);
  check("texte du paragraphe intact", await text("#para"), "Tickets cost $25 online, or $1,299.99 for the £40 upgrade.");
  check("prix simple", await labels("#simple"), ["39,92 €"]);
  check("prix façon Amazon, une seule étiquette", await labels("#amazon"), ["10,39 €"]);
  check("centimes en exposant", await labels("#sup"), ["15,96 €"]);
  check("fourchette", await labels("#range"), ["8,00 € – 16,00 €"]);
  check("yen", await labels("#yen"), ["80,00 €"]);
  check("déjà en euros", await labels("#euro"), []);
  check("faux positifs et code", await labels("#none"), []);
  check("diapo hors champ d'un carrousel", await labels("#slide"), ["24,00 €"]);
  check("prix barré, étiquette discrète", await page.run(`document.querySelector("#old prixy-price").hasAttribute("old")`), true);
  check("pastille trop petite : remplacé sur place", [await text("#pill"), await page.run(`document.querySelector("#pill b").title.includes("$80")`)], ["-64,00 €", true]);
  check("prix écrit deux fois, une étiquette", await labels("#twin"), ["72,00 €"]);
  check("chiffres barrés un par un", await page.run(`document.querySelector("#digits prixy-price").hasAttribute("old")`), true);
  check("fiche étroite : étiquette sous le prix", [await text("#narrow"), await labels("#narrow"), await page.run(`document.querySelector("#narrow p + prixy-price") !== null`)], ["¥4,129,850", ["25 812 €"], true]);
  check("loyers « /Mois » en deux balises", await labels("#rent"), ["800,00 €", "189 000 €"]);
  check("prix par nuit en quatre balises", await labels("#night"), ["96,00 €"]);
  check("zone que le site exclut", await labels("#off"), []);
  check("composant web", await page.run(`document.querySelector("#shadow").shadowRoot.querySelectorAll("prixy-price").length`), 1);
  await page.shot("page-beside");

  await page.run(`document.querySelector("#live").innerHTML = "Now <b>$50</b>"; document.querySelector("#react").firstChild.nodeValue = "$20"; document.querySelector("#narrow p").innerHTML = "<font><font>4 129 850 yens</font></font>"; document.querySelector("#para").firstChild.nodeValue = "Now $100 only"`);
  await wait(500);
  check("page traduite : « yens » en toutes lettres", [await labels("#narrow"), await page.run(`document.querySelector("#narrow p + prixy-price") !== null`)], [["25 812 €"], true]);
  check("étiquette orpheline retirée", await labels("#stray"), ["8,00 €"]);
  check("aucun texte à traduire dans l'étiquette", await page.run(`(() => { const r = document.querySelector("#simple prixy-price").shadowRoot; return [r.textContent, getComputedStyle(r.firstChild, "::before").content.replace(/\\s/g, " "), r.firstChild.getBoundingClientRect().width > 30]; })()`), ["", '"39,92 €"', true]);
  check("étiquettes protégées des traducteurs", await page.run(`[...document.querySelectorAll("prixy-price")].every((l) => !l.translate && l.classList.contains("notranslate"))`), true);
  await page.run(`(() => { const p = document.querySelector("#stray"); const label = p.querySelector("prixy-price"); p.firstChild.nodeValue = "Only $20"; setTimeout(() => p.append(label), 300); })()`);
  await wait(800);
  check("étiquette retirée puis remise par le site", await labels("#stray"), ["16,00 €"]);
  check("contenu ajouté après coup", await labels("#live"), ["40,00 €"]);
  check("prix modifié par le site", await labels("#react"), ["16,00 €"]);
  check("texte découpé puis réécrit par le site", await text("#para"), "Now $100 only");

  await freeze({ mode: "replace" });
  await wait(500);
  check("à la place", await text("#simple"), "39,92 €");
  check("à la place, unité conservée", [await text("#rent"), await text("#night")], ["800,00 € /Mois 189 000 € ", "From 96,00 €/night"]);
  check("à la place, original au survol", await page.run(`document.querySelector("#simple").title.includes("$49.90")`), true);
  check("à la place, prix éclaté", await text("#sup"), "15,96 €");
  check("plus aucune étiquette", await page.run(`document.querySelectorAll("prixy-price").length`), 0);
  await page.shot("page-replace");

  const [stuck, huge] = await Promise.all([open(`${url}stuck`), open(`${url}huge`)]);
  await wait(4500);
  const count = `document.querySelectorAll("prixy-price").length`;
  await freeze({ mode: "beside" });
  await wait(1500);
  check("page bloquée en chargement", [await stuck.run("document.readyState"), await stuck.run(count)], ["interactive", 1]);
  check("page de 5 000 prix", await huge.run(count), 5000);
  const longest = await huge.run(`new Promise((done) => {
    const spans = [];
    new PerformanceObserver((l) => spans.push(...l.getEntries().map((e) => e.duration))).observe({ type: "longtask", buffered: true });
    setTimeout(() => done(Math.round(Math.max(0, ...spans))), 300);
  })`);
  console.log(`  (plus long blocage sur 5 000 prix : ${longest} ms)`);

  await freeze({ mode: "beside", pausedHosts: ["127.0.0.1"] });
  await wait(500);
  check("site en pause : page rendue telle quelle", [await text("#sup"), await text("#simple"), await labels("#simple")], ["$1995", "$49.90", []]);

  check("infobulles retirées", await page.run(`document.querySelectorAll("[title]").length`), 0);
  check("fiche étroite rendue telle quelle", await page.run(`document.querySelector("#narrow").innerHTML`), "<p><font><font>4 129 850 yens</font></font></p>");
  check("5 000 prix retirés sans trace", [await huge.run(count), await huge.run(`document.querySelectorAll("p")[41].childNodes.length + document.querySelectorAll("p")[41].textContent`)], [0, "1From $42.50 each"]);

  await freeze({ pausedHosts: [], signs: { "127.0.0.1": { $: "CAD" } } });
  await wait(500);
  check("$ déclaré canadien sur ce site", await labels("#simple"), ["31,19 €"]);

  // La popup, avec une vraie page derrière elle.
  await freeze({ signs: {} });
  await wait(300);
  await popup.front();
  await popup.before(`
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async () => (await query({})).sort((a, b) => a.id - b.id).slice(2, 3);
  `);
  await popup.run("location.reload()");
  await wait(1200);
  check("popup : état de la page", await popup.run(`document.querySelector("#status").textContent`), "19 prix convertis");
  check("popup : devise", await popup.run(`document.querySelector("#code").textContent`), "EUR");
  check("popup : calcul", await popup.run(`document.querySelector("#result").textContent.replace(/\\s/g, " ")`), "= 80,00 €");
  await popup.run(`document.querySelector("#swap").click()`);
  check("popup : sens inversé", await popup.run(`document.querySelector("#result").textContent.replace(/[\\s]/g, " ")`), "100,00 € = 125,00 $");
  await popup.run(`document.querySelector("#swap").click()`);
  await popup.dark(false);
  await popup.shot("popup-light");
  await popup.dark(true);
  await popup.shot("popup-dark");
  await popup.run(`chrome.tabs.create = async ({ url }) => { window.opened = url; }; document.querySelector("#report summary").click()`);
  await wait(200);
  const report = await popup.run(`document.querySelector("#report-text").value`);
  check("signalement : site, devise et version, sans l'adresse complète", [report.includes("Site : 127.0.0.1\n"), report.includes("Ma devise : EUR"), /Prixy \d+\.\d+\.\d+$/.test(report)], [true, true, true]);
  check("signalement : rien ne s'ouvre avant le clic", await popup.run(`window.opened ?? null`), null);
  await popup.run(`document.querySelector("#report-text").value = "Prix & co : 25 €"; document.querySelector("#report-send").click()`);
  check("signalement : GitHub reçoit le texte relu", await popup.run(`(() => { const u = new URL(window.opened); return [u.origin + u.pathname, u.searchParams.get("body")]; })()`), ["https://github.com/Firmirsa/Prixy/issues/new", "Prix & co : 25 €"]);
  await popup.run(`document.querySelector("#report-text").value = ${JSON.stringify(report)}`);
  await popup.shot("popup-report");
  await popup.before(`chrome.tabs.sendMessage = async () => { throw new Error("aucun script"); }`);
  await popup.run("location.reload()");
  await wait(800);
  check("popup : propose de recharger", await popup.run(`!document.querySelector("#reload").hidden`), true);
  await popup.dark(false);
  await popup.shot("popup-reload");
} finally {
  socket.close();
  chrome.kill();
  server.close();
  await wait(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
console.log(failures ? `${failures} échec(s)` : "Tout passe.");
process.exit(failures ? 1 : 0);
