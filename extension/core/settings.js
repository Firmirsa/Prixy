// Réglages, avec leurs valeurs par défaut. Tout reste dans le navigateur.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;

  const DEFAULTS = {
    currency: null,     // null = déduite de la langue du navigateur
    mode: "beside",     // "beside" (étiquette à côté) ou "replace" (à la place)
    pausedHosts: [],
    signs: {},          // { "exemple.com": { "$": "CAD" } }
  };

  function defaultCurrency() {
    for (const locale of navigator.languages || [navigator.language]) {
      const currency = globalThis.Prixy.currencyFromLocale(locale);
      if (currency) return currency;
    }
    return "EUR";
  }

  async function loadSettings() {
    const stored = await api.storage.local.get(DEFAULTS);
    return { ...stored, currency: stored.currency || defaultCurrency() };
  }

  Object.assign(globalThis.Prixy, {
    api, loadSettings,
    saveSettings: (patch) => api.storage.local.set(patch),
    SETTING_KEYS: Object.keys(DEFAULTS),
  });
})();
