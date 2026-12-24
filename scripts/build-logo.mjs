// Fabrique tous les fichiers du logo à partir d'une seule définition.
//   node scripts/build-logo.mjs            → SVG
//   CHROME=/chemin/chrome node scripts/build-logo.mjs → SVG + PNG des icônes
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const YELLOW = "#ffd02e", INK = "#17211d", PAPER = "#f7f8f3";

// La pièce coupée : moitié gauche étirée en jambage, moitié droite remontée. Ensemble : un P.
const coin = (fill) =>
  `<g transform="translate(64 64) scale(1.12) translate(-70 -64)" fill="${fill}">` +
  `<path d="M61 24a35 35 0 0 0-24 33v51h24z"/><path d="M67 20a36 36 0 0 1 0 72z"/></g>`;

const svg = (w, h, body, label = "Prixy") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>\n`;

const icon = svg(128, 128, `<rect width="128" height="128" rx="30" fill="${YELLOW}"/>${coin(INK)}`);
// Le Chrome Web Store demande un dessin de 96 px dans une image de 128 px.
const storeIcon = svg(128, 128, `<g transform="translate(16 16) scale(.75)"><rect width="128" height="128" rx="30" fill="${YELLOW}"/>${coin(INK)}</g>`);
const appIcon = svg(128, 128, `<rect width="128" height="128" fill="${YELLOW}"/>${coin(INK)}`);

// Lettres du mot : cercles et traits seulement, comme des pièces et des tranches.
const W = 15, R = 25, TOP = 40, MID = TOP + R, BASE = TOP + 2 * R;
function wordmark(color) {
  let x = W / 2;
  const out = [];
  const stem = (y1, y2) => out.push(`<path d="M${x} ${y1}V${y2}"/>`);
  const ring = (cx) => out.push(`<circle cx="${cx}" cy="${MID}" r="${R}"/>`);
  const edge = W / 2, gap = 11 + W;
  const p = () => { stem(TOP - edge, BASE + 32); ring(x + R); x += 2 * R + gap; };
  const i = () => { stem(TOP - edge, BASE + edge); out.push(`<circle cx="${x}" cy="17" r="${W / 2 + 2}" fill="${color}" stroke="none"/>`); x += edge + 9; };
  const r = () => {
    out.push(`<path d="M${x} ${TOP - edge}V${BASE + edge}M${x} ${TOP + 22}a22 22 0 0 1 22 -22h5"/>`);
    x += 27 + 9 + edge;
  };
  const cross = () => {
    // Diagonales coupées à plat, en haut et en bas, comme les jambages.
    const top = TOP - edge, bottom = BASE + edge, wide = 48, cut = W * 1.24;
    const bar = (from, to) => `M${from} ${top}h${cut}L${to + cut} ${bottom}h${-cut}z`;
    out.push(`<path fill="${color}" stroke="none" d="${bar(x, x + wide - cut + 6)}${bar(x + wide - cut + 6, x)}"/>`);
    x += wide + 6 + 10 + edge;
  };
  const y = () => {
    const r = 21;
    out.push(`<path d="M${x} ${TOP - edge}V${BASE - r}a${r} ${r} 0 0 0 ${2 * r} 0"/>`);
    x += 2 * r;
    out.push(`<path d="M${x} ${TOP - edge}V${BASE + 7}A${r} 21 0 0 1 ${x - 2 * r + 3} ${BASE + 17}"/>`);
    x += edge;
  };
  [p, r, i, cross, y].forEach((letter) => letter());
  return { width: Math.ceil(x), body: `<g fill="none" stroke="${color}" stroke-width="${W}">${out.join("")}</g>` };
}

const word = (color) => { const w = wordmark(color); return svg(w.width, 128, w.body); };
const lockup = (color) => {
  const w = wordmark(color);
  return svg(w.width + 160, 128, `<rect width="128" height="128" rx="30" fill="${YELLOW}"/>${coin(INK)}<g transform="translate(160 0)">${w.body}</g>`);
};

const files = {
  "design/logo/icon.svg": icon,
  "design/logo/icon-square.svg": appIcon,
  "design/logo/mark-ink.svg": svg(128, 128, coin(INK)),
  "design/logo/mark-paper.svg": svg(128, 128, coin(PAPER)),
  "design/logo/wordmark-ink.svg": word(INK),
  "design/logo/wordmark-paper.svg": word(PAPER),
  "design/logo/logo-ink.svg": lockup(INK),
  "design/logo/logo-paper.svg": lockup(PAPER),
  "extension/popup/wordmark.svg": word(INK),
};
for (const [path, content] of Object.entries(files)) writeFileSync(join(root, path), content);

if (process.env.CHROME) {
  const dir = mkdtempSync(join(tmpdir(), "prixy-"));
  // Sans écran, Chrome coupe le bas des petites fenêtres : 96 et 128 px sont dessinés en grand puis réduits.
  const png = (source, wanted, target) => {
    const size = [96, 128].includes(wanted) ? wanted * 8 : wanted;
    const page = join(dir, "page.html");
    writeFileSync(page, `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
    execFileSync(process.env.CHROME, ["--headless=new", "--no-first-run", `--user-data-dir=${join(dir, "profile")}`,
      "--default-background-color=00000000", "--hide-scrollbars", `--window-size=${size},${size}`,
      `--screenshot=${join(root, target)}`, `file://${page}`], { stdio: "ignore" });
    if (size !== wanted) execFileSync("sips", ["-z", wanted, wanted, join(root, target)].map(String), { stdio: "ignore" });
  };
  for (const size of [16, 32, 48, 96, 128, 256, 512]) png(size === 128 ? storeIcon : icon, size, `extension/icons/${size}.png`);
  png(appIcon, 1024, "design/logo/app-icon-1024.png");
  rmSync(dir, { recursive: true, force: true });
}
