// Images du Chrome Web Store, dans store/images/ :
//   CHROME=/chemin/vers/Chrome-for-Testing npm run store
// Les étiquettes et la popup viennent de la vraie extension, avec les taux de site/rates.json.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import SHOP from "../site/shop.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "store/images");
mkdirSync(out, { recursive: true });
const read = (path) => readFileSync(join(root, path), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { rates, date } = JSON.parse(read("site/rates.json"));

const TEXTS = {
  fr: {
    accept: "fr-FR", currency: "EUR",
    shop: "Les prix étrangers,<br>dans ta devise", formats: "Il lit les prix<br>comme ils sont écrits",
    popup: "Tout se règle<br>en un clic", popupText: "Ta devise, l’affichage, une pause sur le site ouvert et une conversion rapide.",
    replace: "À côté du prix,<br>ou à sa place",
    rows: [["ko", "세라믹 머그컵", "₩18,000"], ["en", "Oak bookcase", "$129.99", "$179.00"], ["en", "One-bedroom condo", "32,000 THB/month"], ["en", "Stoneware teapot", "£24.50"]],
  },
  en: {
    accept: "en-US", currency: "USD",
    shop: "Foreign prices,<br>in your currency", formats: "It reads prices<br>the way they’re written",
    popup: "One click for<br>every setting", popupText: "Your currency, the display, a pause for the site you’re on, and a quick converter.",
    replace: "Beside the price,<br>or instead of it",
    rows: [["ko", "세라믹 머그컵", "₩18,000"], ["fr", "Bibliothèque en chêne", "129,99 €", "179,00 €"], ["en", "One-bedroom condo", "32,000 THB/month"], ["en", "Stoneware teapot", "£24.50"]],
  },
};

const STYLE = `${read("design/tokens.css")}
* { box-sizing: border-box; margin: 0; }
body { width: 1280px; height: 800px; overflow: hidden; background: var(--jonquille); color: var(--encre); font-family: var(--police); color-scheme: light; }
h1 { font-size: 72px; line-height: 1; letter-spacing: -.045em; font-weight: 800; padding: 44px 64px 40px; }
.browser { margin: 0 64px; height: 620px; border: 3px solid var(--encre); border-radius: 18px; background: #fff; overflow: hidden; }
.chrome { padding: 12px 18px; background: #e6e8e3; }
.chrome span { display: block; padding: 7px 18px; border-radius: 99px; background: #fff; color: #56625c; font-size: 18px; }
.shop { padding: 26px 36px; font-family: Georgia, serif; color: #1d2430; }
.shop > b { font-size: 34px; }
.shop ul { list-style: none; padding: 0; margin-top: 20px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px; }
.shop svg { display: block; width: 100%; height: 290px; background: #eef0f3; border-radius: 5px; margin-bottom: 16px; }
.shop .item { font-size: 21px; }
.shop .now { font-size: 26px; font-weight: 700; margin-top: 4px; }
.shop s { display: block; font-size: 19px; color: #56606e; margin-top: 4px; }
.rows { list-style: none; padding: 12px 44px; }
.rows li { display: flex; align-items: center; height: 146px; border-bottom: 2px solid #d9ddd3; font-size: 28px; font-weight: 600; }
.rows li:last-child { border: 0; }
.rows div { margin-left: auto; text-align: right; }
.rows p { font-size: 46px; font-weight: 700; letter-spacing: -.02em; }
.rows s { font-size: 24px; color: #56625c; font-weight: 500; }
.set { display: grid; grid-template-columns: 1fr 380px; gap: 72px; padding: 0 96px 0 64px; height: 800px; align-items: center; }
.set h1 { padding: 0 0 28px; font-size: 80px; }
.set p { font-size: 30px; line-height: 1.4; max-width: 18em; }
.set img { display: block; width: 380px; border: 3px solid var(--encre); border-radius: 16px; }`;

const shop = `<div class="browser"><div class="chrome"><span>kumo-stationery.example</span></div><div class="shop"><b>Kumo</b><ul>${SHOP.map(([name, art, now, , was]) =>
  `<li><svg viewBox="0 0 200 150">${art}</svg><div class="item">${name}</div><div class="now">${now}</div>${was ? `<s>${was}</s>` : ""}</li>`).join("")}</ul></div></div>`;
const rows = (t) => `<div class="browser"><ul class="rows">${t.rows.map(([lang, name, now, was]) =>
  `<li lang="${lang}">${name}<div>${was ? `<s>${was}</s>` : ""}<p>${now}</p></div></li>`).join("")}</ul></div>`;
const html = (body) => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><style>${STYLE}</style>${body}</html>`;

// Visuels de marque, sans texte à traduire : le mot dans une étiquette.
const promo = (w, h) => html(`<style>body{width:${w}px;height:${h}px;display:grid;place-items:center}
  .tag{background:var(--encre);clip-path:polygon(16% 0,100% 0,100% 100%,16% 100%,0 50%);width:${h * 1.25}px;height:${h * .56}px;display:grid;place-items:center;padding-left:12%}
  .tag svg{width:${h * .78}px;display:block}</style><div class="tag">${read("design/logo/wordmark-paper.svg").replaceAll("#f7f8f3", "#ffd02e")}</div>`);

async function browser(lang) {
  const t = TEXTS[lang];
  const temp = mkdtempSync(join(tmpdir(), "prixy-store-"));
  // Copie de l'extension dans une seule langue : la popup suit, quelle que soit la langue du Mac.
  const extension = join(temp, "extension");
  cpSync(join(root, "extension"), extension, { recursive: true });
  rmSync(join(extension, "_locales", lang === "fr" ? "en" : "fr"), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));
  writeFileSync(join(extension, "manifest.json"), JSON.stringify({ ...manifest, default_locale: lang }));

  const pages = {};
  const server = createServer((request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(pages[request.url] ?? "");
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const chrome = spawn(process.env.CHROME, ["--headless=new", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${join(temp, "profile")}`,
    `--lang=${t.accept}`, `--accept-lang=${t.accept}`, `--load-extension=${extension}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const endpoint = await new Promise((r) => {
      let log = "";
      chrome.stderr.on("data", (d) => { const m = (log += d).match(/ws:\/\/\S+/); if (m) r(m[0]); });
    });
    const socket = new WebSocket(endpoint);
    await new Promise((r) => socket.addEventListener("open", r));
    let id = 0;
    const waiting = new Map();
    socket.addEventListener("message", ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m.result); });
    const send = (method, params = {}, sessionId) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params, sessionId })); });

    const open = async (url, width, height, scale = 1) => {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      await send("Page.enable", {}, sessionId);
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false }, sessionId);
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, sessionId);
      await send("Target.activateTarget", { targetId });
      await send("Page.navigate", { url }, sessionId);
      await wait(1200);
      return {
        run: async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId)).result.value,
        shot: async () => {
          await send("Target.activateTarget", { targetId });
          return Buffer.from((await send("Page.captureScreenshot", {}, sessionId)).data, "base64");
        },
      };
    };
    const local = (path) => `http://127.0.0.1:${server.address().port}${path}`;
    const capture = async (name, body, width = 1280, height = 800) => {
      pages[`/${name}`] = body;
      const page = await open(local(`/${name}`), width, height);
      writeFileSync(join(out, `${name}.png`), await page.shot());
      const seen = await page.run(`JSON.stringify([...document.querySelectorAll("prixy-price")].map(e => e.shadowRoot.querySelector("span").dataset.price))`);
      console.log(name, seen);
    };

    await wait(1000);
    const hash = createHash("sha256").update(realpathSync(extension)).digest("hex").slice(0, 32);
    const popupUrl = `chrome-extension://${[...hash].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("")}/popup/popup.html`;
    const popup = await open(popupUrl, 320, 640, 2);
    const set = (values) => popup.run(`chrome.storage.local.set(${JSON.stringify(values)})`);
    await set({ rates: { rates, date, fetchedAt: Date.now() }, currency: t.currency, mode: "beside" });

    await capture(`${lang}-1-boutique`, html(`<h1>${t.shop}</h1>${shop}`));
    await capture(`${lang}-2-formats`, html(`<h1>${t.formats}</h1>${rows(t)}`));

    // La popup, ouverte dans un onglet, interroge l'onglet de la boutique comme elle le ferait en vrai.
    await popup.run(`(async () => {
      const [tab] = (await chrome.tabs.query({})).sort((a, b) => a.id - b.id).slice(2, 3);
      chrome.tabs.query = async () => [tab];
      document.querySelector("#swap").click(); document.querySelector("#swap").click();
    })()`);
    await popup.run(`(() => { const e = document.querySelector("[name=mode]:checked"); e.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await wait(900);
    const image = (await popup.shot()).toString("base64");
    console.log(lang, "popup :", await popup.run(`document.querySelector("#status").textContent`));
    await capture(`${lang}-3-reglages`, html(`<div class="set"><div><h1>${t.popup}</h1><p>${t.popupText}</p></div><img src="data:image/png;base64,${image}"></div>`));

    await set({ mode: "replace" });
    await capture(`${lang}-4-a-la-place`, html(`<h1>${t.replace}</h1>${shop}`));
    if (lang === "fr") {
      await capture("promo-440x280", promo(440, 280), 440, 280);
      await capture("promo-1400x560", promo(1400, 560), 1400, 560);
    }
    socket.close();
  } finally {
    chrome.kill();
    server.close();
    await wait(300);
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

await Promise.all(Object.keys(TEXTS).map(browser));
