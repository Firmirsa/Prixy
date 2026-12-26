(async () => {
  const P = globalThis.Prixy;
  const { api } = P;
  const $ = (id) => document.getElementById(id);
  const t = (key, ...args) => api.i18n.getMessage(key, args.map(String));
  const locale = navigator.language;

  document.documentElement.lang = api.i18n.getUILanguage();
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-label]")) el.ariaLabel = t(el.dataset.i18nLabel);

  const names = new Intl.DisplayNames(locale, { type: "currency" });
  const nameOf = (code) => { const n = names.of(code); return n[0].toUpperCase() + n.slice(1); };
  const symbolOf = (code) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
      .formatToParts(1).find((p) => p.type === "currency").value;
  // Les devises les plus courantes en tête, le reste par ordre alphabétique.
  const codes = [...P.CODES.slice(0, 10), ...P.CODES.slice(10).sort()];
  const fill = (select, list, label) => select.replaceChildren(...list.map((c) => new Option(label(c), c)));

  const settings = await P.loadSettings();
  const save = (patch) => { Object.assign(settings, patch); return P.saveSettings(patch); };
  let rates = null;
  let reversed = false; // conversion rapide : de ma devise vers l'autre
  let reloaded = false;
  let page = null;

  // ---------- Devise et exemples ----------

  function convertText(text) {
    const price = P.findPrices(text, { overrides: { $: "USD" } })[0];
    return price && rates ? P.convertPrice(price, settings.currency, rates.rates, locale) || P.format(price.amount, price.currency, locale) : "…";
  }

  function showCurrency() {
    const code = settings.currency;
    const symbol = symbolOf(code);
    $("currency").value = code;
    $("code").textContent = code;
    $("symbol").textContent = symbol === code ? "" : symbol;
    $("name").textContent = nameOf(code);
    $("sample-beside").textContent = $("sample-replace").textContent = convertText("$25");
    showResult();
  }

  function showResult() {
    const [from, to] = reversed ? [settings.currency, $("from").value] : [$("from").value, settings.currency];
    const amount = P.parseNumber($("amount").value, from, locale);
    const value = rates && Number.isFinite(amount) ? P.convert(amount, from, to, rates.rates) : null;
    $("result").textContent = value === null ? "" : `${reversed ? `${P.format(amount, from, locale)} ` : ""}= ${P.format(value, to, locale)}`;
  }

  // ---------- Page en cours ----------

  async function askPage() {
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      return (await api.tabs.sendMessage(tab.id, { type: "status" }, { frameId: 0 })) || null;
    } catch {
      return null; // page interne du navigateur, ou onglet ouvert avant l'installation
    }
  }

  function showPage() {
    const enabled = page && !settings.pausedHosts.includes(page.host);
    $("enabled").disabled = !page;
    $("enabled").checked = Boolean(enabled);
    const failed = !rates;
    $("reload").hidden = Boolean(page) || reloaded;
    $("status").classList.toggle("error", failed);
    $("status").textContent =
      failed ? t("noRates")
      : !page ? t(reloaded ? "unavailable" : "unavailableHint")
      : !enabled ? t("paused")
      : page.count === 0 ? t("countNone")
      : page.count === 1 ? t("countOne") : t("countMany", page.count);

    const signs = enabled ? Object.entries(page.ambiguous).filter(([s]) => P.AMBIGUOUS[s].options.length > 1) : [];
    $("signs").replaceChildren(...signs.map(([sign, currency]) => {
      const row = document.createElement("label");
      row.className = "row";
      const text = document.createElement("span");
      text.textContent = t("signMeans", sign);
      const select = document.createElement("select");
      fill(select, P.AMBIGUOUS[sign].options, (c) => c);
      select.value = currency;
      select.addEventListener("change", async () => {
        const forHost = { ...settings.signs[page.host], [sign]: select.value };
        await save({ signs: { ...settings.signs, [page.host]: forHost } });
        refreshSoon();
      });
      row.append(text, select);
      return row;
    }));
  }

  // La page relit tout après un changement de réglage : on lui laisse un instant.
  let timer;
  function refreshSoon() {
    clearTimeout(timer);
    timer = setTimeout(async () => { page = (await askPage()) || page; showPage(); }, 350);
  }

  // ---------- Signaler un prix mal lu ----------

  // Rien ne part d'ici tout seul : la personne relit et corrige le texte, puis
  // GitHub s'ouvre avec ce texte prérempli, et c'est elle qui publie.
  function fillReport() {
    if (!$("report").open || $("report-text").value) return;
    $("report-text").value = t("reportBody", page?.host || "", settings.currency, api.runtime.getManifest().version);
  }
  const reportUrl = () =>
    `https://github.com/Firmirsa/Prixy/issues/new?${new URLSearchParams({ title: t("reportSubject"), body: $("report-text").value })}`;

  // ---------- Démarrage ----------

  fill($("currency"), codes, (c) => `${c} · ${nameOf(c)}`);
  fill($("from"), codes, (c) => c);
  $("from").value = settings.currency === "USD" ? "EUR" : "USD";
  document.querySelector(`[name=mode][value=${settings.mode}]`).checked = true;

  $("currency").addEventListener("change", async (e) => { await save({ currency: e.target.value }); showCurrency(); refreshSoon(); });
  $("amount").addEventListener("input", showResult);
  $("from").addEventListener("change", showResult);
  $("report").addEventListener("toggle", () => {
    fillReport();
    if ($("report").open) $("report-send").scrollIntoView({ block: "end" });
  });
  $("report-send").addEventListener("click", () => api.tabs.create({ url: reportUrl() }));
  $("swap").addEventListener("click", () => { reversed = !reversed; showResult(); });
  // Onglet ouvert avant l'installation : le script n'y est pas encore.
  $("reload").addEventListener("click", async () => {
    $("reload").disabled = true;
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    await api.tabs.reload(tab.id);
    for (let i = 0; i < 12 && !page; i++) {
      await new Promise((done) => setTimeout(done, 500));
      page = await askPage();
    }
    reloaded = true;
    showPage();
    if (page) refreshSoon();
  });
  for (const radio of document.querySelectorAll("[name=mode]"))
    radio.addEventListener("change", async () => { await save({ mode: radio.value }); refreshSoon(); });
  $("enabled").addEventListener("change", async (e) => {
    const others = settings.pausedHosts.filter((h) => h !== page.host);
    await save({ pausedHosts: e.target.checked ? others : [...others, page.host] });
    showPage();
    refreshSoon();
  });

  showCurrency();
  [rates, page] = await Promise.all([api.runtime.sendMessage({ type: "rates" }).catch(() => null), askPage()]);
  showCurrency();
  showPage();
  if (rates) $("date").textContent = t("ratesFrom", new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(rates.date));
  // La page n'a peut-être pas fini son premier passage.
  if (page && !page.count) refreshSoon();
})();
