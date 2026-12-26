import { test } from "node:test";
import assert from "node:assert/strict";
import "../extension/core/currencies.js";
import "../extension/core/prices.js";

const { findPrices, convertPrice, resolveSign, currencyFromLocale } = globalThis.Prixy;
const read = (text, context) =>
  findPrices(text, context).map((p) => (p.max === null ? [p.amount, p.currency] : [p.amount, p.max, p.currency]));

const CASES = [
  // Formes courantes
  ["$25", [[25, "USD"]]],
  ["Only $1,299.99 today", [[1299.99, "USD"]]],
  ["1.299,99 €", [[1299.99, "EUR"]]],
  ["1 299,99 €", [[1299.99, "EUR"]]],
  ["1\u202f299\u00a0€", [[1299, "EUR"]]],
  ["CHF 1'299.00", [[1299, "CHF"]]],
  ["₹1,00,000", [[100000, "INR"]]],
  ["¥12,800", [[12800, "JPY"]]],
  ["12€99", [[12.99, "EUR"]]],
  ["USD 25 EUR 30", [[25, "USD"], [30, "EUR"]]],
  ["£5 and 10 £", [[5, "GBP"], [10, "GBP"]]],
  ["HK$80, NZ$12.50, R$ 1.299,90", [[80, "HKD"], [12.5, "NZD"], [1299.9, "BRL"]]],
  ["199 zł / 499 Kč", [[199, "PLN"], [499, "CZK"]]],
  ["KWD 1.250", [[1.25, "KWD"]]],
  ["$0.999", [[0.999, "USD"]]],
  // Le code écrit après l'emporte sur le signe
  ["$25.00 CAD", [[25, "CAD"]]],
  // Fourchettes
  ["$10-20", [[10, 20, "USD"]]],
  ["10–20 €", [[10, 20, "EUR"]]],
  ["$10 - $20", [[10, "USD"], [20, "USD"]]],
  // Grands nombres
  ["$25M", [[25e6, "USD"]]],
  ["$1.5 billion", [[1.5e9, "USD"]]],
  ["3 milliards €", [[3e9, "EUR"]]],
  // Devises plus rares
  ["TJS 120", [[120, "TJS"]]],
  ["25 000 FCFA", [[25000, "XOF"]]],
  ["5 000 F CFA", [[5000, "XOF"]]],
  ["KSh 1,500", [[1500, "KES"]]],
  ["N$250 or EC$40", [[250, "NAD"], [40, "XCD"]]],
  ["IQD 25,000", [[25000, "IQD"]]],
  ["LYD 25.500", [[25.5, "LYD"]]],
  // Le mot qui suit n'est pas une devise
  ["$5 TOP", [[5, "USD"]]],
  // À ne pas convertir
  ["TOP 10", []],
  ["CVE 2024", []],
  ["BOB 3", []],
  ["SDG 13", []],
  ["AWG 12", []],
  ["BSD 3", []],
  ["NIO 2", []],
  ["ALL 50 states", []],
  ["TRY 3 days", []],
  ["R 200", []],
  ["Keychron RM7 mouse", []],
  ["100 kr", []],
  ["Chapter 12", []],
  ["$0", []],
  ["model A$AP 25b", []],
  ["25 $foo", []],
  ["2025 EURO", []],
];
for (const [text, expected] of CASES) test(`lit « ${text} »`, () => assert.deepEqual(read(text), expected));

test("le contexte du site lève les ambiguïtés", () => {
  assert.deepEqual(read("$25", { host: "shop.ca" }), [[25, "CAD"]]);
  assert.deepEqual(read("$25", { host: "shop.com.au" }), [[25, "AUD"]]);
  assert.deepEqual(read("$25", { lang: "en-NZ" }), [[25, "NZD"]]);
  assert.deepEqual(read("$25", { host: "shop.ca", declared: "USD" }), [[25, "USD"]]);
  assert.deepEqual(read("$25", { declared: "USD", overrides: { $: "CAD" } }), [[25, "CAD"]]);
  assert.deepEqual(read("100 kr", { host: "butik.se" }), [[100, "SEK"]]);
  assert.deepEqual(read("100 kr.", { host: "butik.dk" }), [[100, "DKK"]]);
  assert.deepEqual(read("1 990 kr", { host: "butik.com", lang: "sv" }), [[1990, "SEK"]]);
  assert.deepEqual(read("RM50", { host: "kedai.com.my" }), [[50, "MYR"]]);
  assert.deepEqual(read("TRY 300", { host: "magaza.com.tr" }), [[300, "TRY"]]);
  assert.equal(resolveSign("$", { host: "startup.co" }), "USD");
});

test("un point suivi de trois chiffres dépend de la langue", () => {
  assert.deepEqual(read("$3.459", { lang: "en" }), [[3.459, "USD"]]);
  assert.deepEqual(read("3.459 $", { lang: "de" }), [[3459, "USD"]]);
});

test("convertit et met en forme", () => {
  const rates = { EUR: 1, USD: 1.25, JPY: 160 };
  const show = (text, to = "EUR") =>
    convertPrice(findPrices(text)[0], to, rates, "fr-FR")?.replace(/\s/g, " ");
  assert.equal(show("$25"), "20,00 €");
  assert.equal(show("$2,500"), "2 000 €");
  assert.equal(show("$10-20"), "8,00 € – 16,00 €");
  assert.equal(show("$25M"), "20 M €");
  assert.equal(show("20 €"), undefined);
  assert.equal(show("£20"), undefined); // taux inconnu : on se tait
  assert.equal(show("10 €", "JPY"), "1 600 ¥");
});

test("devise par défaut selon la langue", () => {
  assert.equal(currencyFromLocale("fr-FR"), "EUR");
  assert.equal(currencyFromLocale("fr-CH"), "CHF");
  assert.equal(currencyFromLocale("en-GB"), "GBP");
  assert.equal(currencyFromLocale("zh-Hant-TW"), "TWD");
  assert.equal(currencyFromLocale("ja"), "JPY");
});

test("devises écrites en toutes lettres", () => {
  assert.deepEqual(read("3 199 850 yens"), [[3199850, "JPY"]]);
  assert.deepEqual(read("4\u00a0789\u00a0850\u00a0yens"), [[4789850, "JPY"]]);
  assert.deepEqual(read("120 US dollars"), [[120, "USD"]]);
  assert.deepEqual(read("30 dollars", { host: "shop.ca" }), [[30, "CAD"]]);
  assert.deepEqual(read("990 couronnes suédoises"), [[990, "SEK"]]);
  assert.deepEqual(read("2 millions de dollars"), []);
  assert.deepEqual(read("Team A 3 won, 5 pounds of rice, 12 livres, euro 2024"), []);
});

test("¥ déplacé au milieu du nombre par un traducteur", () => {
  assert.deepEqual(read("13 929 ¥850"), [[13929850, "JPY"]]);
  assert.deepEqual(read("13\u00a0929\u00a0¥850"), [[13929850, "JPY"]]);
  assert.deepEqual(read("▼¥409100"), [[409100, "JPY"]]);
  assert.deepEqual(read("4 129 850 ¥"), [[4129850, "JPY"]]);
  assert.deepEqual(read("100 ¥, 200 ¥"), [[100, "JPY"], [200, "JPY"]]);
});

test("un code qui est aussi un mot est cru si le site le confirme", () => {
  assert.deepEqual(read("BOB 350", { host: "tienda.com.bo" }), [[350, "BOB"]]);
  assert.deepEqual(read("TOP 10", { host: "liens.to" }), []);
  assert.deepEqual(read("9 500 FCFA", { host: "shop.cm" }), [[9500, "XAF"]]);
  assert.deepEqual(read("FCFA 9 500", { host: "shop.cm" }), []);
});

test("le mot après un prix en dollars reste dans la page", () => {
  assert.equal(findPrices("$5 TOP")[0].text, "$5");
  assert.equal(findPrices("$25.00 CAD")[0].text, "$25.00 CAD");
});

test("chaque pays mène à une devise de la liste, sans doublon", () => {
  const { CODES } = globalThis.Prixy;
  assert.equal(new Set(CODES).size, CODES.length);
  for (const country of "TJ TN ZA BO KE GT NP UZ MZ EC BJ".split(" ")) assert.ok(CODES.includes(currencyFromLocale(`en-${country}`)), country);
});
