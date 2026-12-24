// Parcourt la page, repère les prix étrangers et pose l'étiquette convertie.
(() => {
  const P = globalThis.Prixy;
  const { api } = P;

  const TAG = "prixy-price";
  const SKIP = `script,style,noscript,template,textarea,input,select,code,pre,kbd,svg,math,${TAG},[data-prixy=off],[contenteditable=""],[contenteditable=true]`;
  const MAX_UNIT_LENGTH = 40;   // un prix éclaté en plusieurs balises reste court
  const NODES_PER_SLICE = 1500; // rend la main au navigateur entre deux tranches

  let settings, rates, context, running = false, version = 0;
  const locale = navigator.language;

  // Un « changement » décrit tout ce qu'on a touché pour un prix ou un texte :
  // { host, texts: [{node, original, written}], added: [Node] }. Il est toujours réversible.
  const changes = new Set();
  const changeOf = new WeakMap(); // nœud texte -> changement
  const liveLabels = new WeakSet(); // étiquettes posées par nous et toujours valables
  const ambiguousSeen = new Map(); // signe ambigu -> devise retenue

  // ---------- Contexte de la page ----------

  function topHost() {
    try {
      const origins = location.ancestorOrigins;
      if (origins?.length) return new URL(origins[origins.length - 1]).hostname;
    } catch { /* origine opaque : on garde le domaine du cadre */ }
    return location.hostname;
  }

  function declaredCurrency() {
    const selector = [
      'meta[property="product:price:currency"]', 'meta[property="og:price:currency"]', '[itemprop="priceCurrency"]',
    ].join(",");
    const meta = document.querySelector(selector);
    const value = meta?.getAttribute("content") || meta?.textContent;
    if (P.CODES.includes(value?.trim())) return value.trim();
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      const found = script.textContent.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/);
      if (found && P.CODES.includes(found[1])) return found[1];
    }
    return null;
  }

  function readContext() {
    const host = topHost();
    return {
      host, lang: document.documentElement.lang || "",
      declared: declaredCurrency(), overrides: settings.signs[host],
    };
  }

  // ---------- Étiquette ----------

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host {
      all: initial !important; display: inline-block !important; vertical-align: baseline !important;
      margin-inline-start: .4em !important; font: inherit !important; text-decoration: none !important;
      font-size: var(--prixy-size, inherit) !important; text-align: inherit !important;
    }
    :host([below]) { display: block !important; margin: 2px 0 !important; }
    span {
      display: inline-block; box-sizing: border-box; white-space: nowrap; user-select: none; -webkit-user-select: none;
      font-size: clamp(11px, .82em, 22px); font-weight: 700; line-height: 1.35; letter-spacing: 0;
      font-variant-numeric: tabular-nums;
      padding: 0 .45em 0 .7em; color: #17211d; background: #ffd02e;
      border-radius: .2em; clip-path: polygon(.4em 0, 100% 0, 100% 100%, .4em 100%, 0 50%);
    }
    /* Montant affiché par le style : la traduction de Safari réécrit tout vrai texte. */
    span::before { content: attr(data-price); }
    /* Ancien prix barré : l'étiquette s'efface pour laisser la vedette au prix actuel. */
    :host([old]) span { padding: 0 .1em; color: inherit; background: none; clip-path: none; font-weight: 500; opacity: .75; text-decoration: line-through; }
    :host([old=drawn]) span { text-decoration: none; }
    @media print { span { outline: 1px solid #17211d; } }
  `);

  function rateDate() {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(rates.date);
  }

  const originalTitle = (original) => api.i18n.getMessage("labelTitle", [original.trim(), rateDate()]);

  function makeLabel(text, original, old) {
    const label = document.createElement(TAG);
    label.title = originalTitle(original);
    // Google Traduction entre jusque dans l'étiquette et la réécrit (« 12 euros »).
    label.translate = false;
    label.className = "notranslate";
    liveLabels.add(label);
    if (old) label.setAttribute("old", old);
    const root = label.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [sheet];
    const span = document.createElement("span");
    span.dataset.price = text;
    root.append(span);
    return label;
  }

  // ---------- Lecture du DOM ----------

  const isSkipped = (node) => node.parentElement?.closest(SKIP);

  // Même prix écrit deux fois, dont une fois masquée aux lecteurs d'écran :
  // c'est cette copie-là que l'on voit.
  function hasVisibleTwin(element) {
    const clean = (e) => e.textContent.replace(/\s/g, "");
    return [element.previousElementSibling, element.nextElementSibling]
      .some((e) => e?.getAttribute("aria-hidden") === "true" && clean(e) && clean(e) === clean(element));
  }

  // Texte réservé aux lecteurs d'écran (Amazon en met un dans chaque prix) :
  // une étiquette posée là serait invisible.
  function isVisuallyHidden(element) {
    if (hasVisibleTwin(element)) return true;
    const box = element.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) return false; // display:none, pourra s'afficher plus tard
    if (box.width <= 1 || box.height <= 1 || box.right + scrollX < -5000 || box.bottom + scrollY < -5000) return true;
    const style = getComputedStyle(element);
    return style.clip === "rect(0px, 0px, 0px, 0px)" || /^inset\((50|100)%/.test(style.clipPath);
  }

  function textNodes(root) {
    const list = [];
    if (root.nodeType === Node.TEXT_NODE) return [root];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) list.push(walker.currentNode);
    return list;
  }

  function isStruck(element) {
    if (element.closest('[data-a-strike="true"]')) return "drawn"; // Amazon dessine lui-même le trait
    for (let level = 0; element && level < 4; level++, element = element.parentElement) {
      if (getComputedStyle(element).textDecorationLine.includes("line-through")) return "text";
    }
    return null;
  }

  // L'étiquette sort-elle d'une pastille ronde ou d'une petite case qui la couperait ?
  // Renvoie { element, round } pour l'élément en cause, ou null.
  function spills(label) {
    const box = label.getBoundingClientRect();
    let element = label.parentElement;
    for (let level = 0; element && level < 5; level++, element = element.parentElement) {
      const style = getComputedStyle(element);
      if (style.display === "inline") continue; // sa largeur est celle du texte, pas de la case
      const frame = element.getBoundingClientRect();
      if (frame.width > 200) return null;
      if (style.overflowX === "visible" && parseFloat(style.borderRadius) < 20) continue;
      const round = parseFloat(style.borderRadius) >= (style.borderRadius.includes("%") ? 50 : frame.width / 2);
      if (round && Math.abs(frame.width - frame.height) < frame.width * .3) {
        // Pastille ronde : les coins de l'étiquette doivent tenir dans le cercle.
        const cx = (frame.left + frame.right) / 2, cy = (frame.top + frame.bottom) / 2, r = frame.width / 2 + 1;
        const reach = Math.hypot(Math.max(cx - box.left, box.right - cx), Math.max(cy - box.top, box.bottom - cy));
        if (reach > r) return { element, round };
      }
      if (box.right > frame.right + 1 || box.bottom > frame.bottom + 1) return { element, round };
    }
    return null;
  }

  // Pas la place à côté : l'étiquette passe sous le prix, hors de la case qui la
  // couperait. En dernier recours (pastille ronde), le prix est remplacé sur place.
  function makeRoom(change) {
    const labels = change.added.filter((n) => n.localName === TAG);
    const obstacle = labels.map(spills).find(Boolean);
    if (!obstacle) return;
    if (labels.length === 1 && !obstacle.round) {
      const [label] = labels;
      label.style.setProperty("--prixy-size", getComputedStyle(label.parentElement).fontSize);
      label.setAttribute("below", "");
      obstacle.element.after(label);
      if (!spills(label)) return;
    }
    undo(change);
    change.retry();
  }

  // Prix éclaté : <span>$</span><span>12</span><sup>99</sup>. On recolle les morceaux
  // en rétablissant la virgule quand deux chiffres suivent dans une autre balise.
  function joinPieces(nodes) {
    let text = "", gap = false;
    for (const node of nodes) {
      const piece = node.nodeValue.trim();
      if (!piece) { gap = true; continue; }
      gap ||= /^\s/.test(node.nodeValue);
      const digits = /\d$/.test(text) && /^\d/.test(piece);
      if (digits && /^\d{2}(?!\d)/.test(piece) && !/[.,]\d+$/.test(text)) text += ".";
      else if (gap && text && !digits && !/^[.,]/.test(piece)) text += " ";
      text += piece;
      gap = /\s$/.test(node.nodeValue);
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function splitPrice(node) {
    let best = null;
    let element = node.parentElement;
    for (let level = 0; element && level < 4; level++, element = element.parentElement) {
      if (element.childElementCount > 8 || element.textContent.length > MAX_UNIT_LENGTH * 2) break;
      const nodes = textNodes(element).filter((n) =>
        n.nodeValue.trim() && !n.parentElement.closest(SKIP) && !isVisuallyHidden(n.parentElement));
      if (nodes.length < 2) continue;
      const text = joinPieces(nodes);
      if (text.length > MAX_UNIT_LENGTH) break;
      const prices = P.findPrices(text, context);
      if (prices.length > 1) break;
      const price = prices[0];
      if (!price) continue;
      // Le prix occupe tout l'élément, ou n'est entouré que de quelques mots
      // (« dès », « /mois »). Dans ce second cas on garde l'élément le plus proche.
      const around = text.slice(0, price.index) + text.slice(price.index + price.length);
      if (around && (best || around.length > 20 || /\d/.test(around))) continue;
      if (nodes.some((n) => P.findPrices(n.nodeValue, context)[0]?.amount === price.amount)) continue;
      best = { element, nodes, price };
    }
    return best;
  }

  // « $12 » suivi d'un <sup>99</sup> non recollé : convertir 12 serait faux.
  function continuesAfter(node, price) {
    if (price.index + price.length < node.nodeValue.trimEnd().length) return false;
    if (!/\d$/.test(price.text)) return false;
    const next = node.nextSibling?.textContent;
    return /^\d/.test(next || "");
  }

  // ---------- Écriture ----------

  function register(change) {
    changes.add(change);
    for (const { node } of change.texts) changeOf.set(node, change);
  }

  function undo(change) {
    changes.delete(change);
    for (const node of change.added) { liveLabels.delete(node); node.remove(); }
    if (change.titled && change.titled.title === change.title) change.titled.removeAttribute("title");
    for (const { node, original, written } of change.texts) {
      changeOf.delete(node);
      // Si le site a réécrit le texte entre-temps, sa version gagne.
      if (node.nodeValue === written) node.nodeValue = original;
    }
  }

  function remember(price) {
    if (price.ambiguous) ambiguousSeen.set(price.sign, price.currency);
  }

  // En mode « à la place », le prix d'origine reste lisible au survol.
  function addTitle(element, original) {
    if (!element || element.hasAttribute("title")) return {};
    element.title = originalTitle(original);
    return { titled: element, title: element.title };
  }

  function applySplit(split, mode = settings.mode) {
    const { element, nodes, price, old } = split;
    remember(price);
    const converted = P.convertPrice(price, settings.currency, rates.rates, locale);
    if (!converted) return;
    if (mode === "beside") {
      const label = makeLabel(converted, price.text, old);
      element.append(label);
      register({ texts: nodes.map((node) => ({ node, original: node.nodeValue, written: node.nodeValue })), added: [label], retry: () => applySplit(split, "replace") });
      return;
    }
    // Le morceau qui a le plus de chiffres porte le prix ; ailleurs on n'enlève
    // que la devise et les centimes, pour garder « /mois ».
    const digits = (n) => n.nodeValue.replace(/\D/g, "").length;
    const main = nodes.reduce((a, b) => (digits(b) > digits(a) ? b : a));
    const rewrite = (node) => {
      const words = price.written.reduce((text, sign) => text.replace(sign, ""), node.nodeValue);
      if (node === main) return words.replace(/\d(?:[\d.,'’\s]*\d)?/, () => converted);
      return /\d|^[\s.,]*$/.test(words) ? "" : words;
    };
    const texts = nodes.map((node) => ({ node, original: node.nodeValue, written: rewrite(node) }));
    for (const { node, written } of texts) node.nodeValue = written;
    register({ texts, added: [], ...addTitle(element, price.text) });
  }

  function textJobs(node) {
    const prices = P.findPrices(node.nodeValue, context).filter((p) => !continuesAfter(node, p));
    const jobs = [];
    for (const price of prices) {
      remember(price);
      const converted = P.convertPrice(price, settings.currency, rates.rates, locale);
      if (converted) jobs.push({ price, converted });
    }
    return jobs.length && !isVisuallyHidden(node.parentElement) ? jobs : [];
  }

  function applyText(node, jobs, mode = settings.mode) {
    const original = node.nodeValue;

    if (mode === "replace") {
      let written = "", cursor = 0;
      for (const { price, converted } of jobs) {
        written += original.slice(cursor, price.index) + converted;
        cursor = price.index + price.length;
      }
      written += original.slice(cursor);
      node.nodeValue = written;
      register({ texts: [{ node, original, written }], added: [], count: jobs.length, ...addTitle(node.parentElement, jobs.map((j) => j.price.text).join(", ")) });
      return;
    }

    // Le nœud d'origine reste en place (React et consorts y tiennent) : il garde
    // le début du texte, la suite part dans des nœuds à nous.
    const added = [];
    let head = original, anchor = node;
    const insert = (item) => { anchor.after(item); anchor = item; added.push(item); };
    jobs.forEach(({ price, converted }, i) => {
      const end = price.index + price.length;
      if (i === 0) head = original.slice(0, end);
      insert(makeLabel(converted, price.text, jobs.old));
      const rest = original.slice(end, jobs[i + 1] ? jobs[i + 1].price.index + jobs[i + 1].price.length : undefined);
      if (rest) insert(document.createTextNode(rest));
    });
    if (head !== original) node.nodeValue = head;
    const change = { texts: [{ node, original, written: head }], added, count: jobs.length, retry: () => applyText(node, jobs, "replace") };
    register(change);
    for (const item of added) if (item.nodeType === Node.TEXT_NODE) changeOf.set(item, change);
  }

  /** Lit un nœud et renvoie l'écriture à faire, ou null. */
  function plan(node) {
    if (!node.isConnected || changeOf.has(node) || !/\d/.test(node.nodeValue) || isSkipped(node)) return null;
    const split = splitPrice(node);
    // IKEA barre chaque chiffre plutôt que le bloc : on regarde là où ils sont.
    if (split) split.old = isStruck(split.nodes.find((n) => /\d/.test(n.nodeValue)).parentElement);
    if (split) return () => { if (!split.nodes.some((n) => changeOf.has(n))) applySplit(split); };
    const jobs = textJobs(node);
    if (jobs.length) jobs.old = isStruck(node.parentElement);
    return jobs.length ? () => { if (!changeOf.has(node)) applyText(node, jobs); } : null;
  }

  // ---------- Balayage ----------

  const observer = new MutationObserver(onMutations);
  let observed = new WeakSet();
  const queue = new Set();
  let scheduled = false;

  function observe(root) {
    if (observed.has(root)) return;
    observed.add(root);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
  }

  // Les composants web cachent leur contenu dans des shadow roots.
  function collect(root, out) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) out.push(node);
      else if (node.shadowRoot && node.localName !== TAG) {
        observe(node.shadowRoot);
        collect(node.shadowRoot, out);
      }
    }
  }

  // Étiquette qui n'est plus à nous : remise en place par le site ou un traducteur
  // après son retrait, ou laissée par une ancienne copie de Prixy.
  function removeStrays(root) {
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const labels = root.localName === TAG ? [root] : root.querySelectorAll(TAG);
    for (const label of labels) if (!liveLabels.has(label)) label.remove();
  }

  function onMutations(records) {
    for (const { type, target, addedNodes, removedNodes } of records) {
      if (type === "characterData") {
        const change = changeOf.get(target);
        if (change) undo(change);
        queue.add(target);
      }
      for (const node of removedNodes) {
        for (const text of textNodes(node)) {
          const change = changeOf.get(text);
          if (change && !text.isConnected) undo(change);
        }
      }
      // Un morceau ajouté peut compléter un prix : on relit depuis le parent.
      for (const node of addedNodes) {
        removeStrays(node);
        queue.add(node.nodeType === Node.TEXT_NODE ? target : node);
      }
    }
    observer.takeRecords();
    schedule();
  }

  function schedule() {
    if (scheduled || !queue.size) return;
    scheduled = true;
    setTimeout(flush, 120);
  }

  let lastUrl = location.href;

  async function flush() {
    const run = version;
    if (running && location.href !== lastUrl) {
      // Navigation interne : la devise annoncée a pu changer.
      lastUrl = location.href;
      context = readContext();
    }
    const nodes = [];
    for (const root of queue) if (root.isConnected) collect(root, nodes);
    queue.clear();
    scheduled = false;
    for (let i = 0; i < nodes.length; i += NODES_PER_SLICE) {
      if (i) await new Promise((done) => setTimeout(done));
      if (run !== version || !running) return;
      // Ne pas perdre les changements du site survenus pendant la pause.
      const pendingRecords = observer.takeRecords();
      // Toutes les lectures d'abord, puis les écritures : une seule mise en page.
      const writes = nodes.slice(i, i + NODES_PER_SLICE).map(plan).filter(Boolean);
      const known = new Set(changes);
      for (const write of writes) write();
      for (const change of [...changes]) if (!known.has(change) && change.retry) makeRoom(change);
      observer.takeRecords();
      if (pendingRecords.length) onMutations(pendingRecords);
    }
  }

  // ---------- Vie de l'extension ----------

  function stop() {
    version++;
    running = false;
    observer.disconnect();
    observed = new WeakSet();
    for (const change of [...changes]) undo(change);
    queue.clear();
    ambiguousSeen.clear();
  }

  async function start() {
    settings = await P.loadSettings();
    if (settings.pausedHosts.includes(topHost())) return;
    rates = await api.runtime.sendMessage({ type: "rates" });
    if (!rates) return;
    context = readContext();
    running = true;
    removeStrays(document.body);
    observe(document.body);
    queue.add(document.body);
    await flush();
  }

  let restarting = Promise.resolve();
  function restart() {
    restarting = restarting.then(() => { stop(); return retired ? undefined : start(); }).catch((error) => console.debug("Prixy :", error));
  }

  let launched = false, retired = false;

  // Après une mise à jour, le navigateur peut lancer une nouvelle copie de Prixy
  // dans une page où l'ancienne tourne encore. La dernière arrivée prend le relais.
  const TAKEOVER = "prixy:takeover";
  function takeOver() {
    document.dispatchEvent(new Event(TAKEOVER));
    document.addEventListener(TAKEOVER, () => {
      retired = true;
      restarting = restarting.then(stop);
      stop();
    }, { once: true });
  }

  api.storage.onChanged.addListener((changed, area) => {
    if (area === "local" && P.SETTING_KEYS.some((key) => key in changed) && launched) restart();
  });

  // La popup demande où en est la page (cadre principal seulement).
  api.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type !== "status" || retired || window !== window.top) return false;
    let count = 0;
    for (const change of changes) count += change.count ?? 1;
    reply({ host: topHost(), count, ambiguous: Object.fromEntries(ambiguousSeen), noRates: !rates });
    return false;
  });

  // On attend la fin du chargement pour ne pas gêner les sites qui réveillent leur
  // HTML en JavaScript, mais jamais plus de quatre secondes : certaines pages
  // restent bloquées sur un script tiers.
  function launch() {
    if (launched || !document.body) return;
    launched = true;
    takeOver();
    restart();
  }
  const soon = () => setTimeout(launch, 200);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", soon, { once: true });
    setTimeout(launch, 4000);
  } else {
    soon();
  }
})();
