(() => {
  // The connected wallet's Burnt Pix. Reads only: no listings, no archive,
  // and no transaction. Previews come from the chain image, or from IPFS
  // when that image is an IPFS URL.

  const bulk = window.RefinedPixBulk;
  const chain = window.RefinedPixChain;
  const PAGE = 120;
  const UNTOUCHED_PAGE = 200;
  const PREVIEW_PAGE = 4;
  const IMAGE_BATCH = 4;
  const SORT_KEY = "refinedpix.pix.sort";
  const ITER_PREFIX = "refinedpix.pix.iters.";
  const SEED_PREFIX = "refinedpix.pix.seeds.";
  const VIEWS = new Set(["all", "refined", "untouched"]);
  const SORTS = new Set(["refined", "num-asc", "num-desc"]);
  const LEVELS = bulk && bulk.REFINED_LEVELS ? bulk.REFINED_LEVELS : ["1M", "2M", "3M", "4M", "7M", "10M"];
  const en = new Intl.NumberFormat("en-US");

  const els = {
    summary: document.getElementById("summary"),
    controls: document.getElementById("controls"),
    filters: document.getElementById("filters"),
    note: document.getElementById("note"),
    gate: document.getElementById("gate"),
    grid: document.getElementById("grid"),
    empty: document.getElementById("empty"),
    more: document.getElementById("more"),
    retry: document.getElementById("retry"),
    sort: document.getElementById("pix-sort"),
    levels: document.getElementById("pix-levels"),
  };

  const state = {
    account: null,
    items: [],
    byId: new Map(),
    filter: "all",
    sort: "num-asc",
    levels: new Set(LEVELS),
    shown: PAGE,
    checking: false,
    reading: false,
    preview: false,
  };

  let generation = 0;
  let paintQueued = false;
  let cardObserver = null;
  let imagePump = false;
  const imageQueue = [];
  const blobs = [];
  let panel = null;

  function stored(key) {
    try { return localStorage.getItem(key) || ""; } catch { return ""; }
  }

  function store(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  function isPreviewRequest() {
    const host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    return new URLSearchParams(location.search).get("preview") === "1";
  }

  function keyOf(id) {
    return bulk.tokenKey(id);
  }

  function labelFor(item) {
    return bulk.pixCaption(item).text;
  }

  function chainImageUrl(text) {
    const safe = bulk.safePreview(text);
    if (!safe) return "";
    if (safe.startsWith("<svg") || safe.startsWith("<?xml")) {
      const url = URL.createObjectURL(new Blob([safe], { type: "image/svg+xml" }));
      blobs.push(url);
      return url;
    }
    return safe;
  }

  function dropBlobs() {
    while (blobs.length) {
      const url = blobs.pop();
      try { URL.revokeObjectURL(url); } catch {}
    }
  }

  function activeSort() {
    return bulk.walletSortForView(state.filter, state.sort);
  }

  function pageStep() {
    if (state.preview) return PREVIEW_PAGE;
    return state.filter === "untouched" ? UNTOUCHED_PAGE : PAGE;
  }

  function viewNeedsDetail(item) {
    if (!item) return false;
    if (state.filter === "all") return true;
    const n = bulk.liveCount(item);
    if (state.filter === "untouched") return n === 0;
    return n != null && n > 0;
  }

  function visibleItems() {
    let filtered = bulk.filterWalletPix(state.items, state.filter);
    if (state.filter === "refined") {
      filtered = filtered.filter((item) => bulk.passesRefinedLevel(item, state.levels));
    }
    return bulk.sortWalletPix(filtered, activeSort());
  }

  // A pix with no chain preview is left out of the page, so it never becomes
  // an empty tile and it does not take a slot away from the next pix.
  function browsableItems() {
    return visibleItems().filter((item) => !item.imageFailed);
  }

  function windowOf() {
    const rows = browsableItems();
    const windowItems = rows.slice(0, state.shown);
    return { windowItems, left: Math.max(0, rows.length - windowItems.length) };
  }

  function shownItems() {
    return windowOf().windowItems.filter((item) => item.chainSrc);
  }

  function setConnected(on) {
    if (els.gate) els.gate.hidden = !!on;
    if (els.controls) els.controls.hidden = !on;
    document.body.classList.toggle("pix-ready", !!on);
    if (!on) {
      if (cardObserver) cardObserver.disconnect();
      els.grid.replaceChildren();
      els.empty.hidden = true;
      els.more.hidden = true;
      els.summary.textContent = "";
      if (els.note) {
        els.note.hidden = true;
        els.note.textContent = "";
      }
    }
  }

  function renderSummary() {
    const total = state.items.length;
    if (!total) {
      els.summary.textContent = state.account ? "0 Burnt Pix" : "";
      return;
    }
    if (state.checking && !pageReady()) {
      els.summary.textContent = `${en.format(total)} Burnt Pix`;
      return;
    }
    const refined = bulk.filterWalletPix(state.items, "refined").length;
    const untouched = bulk.filterWalletPix(state.items, "untouched").length;
    els.summary.textContent = `${en.format(total)} Burnt Pix · ${en.format(refined)} refined · ${en.format(untouched)} untouched`;
  }

  function emptyCopy() {
    if (state.filter === "untouched") return "No untouched pix in this wallet.";
    if (state.filter === "all") return "No Burnt Pix in this wallet.";
    return "No refined pix in this wallet.";
  }

  function badge(iters) {
    return bulk.refinedBadge ? bulk.refinedBadge(iters) : null;
  }

  function paintIdentity(el, item) {
    const cap = bulk.pixCaption(item);
    el.textContent = cap.text;
    el.dataset.copy = cap.copy || "";
    el.dataset.label = cap.text;
    el.removeAttribute("title");
  }

  function cardElement(item) {
    const article = document.createElement("article");
    article.className = "card pix-card";
    article.dataset.id = item.tokenId;

    const thumb = document.createElement("div");
    thumb.className = "thumb";
    const art = document.createElement("button");
    art.type = "button";
    art.className = "pix-art";
    art.setAttribute("aria-label", `Open ${labelFor(item)}`);
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.width = 1024;
    img.height = 1024;
    img.src = item.chainSrc;
    img.addEventListener("error", () => {
      item.imageFailed = true;
      item.chainSrc = "";
      scheduleRender();
    }, { once: true });
    art.append(img);
    thumb.append(art);
    article.append(thumb);

    const cap = document.createElement("div");
    cap.className = "cap";
    const top = document.createElement("div");
    top.className = "cap-top";
    const slot = document.createElement("span");
    slot.className = "refined-slot";
    const mark = badge(item.liveIters);
    if (mark) slot.append(mark);
    top.append(slot);
    cap.append(top);

    const id = document.createElement("button");
    id.type = "button";
    id.className = "pix-id";
    id.setAttribute("aria-label", "Copy number");
    paintIdentity(id, item);
    cap.append(id);
    article.append(cap);
    return article;
  }

  function renderGrid() {
    renderChips();
    if (!state.preview && state.items.length && !pageReady()) {
      els.grid.replaceChildren();
      els.empty.hidden = true;
      els.more.hidden = true;
      return;
    }
    const filtered = visibleItems();
    const { windowItems, left } = windowOf();
    const ready = windowItems.filter((item) => item.chainSrc);
    const pending = windowItems.some((item) => !item.chainSrc);
    const frag = document.createDocumentFragment();
    for (const item of ready) frag.append(cardElement(item));
    els.grid.replaceChildren(frag);
    const waiting = state.reading || (state.checking && !pageReady()) || pending;
    if (!filtered.length) els.empty.textContent = emptyCopy();
    else els.empty.textContent = "No previews in this view.";
    els.empty.hidden = ready.length > 0 || waiting || left > 0;
    els.more.hidden = left <= 0;
    if (left > 0) els.more.textContent = "Load more";
    if (els.note && !state.reading && !(state.checking && !pageReady())) {
      if (pending) {
        els.note.hidden = false;
        els.note.textContent = "Loading previews…";
      } else if (els.note.textContent.startsWith("Loading previews")) {
        els.note.hidden = true;
        els.note.textContent = "";
      }
    }
    watchCards();
  }

  function scheduleRender() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      renderSummary();
      renderGrid();
      if (panel && panel.isOpen()) panel.sync();
    });
  }

  function resetQueues() {
    imageQueue.length = 0;
  }

  function inView(el) {
    const rect = el.getBoundingClientRect();
    const height = window.innerHeight || 800;
    return rect.bottom > -240 && rect.top < height + 720;
  }

  function consider(item) {
    if (!item || !viewNeedsDetail(item) || item.chainSrc || item.imageFailed || item.imageQueued) return;
    if (!item.fractal) return;
    item.imageQueued = true;
    imageQueue.push(item);
  }

  function enqueueVisible(items) {
    for (const item of items) consider(item);
    pumpImages();
  }

  function watchCards() {
    if (cardObserver) cardObserver.disconnect();
    enqueueVisible(windowOf().windowItems.filter((item) => !item.chainSrc));
    if (!els.grid) return;
    for (const card of els.grid.querySelectorAll(".pix-card")) {
      if (inView(card)) {
        const item = state.byId.get(keyOf(card.dataset.id));
        if (item) consider(item);
      }
    }
    pumpImages();
  }

  async function pumpImages() {
    if (imagePump) return;
    imagePump = true;
    const gen = generation;
    try {
      while (imageQueue.length && gen === generation) {
        const batch = [];
        while (imageQueue.length && batch.length < IMAGE_BATCH) {
          const item = imageQueue.shift();
          if (!item) continue;
          if (!viewNeedsDetail(item) || item.chainSrc || item.imageFailed) {
            item.imageQueued = false;
            continue;
          }
          if (!item.fractal || !chain || !chain.readImages) {
            item.imageQueued = false;
            item.imageFailed = true;
            continue;
          }
          batch.push(item);
        }
        if (!batch.length) continue;
        let map = new Map();
        try {
          map = await chain.readImages(batch.map((item) => item.fractal));
        } catch {
          map = new Map();
        }
        if (gen !== generation) return;
        for (const item of batch) {
          const svg = map && map.get ? map.get(item.fractal) : "";
          const src = chainImageUrl(svg);
          if (src) item.chainSrc = src;
          else item.imageFailed = true;
          item.imageQueued = false;
        }
        if (gen === generation) scheduleRender();
      }
    } finally {
      imagePump = false;
      if (imageQueue.length && gen === generation) pumpImages();
    }
  }

  function accountKey(account) {
    return String(account || "").toLowerCase();
  }

  function readMap(storage, key) {
    try {
      const raw = storage.getItem(key);
      if (!raw) return {};
      const data = JSON.parse(raw);
      return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  }

  function writeMap(key, data) {
    const text = JSON.stringify(data);
    try { sessionStorage.setItem(key, text); } catch {}
    try { localStorage.setItem(key, text); } catch {}
  }

  function cacheKeys(account) {
    const id = accountKey(account);
    return { iters: ITER_PREFIX + id, seeds: SEED_PREFIX + id };
  }

  function applyCaches(account) {
    const keys = cacheKeys(account);
    const iters = { ...readMap(localStorage, keys.iters), ...readMap(sessionStorage, keys.iters) };
    const seeds = { ...readMap(localStorage, keys.seeds), ...readMap(sessionStorage, keys.seeds) };
    for (const item of state.items) {
      const addr = item.fractal;
      if (addr && iters[addr] != null && iters[addr] !== "") {
        const n = Number(iters[addr]);
        if (Number.isFinite(n) && n >= 0) item.liveIters = n;
      }
      if (addr && seeds[addr] != null && /^\d+$/.test(String(seeds[addr]))) {
        item.seed = String(seeds[addr]);
        item.seedFailed = false;
      }
    }
  }

  function persistFacts() {
    if (!state.account || state.preview) return;
    const keys = cacheKeys(state.account);
    const iters = {};
    const seeds = {};
    for (const item of state.items) {
      if (!item.fractal) continue;
      if (item.liveIters != null && item.liveIters !== "") iters[item.fractal] = item.liveIters;
      if (item.seed != null && item.seed !== "") seeds[item.fractal] = String(item.seed);
    }
    writeMap(keys.iters, iters);
    writeMap(keys.seeds, seeds);
  }

  function itersKnown(item) {
    return item.liveIters != null || item.iterFailed;
  }

  function seedsKnown(item) {
    return !!(item.seed || item.seedFailed);
  }

  function pageReady() {
    if (state.preview || !state.items.length) return true;
    if (!state.items.every(itersKnown)) return false;
    return state.items.every((item) => !viewNeedsDetail(item) || seedsKnown(item));
  }

  function setCheckNote() {
    if (!els.note || state.preview) return;
    const done = state.items.filter(itersKnown).length;
    els.note.hidden = false;
    els.note.textContent = `Checking… ${en.format(done)} / ${en.format(state.items.length)}`;
  }

  function clearCheckNote() {
    if (!els.note) return;
    if (els.note.textContent.startsWith("Checking")) {
      els.note.hidden = true;
      els.note.textContent = "";
    }
  }

  function levelCounts() {
    const counts = {};
    for (const level of LEVELS) counts[level] = 0;
    for (const item of state.items) {
      const n = bulk.liveCount(item);
      if (n == null || n <= 0) continue;
      const tier = bulk.refinedTier(n);
      if (tier && counts[tier] != null) counts[tier] += 1;
    }
    return counts;
  }

  function renderChips() {
    if (!els.levels) return;
    const show = state.filter === "refined" && !state.reading;
    els.levels.hidden = !show;
    if (!show) return;
    const counts = levelCounts();
    const frag = document.createDocumentFragment();
    for (const level of LEVELS) {
      const count = counts[level] || 0;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pix-level refined refined-${level.toLowerCase()}`;
      btn.dataset.level = level;
      if (state.levels.has(level)) btn.classList.add("on");
      if (!count) {
        btn.classList.add("is-empty");
        btn.disabled = true;
      }
      const swatch = document.createElement("i");
      swatch.className = "refined-swatch";
      swatch.setAttribute("aria-hidden", "true");
      btn.append(swatch, document.createTextNode(`${level} · ${en.format(count)}`));
      btn.setAttribute("aria-pressed", state.levels.has(level) ? "true" : "false");
      frag.append(btn);
    }
    els.levels.replaceChildren(frag);
  }

  async function copyValue(el) {
    const value = el.dataset.copy || "";
    if (!value || value.includes("#")) return;
    const ok = await copyText(value);
    if (!ok) return;
    el.textContent = "Copied";
    el.classList.add("is-copied");
    clearTimeout(el._copyTimer);
    el._copyTimer = setTimeout(() => {
      if (!el.isConnected) return;
      el.textContent = el.dataset.label || value;
      el.classList.remove("is-copied");
    }, 900);
  }

  async function scanFacts(gen, items, opts) {
    const quiet = !!(opts && opts.quiet);
    const fresh = !!(opts && opts.fresh);
    const seedsOnly = !!(opts && opts.seedsOnly);
    const itersOnly = !!(opts && opts.itersOnly);
    const list = items || [];
    const needIters = itersOnly || !seedsOnly
      ? list.filter((item) => item.fractal && (fresh || (item.liveIters == null && !item.iterFailed)))
      : [];
    const needSeeds = seedsOnly || !itersOnly
      ? list.filter((item) => {
        if (!viewNeedsDetail(item) || !item.fractal || item.seedQueued) return false;
        if (!fresh && (item.seed || item.seedFailed)) return false;
        return true;
      })
      : [];
    for (const item of needSeeds) {
      item.seedQueued = true;
      if (!item.seed) item.seedPending = true;
    }
    if (!needIters.length && !needSeeds.length) return;
    const byFractal = new Map(state.items.map((item) => [item.fractal, item]));
    const touch = () => {
      if (gen !== generation || quiet) return;
      setCheckNote();
      renderChips();
      renderSummary();
    };
    try {
      await Promise.all([
        needIters.length && chain.readIterations
          ? chain.readIterations(needIters.map((item) => item.tokenId), {
            fresh,
            onBatch: (pairs) => {
              if (gen !== generation) return;
              const born = [];
              for (const [addr, n] of pairs || []) {
                const item = byFractal.get(addr);
                if (!item) continue;
                if (n == null) {
                  if (!quiet && item.liveIters == null) item.iterFailed = true;
                } else {
                  item.liveIters = n;
                  item.iterFailed = false;
                  if (viewNeedsDetail(item) && !item.seed && !item.seedFailed && !item.seedQueued) born.push(item);
                }
              }
              if (born.length) scanFacts(gen, born, { seedsOnly: true, quiet });
              touch();
            },
          })
          : null,
        needSeeds.length && chain.readSeeds
          ? chain.readSeeds(needSeeds.map((item) => item.fractal), {
            fresh,
            onBatch: (pairs) => {
              if (gen !== generation) return;
              for (const [addr, seed] of pairs || []) {
                const item = byFractal.get(addr);
                if (!item) continue;
                item.seedPending = false;
                if (seed == null) {
                  if (!quiet && !item.seed) item.seedFailed = true;
                } else {
                  item.seed = String(seed);
                  item.seedFailed = false;
                  if (panel && panel.isOpen() && panel.item() === item) panel.render();
                }
              }
              if (!quiet) renderChips();
            },
          })
          : null,
      ]);
      if (gen !== generation) return;
      for (const item of needIters) {
        if (item.liveIters == null && !quiet) item.iterFailed = true;
      }
      for (const item of needSeeds) {
        if (!item.seed && !quiet) item.seedFailed = true;
      }
      persistFacts();
      if (!quiet && gen === generation) scheduleRender();
    } catch {
      if (!quiet && gen === generation) {
        for (const item of needSeeds) if (!item.seed) item.seedFailed = true;
        for (const item of needIters) if (item.liveIters == null) item.iterFailed = true;
        scheduleRender();
      }
    } finally {
      for (const item of needSeeds) {
        item.seedQueued = false;
        item.seedPending = false;
      }
    }
  }

  async function resolveFacts(gen) {
    if (state.preview || gen !== generation) return;
    const keys = cacheKeys(state.account);
    const sessionIters = readMap(sessionStorage, keys.iters);
    const sessionSeeds = readMap(sessionStorage, keys.seeds);
    const sessionFull = state.items.every((item) => {
      if (!item.fractal || sessionIters[item.fractal] == null) return false;
      if (!viewNeedsDetail(item)) return true;
      return sessionSeeds[item.fractal] != null;
    });
    const missingIters = state.items.some((item) => item.liveIters == null && !item.iterFailed);
    const missingSeeds = () => state.items.some((item) => viewNeedsDetail(item) && !seedsKnown(item));
    if (missingIters || missingSeeds()) {
      state.checking = true;
      setCheckNote();
      scheduleRender();
      try {
        if (missingIters) await scanFacts(gen, state.items, { fresh: false, itersOnly: true });
        if (gen === generation && missingSeeds()) {
          await scanFacts(gen, state.items, { fresh: false, seedsOnly: true });
        }
      } catch {
        if (gen === generation) {
          for (const item of state.items) {
            if (item.liveIters == null) item.iterFailed = true;
            if (viewNeedsDetail(item) && !item.seed) item.seedFailed = true;
          }
        }
      }
      if (gen !== generation) return;
      state.checking = false;
      clearCheckNote();
      scheduleRender();
      return;
    }
    state.checking = false;
    clearCheckNote();
    scheduleRender();
    if (!sessionFull) {
      try {
        await scanFacts(gen, state.items, { quiet: true, fresh: true, itersOnly: true });
        if (gen === generation) await scanFacts(gen, state.items, { quiet: true, fresh: true, seedsOnly: true });
      } catch {}
      if (gen === generation) scheduleRender();
    }
  }

  function ensureViewDetails(gen) {
    if (state.preview || gen !== generation) return;
    const want = state.items.filter((item) => viewNeedsDetail(item) && !seedsKnown(item));
    if (!want.length) return;
    scanFacts(gen, want, { seedsOnly: true });
  }

  async function load(account) {
    const gen = ++generation;
    if (panel) panel.close();
    resetQueues();
    dropBlobs();
    state.preview = false;
    state.account = account;
    state.items = [];
    state.byId = new Map();
    state.shown = pageStep();
    state.reading = true;
    setConnected(true);
    els.retry.hidden = true;
    els.summary.textContent = "Reading the wallet…";
    els.note.hidden = false;
    els.note.textContent = "Reading the wallet…";
    els.grid.replaceChildren();
    els.empty.hidden = true;
    let ids = [];
    try {
      ids = await chain.tokenIdsOf(account);
    } catch {
      if (gen !== generation) return;
      state.reading = false;
      els.note.hidden = false;
      els.note.textContent = "The wallet could not be read.";
      els.retry.hidden = false;
      els.summary.textContent = "";
      return;
    }
    if (gen !== generation) return;
    state.items = ids.map((tokenId) => {
      const fractal = chain.fractalAddress(tokenId);
      const item = {
        tokenId,
        fractal,
        seed: "",
        liveIters: null,
        chainSrc: "",
      };
      state.byId.set(keyOf(tokenId), item);
      return item;
    });
    state.reading = false;
    els.note.hidden = true;
    applyCaches(account);
    await resolveFacts(gen);
  }

  function showPreview() {
    state.preview = true;
    state.account = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
    state.items = [];
    state.byId = new Map();
    state.shown = pageStep();
    const samples = [
      { n: 1, seed: "311614", iters: 4000000, color: "#8AA184" },
      { n: 2, seed: "900001", iters: 1000000, color: "#6E8F78" },
      { n: 3, seed: "1500000", iters: 3000000, color: "#5A6E86" },
      { n: 4, seed: "4200000", iters: 10000000, color: "#5C4A30" },
      { n: 5, seed: "12", iters: 0, color: "#696F6A" },
      { n: 6, seed: "77", iters: 200000, color: "#4A6678", blank: true },
      { n: 7, seed: "880001", iters: 7000000, color: "#7A6544" },
    ];
    for (const sample of samples) {
      const tokenId = "0x" + sample.n.toString(16).padStart(64, "0");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#202020"/><rect x="6" y="6" width="52" height="52" fill="${sample.color}"/></svg>`;
      const item = {
        tokenId,
        fractal: chain.fractalAddress(tokenId),
        seed: sample.seed,
        liveIters: sample.iters,
        chainSrc: sample.blank ? "" : chainImageUrl(svg),
        imageFailed: !!sample.blank,
      };
      state.items.push(item);
      state.byId.set(keyOf(tokenId), item);
    }
    setConnected(true);
    els.note.hidden = true;
    syncControls();
    scheduleRender();
  }

  function syncSortMenu() {
    if (!els.sort) return;
    const untouched = state.filter === "untouched";
    const option = els.sort.querySelector('option[value="refined"]');
    if (option) {
      option.hidden = untouched;
      option.disabled = untouched;
    }
    els.sort.value = activeSort();
  }

  async function copyText(value) {
    const text = String(value || "");
    if (!text || text.includes("#")) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.readOnly = true;
      area.style.position = "fixed";
      area.style.left = "-999px";
      document.body.append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return !!ok;
    } catch {
      return false;
    }
  }

  function syncControls() {
    for (const node of els.filters.querySelectorAll("[data-filter]")) {
      node.classList.toggle("on", node.dataset.filter === state.filter);
    }
    syncSortMenu();
    renderChips();
  }

  function restorePrefs() {
    const sort = stored(SORT_KEY);
    state.filter = "all";
    state.sort = SORTS.has(sort) ? sort : "num-asc";
    syncControls();
  }

  function boot() {
    if (!bulk || !chain || !els.grid || !els.filters) {
      if (els.note) {
        els.note.hidden = false;
        els.note.textContent = "This page could not load.";
      }
      return;
    }
    restorePrefs();
    panel = window.RefinedPixViewer.mount({
      list: shownItems,
      key: (item) => keyOf(item && item.tokenId),
      follow: "key",
      image: (item, step) => (step ? "" : (item && item.chainSrc) || ""),
      copy: copyText,
    });
    els.filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      const next = button.dataset.filter;
      state.filter = VIEWS.has(next) ? next : "all";
      state.shown = pageStep();
      if (panel) panel.close();
      syncControls();
      scheduleRender();
      if (!state.preview && generation) ensureViewDetails(generation);
    });
    if (els.sort) {
      els.sort.addEventListener("change", () => {
        const next = els.sort.value;
        if (state.filter === "untouched" && next === "refined") {
          syncSortMenu();
          return;
        }
        state.sort = SORTS.has(next) ? next : activeSort();
        store(SORT_KEY, state.sort);
        state.shown = pageStep();
        scheduleRender();
      });
    }
    if (els.levels) {
      els.levels.addEventListener("click", (event) => {
        const button = event.target.closest("[data-level]");
        if (!button || button.disabled) return;
        const level = button.dataset.level;
        if (!LEVELS.includes(level)) return;
        if (state.levels.has(level)) state.levels.delete(level);
        else state.levels.add(level);
        state.shown = pageStep();
        scheduleRender();
      });
    }
    els.grid.addEventListener("click", (event) => {
      const button = event.target.closest(".pix-id");
      if (button) {
        event.preventDefault();
        event.stopPropagation();
        copyValue(button);
        return;
      }
      if (event.target.closest("a")) return;
      const card = event.target.closest(".pix-card");
      const item = card && state.byId.get(keyOf(card.dataset.id));
      if (item && item.chainSrc && panel) panel.open(item);
    });
    els.more.addEventListener("click", () => {
      state.shown += pageStep();
      scheduleRender();
    });
    els.retry.addEventListener("click", () => {
      const account = chain.getSnapshot().account;
      if (account) load(account);
    });
    chain.onChange(() => {
      const account = chain.getSnapshot().account;
      if (account && (state.preview || keyOf(account) !== keyOf(state.account || ""))) load(account);
      else if (!account && !state.preview) {
        generation += 1;
        resetQueues();
        state.account = null;
        state.items = [];
        state.byId = new Map();
        dropBlobs();
        if (panel) panel.close();
        setConnected(false);
      }
    });
    const account = chain.getSnapshot().account;
    if (account) load(account);
    else if (isPreviewRequest()) showPreview();
    else setConnected(false);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
