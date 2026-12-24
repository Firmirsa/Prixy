// Démos du site : le même moteur que l'extension lit les prix de la page.
// Le script de construction s'en sert aussi pour écrire la page sans JavaScript.
(() => {
  const P = globalThis.Prixy;
  const HOSTS = { sv: "butik.se" }; // « kr » ne se lit qu'avec le pays du site

  /** Prix d'origine et sa conversion : { html, value }, value = null s'il n'y a rien à convertir. */
  P.demoPrice = (text, { lang, to, rates, locale, mode = "beside", old = false }) => {
    const [price] = P.findPrices(text, { lang, host: HOSTS[lang] });
    const converted = price && P.convertPrice(price, to, rates, locale);
    const strike = (s) => (old ? `<s>${s}</s>` : s);
    if (!converted) return { html: strike(text), value: null };
    const value = P.convert(price.amount, price.currency, to, rates);
    if (mode === "replace") return { html: strike(text.slice(0, price.index) + converted + text.slice(price.index + price.length)), value: null };
    return { html: old ? `<s>${text}</s> <s>${converted}</s>` : `${text} <span class="tag">${converted}</span>`, value: old ? null : value };
  };

  if (typeof document === "undefined") return;
  const { rates, locale } = JSON.parse(document.querySelector("#rates").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const select = document.querySelector("#currency");
  const guess = navigator.languages?.map(P.currencyFromLocale).find((c) => c && rates[c]);
  if (guess && [...select.options].some((o) => o.value === guess)) select.value = guess;

  // ---------- Prix ----------

  const shown = new WeakMap(); // élément -> dernier montant affiché
  let turn = 0;

  // Le montant défile de l'ancien au nouveau, puis se cale sur le texte exact.
  function roll(tag, from, to, currency) {
    const final = tag.textContent, mine = turn, start = performance.now();
    const step = (now) => {
      if (mine !== turn) return;
      const t = Math.min(1, (now - start) / 520);
      if (t === 1) { tag.textContent = final; return; }
      tag.textContent = P.format(from * (to / from) ** (1 - (1 - t) ** 4), currency, locale);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function draw() {
    turn++;
    const to = select.value;
    document.querySelector(".pay .code").textContent = to;
    const chosen = document.querySelector("[name=mode]:checked").value;
    document.querySelectorAll("[data-price]").forEach((el, i) => {
      const { price, other, lang } = el.dataset;
      // Un prix déjà dans ta devise n'aurait rien à montrer : on prend l'autre.
      const text = other && P.findPrices(price, { lang })[0]?.currency === to ? other : price;
      const { html, value } = P.demoPrice(text, { lang, to, rates, locale, mode: el.closest(".rows") ? chosen : "beside", old: el.classList.contains("old") });
      const before = shown.get(el);
      shown.set(el, value);
      const ask = el.querySelector(".ask");
      el.innerHTML = html;
      if (ask) {
        el.firstChild.nodeValue = text; // sans l'espace qui précède l'étiquette
        el.firstChild.after(ask);
      }
      const tag = el.querySelector(".tag");
      if (!tag || value === null) return;
      if (before && !calm.matches) roll(tag, before, value, to);
      else { tag.classList.add("new"); tag.style.setProperty("--i", i % 6); }
    });
  }
  select.addEventListener("change", draw);
  document.querySelectorAll("[name=mode]").forEach((input) => input.addEventListener("change", draw));
  draw();

  // ---------- Avant / après ----------

  const stage = document.querySelector(".stage");
  const range = stage.querySelector("input");
  let touched = false;
  const cut = (value) => {
    range.value = value;
    stage.style.setProperty("--cut", `${value}%`);
  };
  const follow = (event) => {
    const box = stage.getBoundingClientRect();
    cut(Math.max(0, Math.min(100, ((event.clientX - box.left) / box.width) * 100)));
  };
  stage.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    touched = true;
    stage.classList.remove("glide");
    stage.setPointerCapture(event.pointerId);
    follow(event);
  });
  stage.addEventListener("pointermove", (event) => { if (stage.hasPointerCapture(event.pointerId)) follow(event); });
  range.addEventListener("input", () => { touched = true; stage.classList.remove("glide"); cut(range.value); });

  // Première apparition : la barre balaie la page une fois, pour montrer le geste.
  if (!calm.matches && "IntersectionObserver" in window) {
    cut(100);
    new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (touched) return;
      stage.classList.add("glide");
      cut(50);
    }, { threshold: .45 }).observe(stage);
  }
})();
