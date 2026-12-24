// Taux de change : téléchargés au plus deux fois par jour, gardés en cache.
// La seule requête réseau de l'extension part d'ici et ne dit rien de la page lue.
const api = globalThis.browser ?? globalThis.chrome;
const MAX_AGE = 12 * 3600 * 1000;
const RETRY_DELAY = 5 * 60 * 1000;

const SOURCES = [
  {
    url: "https://open.er-api.com/v6/latest/EUR",
    read: (d) => d.result === "success" && { rates: d.rates, date: d.time_last_update_unix * 1000 },
  },
  {
    // Secours : Banque centrale européenne, une trentaine de devises.
    url: "https://api.frankfurter.dev/v1/latest?base=EUR",
    read: (d) => d.rates && { rates: { ...d.rates, EUR: 1 }, date: Date.parse(d.date) },
  },
];

async function download() {
  for (const { url, read } of SOURCES) {
    try {
      const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      const result = read(await response.json());
      if (result && result.rates.USD > 0) return { ...result, fetchedAt: Date.now() };
    } catch {
      // Source injoignable : on essaie la suivante.
    }
  }
  return null;
}

let pending = null;

async function getRates() {
  const { rates: cached, ratesTriedAt = 0 } = await api.storage.local.get(["rates", "ratesTriedAt"]);
  const fresh = cached && Date.now() - cached.fetchedAt < MAX_AGE;
  if (fresh || (cached && Date.now() - ratesTriedAt < RETRY_DELAY)) return cached;

  pending ??= download().finally(() => { pending = null; });
  const latest = await pending;
  await api.storage.local.set(latest ? { rates: latest, ratesTriedAt: Date.now() } : { ratesTriedAt: Date.now() });
  // Hors ligne : mieux vaut un taux d'hier que rien.
  return latest || cached || null;
}

api.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type !== "rates") return false;
  getRates().then(reply, () => reply(null));
  return true;
});

api.runtime.onInstalled.addListener(() => { getRates(); });
