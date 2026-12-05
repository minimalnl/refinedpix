// Listed: every active Burnt Pix listing on Hup, open to any visitor.
// Cards prefer a fast archive WebP from media.refinedpix.com. Pieces the
// archive does not have use image() on the fractal contract, and only for
// cards that have scrolled into view.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixListed = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const MARK_WALLET = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
  const MARK = MARK_WALLET.toLowerCase();
  const TOKEN_RE = /^0x[0-9a-f]{64}$/;
  const ADDR_RE = /^0x[0-9a-f]{40}$/;
  const HUP_BUY = "https://hup.social/nfts/42/";

  function asInt(value) {
    if (typeof value === "bigint") return value >= 0n ? value : null;
    if (typeof value === "number") {
      if (!Number.isSafeInteger(value) || value < 0) return null;
      return BigInt(value);
    }
    const text = String(value == null ? "" : value).trim();
    if (!/^\d+$/.test(text)) return null;
    return BigInt(text);
  }

  function readBps(value) {
    if (value == null || value === "") return null;
    const n = typeof value === "bigint" ? Number(value) : Number(String(value).trim());
    if (!Number.isInteger(n) || n < 0 || n > Number.MAX_SAFE_INTEGER) return null;
    return n;
  }

  function isActive(row) {
    if (!row || typeof row !== "object") return false;
    if (row.active === false) return false;
    const status = row.status;
    if (status == null || status === "") return true;
    if (status === 1 || status === "1") return true;
    return String(status).toLowerCase() === "active";
  }

  function buyHref(listingId) {
    return `${HUP_BUY}${listingId}`;
  }

  function fractalOf(tokenId) {
    const hex = String(tokenId || "").replace(/^0x/i, "");
    if (hex.length < 40) return "";
    const addr = "0x" + hex.slice(-40).toLowerCase();
    return ADDR_RE.test(addr) && !/^0x0{40}$/.test(addr) ? addr : "";
  }

  function normalizeListing(tokenId, row) {
    if (!isActive(row)) return null;
    const id = String(tokenId || "").toLowerCase();
    if (!TOKEN_RE.test(id)) return null;
    const seller = String(row.seller || "").toLowerCase();
    if (!ADDR_RE.test(seller)) return null;
    const listingId = asInt(row.listingId);
    const price = asInt(row.price);
    if (listingId == null || listingId <= 0n || price == null) return null;
    const decimals = Number(row.decimals == null ? 18 : row.decimals);
    const symbol = String(row.symbol || "LYX").trim();
    return {
      tokenId: id,
      fractal: fractalOf(id),
      listingId: listingId.toString(),
      price: price.toString(),
      decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : 18,
      symbol: /^[A-Za-z0-9]{1,12}$/.test(symbol) ? symbol : "LYX",
      seller,
      referralBps: readBps(row.referralBps),
      url: buyHref(listingId.toString()),
      seed: "",
      blockId: "",
      images: null,
      liveIters: null,
      chainSrc: "",
    };
  }

  function parseListings(data) {
    const listings = data && data.listings;
    if (!listings || typeof listings !== "object" || Array.isArray(listings)) return [];
    const out = [];
    for (const [tokenId, row] of Object.entries(listings)) {
      const item = normalizeListing(tokenId, row);
      if (item) out.push(item);
    }
    return out;
  }

  function filterListings(items, mode, account) {
    const list = items || [];
    if (mode === "mark") return list.filter((item) => item && item.seller === MARK);
    if (mode === "mine") {
      const who = String(account || "").toLowerCase();
      if (!ADDR_RE.test(who)) return [];
      return list.filter((item) => item && item.seller === who);
    }
    return list.slice();
  }

  function byNewest(a, b) {
    const x = BigInt(a.listingId);
    const y = BigInt(b.listingId);
    if (x === y) return 0;
    return x > y ? -1 : 1;
  }

  function pageSlice(items, size, shown) {
    const list = Array.isArray(items) ? items : [];
    const page = Number(size);
    if (!Number.isInteger(page) || page <= 0) return list.slice();
    const count = Number(shown);
    const take = Number.isInteger(count) && count > 0 ? count : page;
    return list.slice(0, take);
  }

  function sortListings(items, mode) {
    const copy = (items || []).slice();
    if (mode === "newest") return copy.sort(byNewest);
    const desc = mode === "price-desc";
    copy.sort((a, b) => {
      const x = BigInt(a.price);
      const y = BigInt(b.price);
      if (x !== y) {
        if (desc) return x > y ? -1 : 1;
        return x < y ? -1 : 1;
      }
      return byNewest(a, b);
    });
    return copy;
  }

  function formatAmount(value, decimals) {
    const dec = Number.isInteger(decimals) && decimals >= 0 ? decimals : 18;
    const scale = 10n ** BigInt(dec);
    const raw = BigInt(value);
    const neg = raw < 0n;
    const abs = neg ? -raw : raw;
    const whole = abs / scale;
    const frac = dec === 0 ? "" : (abs % scale).toString().padStart(dec, "0").replace(/0+$/, "");
    const body = frac ? `${whole.toString()}.${frac}` : whole.toString();
    return neg ? `-${body}` : body;
  }

  function priceLabel(item) {
    if (!item || item.price == null) return "";
    try {
      return `${formatAmount(item.price, item.decimals)} ${item.symbol || "LYX"}`;
    } catch {
      return "";
    }
  }

  function sharedBulk() {
    return globalThis.RefinedPixBulk || null;
  }

  function labelFor(item) {
    const api = sharedBulk();
    if (api && typeof api.pixCaption === "function") return api.pixCaption(item).text;
    if (!item) return "";
    if (item.seed != null && String(item.seed) !== "") return `#${item.seed}`;
    const hex = item.fractal || item.tokenId || "";
    if (hex.length < 10) return hex;
    return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
  }

  function previewKeys(iters) {
    const api = globalThis.RefinedPixBulk;
    if (api && typeof api.previewKeysFor === "function") return api.previewKeysFor(iters);
    const n = Number(iters) || 0;
    if (n >= 7_000_000) return ["10m", "5m", "2m", "1m"];
    if (n >= 4_000_000) return ["5m", "10m", "2m", "1m"];
    if (n >= 2_000_000) return ["2m", "5m", "1m", "10m"];
    return ["1m", "2m", "5m", "10m"];
  }

  function safeRel(value) {
    const rel = String(value || "");
    if (!rel || rel.includes("..") || rel.startsWith("/") || !/^[\w./-]+$/.test(rel)) return "";
    return rel;
  }

  function safeId(value) {
    const id = String(value || "");
    if (!id || !/^[\w.-]+$/.test(id)) return "";
    return id;
  }

  function mediaSrc(item, base) {
    if (!item || !item.images || typeof item.images !== "object") return "";
    const blockId = safeId(item.blockId);
    if (!blockId) return "";
    const root = String(base || "").replace(/\/?$/, "/");
    for (const name of previewKeys(item.liveIters)) {
      const rel = safeRel(item.images[name]);
      if (rel) return `${root}blocks/${blockId}/${rel}`;
    }
    return "";
  }

  function indexArchive(indexes) {
    const map = new Map();
    for (const index of indexes || []) {
      if (!index || !Array.isArray(index.items)) continue;
      const blockId = safeId(index.id);
      if (!blockId) continue;
      for (const row of index.items) {
        if (!row || row.tokenId == null) continue;
        const tokenId = String(row.tokenId).toLowerCase();
        if (!TOKEN_RE.test(tokenId)) continue;
        map.set(tokenId, {
          blockId,
          seed: row.seed == null ? "" : String(row.seed),
          images: row.images && typeof row.images === "object" ? row.images : null,
        });
      }
    }
    return map;
  }

  function applyArchive(items, map) {
    if (!map) return 0;
    let n = 0;
    for (const item of items || []) {
      const hit = map.get(item.tokenId);
      if (!hit) continue;
      item.blockId = hit.blockId;
      item.seed = hit.seed;
      item.images = hit.images;
      n += 1;
    }
    return n;
  }

  return {
    MARK_WALLET,
    MARK,
    HUP_BUY,
    parseListings,
    filterListings,
    sortListings,
    pageSlice,
    buyHref,
    priceLabel,
    formatAmount,
    labelFor,
    mediaSrc,
    previewKeys,
    indexArchive,
    applyArchive,
    fractalOf,
  };
});

(function () {
  if (typeof document === "undefined") return;

  const api = globalThis.RefinedPixListed;
  const bulk = globalThis.RefinedPixBulk;
  const chain = globalThis.RefinedPixChain;
  const MEDIA = "https://media.refinedpix.com/";
  const HUP_LISTINGS = "https://hup.refinedpix.com/";
  const IMAGE_BATCH = 4;
  const ITER_BATCH = 8;
  const en = new Intl.NumberFormat("en-US");

  const els = {
    summary: document.getElementById("summary"),
    filters: document.getElementById("filters"),
    sort: document.getElementById("sort"),
    note: document.getElementById("note"),
    grid: document.getElementById("grid"),
    empty: document.getElementById("empty"),
    retry: document.getElementById("retry"),
    more: document.getElementById("more"),
  };

  const PAGE_SIZE = 24;
  const home = !!(document.body && document.body.classList.contains("home-page"));

  const state = {
    items: [],
    byId: new Map(),
    filter: "mark",
    sort: "price-asc",
    shown: PAGE_SIZE,
    account: "",
    loading: true,
    failed: false,
    home,
  };

  let generation = 0;
  let observer = null;
  let imagePump = false;
  let iterPump = false;
  let archiveMap = null;
  const imageQueue = [];
  const iterQueue = [];
  const blobs = [];

  function accountNow() {
    const account = chain && chain.getSnapshot ? chain.getSnapshot().account : "";
    return account ? String(account).toLowerCase() : "";
  }

  function syncAccount() {
    const next = accountNow();
    const changed = next !== state.account;
    state.account = next;
    if (state.filter === "mine" && (!next || next === api.MARK)) state.filter = "mark";
    return changed;
  }

  function visibleItems() {
    return api.sortListings(api.filterListings(state.items, state.filter, state.account), state.sort);
  }

  function shownItems(items) {
    if (state.filter !== "all") return items;
    return api.pageSlice(items, PAGE_SIZE, state.shown);
  }

  function summaryText() {
    const total = state.items.length;
    const shown = visibleItems();
    if (state.filter === "mark") {
      const who = state.account === api.MARK ? "you" : "Mark";
      return `${en.format(shown.length)} listed by ${who}`;
    }
    if (state.filter === "mine") return `${en.format(shown.length)} listed in this wallet`;
    return `${en.format(total)} listed`;
  }

  function emptyText() {
    if (state.filter === "mark") return state.account === api.MARK
      ? "No listings in this wallet."
      : "No listings from Mark.";
    if (state.filter === "mine") return "No listings in this wallet.";
    return "No listings in this view.";
  }

  function badge(iters) {
    if (!bulk || typeof bulk.refinedBadge !== "function") return null;
    return bulk.refinedBadge(iters);
  }

  function paintIdentity(el, item) {
    const cap = bulk && bulk.pixCaption
      ? bulk.pixCaption(item)
      : { text: api.labelFor(item), copy: "", title: (item && (item.fractal || item.tokenId)) || "" };
    if (el.classList.contains("is-copied")) return;
    el.textContent = cap.text;
    el.dataset.copy = cap.copy || "";
    el.dataset.label = cap.text;
    el.title = cap.title || "";
  }

  function chainImageUrl(text) {
    const value = String(text || "").trim();
    if (!value) return "";
    if (/^data:image\//i.test(value) || /^https?:\/\//i.test(value)) return value;
    if (value.startsWith("<svg") || value.startsWith("<?xml")) {
      const url = URL.createObjectURL(new Blob([value], { type: "image/svg+xml" }));
      blobs.push(url);
      return url;
    }
    return "";
  }

  function dropBlobs() {
    while (blobs.length) {
      const url = blobs.pop();
      try { URL.revokeObjectURL(url); } catch {}
    }
  }

  function cardOf(item) {
    if (!item || !els.grid) return null;
    return els.grid.querySelector(`.listed-card[data-id="${CSS.escape(item.tokenId)}"]`);
  }

  function mediaSrc(item) {
    return api.mediaSrc(item, MEDIA);
  }

  function revealImage(img, thumb, src) {
    const done = () => {
      if (img.getAttribute("src") !== src) return;
      img.hidden = false;
      if (thumb) thumb.classList.remove("empty");
    };
    if (img.complete && img.naturalWidth > 0) {
      done();
      return;
    }
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", () => {
      img.hidden = true;
      if (thumb) thumb.classList.add("empty");
    }, { once: true });
  }

  function paintCard(item) {
    const card = cardOf(item);
    if (!card) return;
    const src = mediaSrc(item) || item.chainSrc || "";
    const img = card.querySelector("img");
    const thumb = card.querySelector(".thumb");
    if (img && src && img.getAttribute("src") !== src) {
      img.alt = "";
      img.src = src;
      revealImage(img, thumb, src);
    } else if (img && src && img.complete && img.naturalWidth > 0) {
      img.hidden = false;
      if (thumb) thumb.classList.remove("empty");
    }
    const id = card.querySelector(".listed-id");
    const label = api.labelFor(item);
    if (id) paintIdentity(id, item);
    const price = api.priceLabel(item);
    card.setAttribute("aria-label", price ? `Burnt Pix ${label}, ${price}` : `Burnt Pix ${label}`);
    const slot = card.querySelector(".refined-slot");
    if (slot) {
      slot.replaceChildren();
      const mark = badge(item.liveIters);
      if (mark) slot.append(mark);
    }
    settle(item);
  }

  function cardElement(item) {
    const article = document.createElement("article");
    article.className = "card listed-card";
    article.dataset.id = item.tokenId;
    const price = api.priceLabel(item);
    const label = api.labelFor(item);
    article.setAttribute("aria-label", price ? `Burnt Pix ${label}, ${price}` : `Burnt Pix ${label}`);

    const thumb = document.createElement("div");
    thumb.className = "thumb empty";
    const img = document.createElement("img");
    img.alt = "";
    img.hidden = true;
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 1024;
    img.height = 1024;
    thumb.append(img);
    article.append(thumb);

    const cap = document.createElement("div");
    cap.className = "cap";

    const top = document.createElement("div");
    top.className = "cap-top";
    const priceEl = document.createElement("span");
    priceEl.className = "listed-price";
    priceEl.textContent = price;
    const slot = document.createElement("span");
    slot.className = "refined-slot";
    top.append(priceEl, slot);
    cap.append(top);

    const id = document.createElement("button");
    id.type = "button";
    id.className = "listed-id";
    paintIdentity(id, item);
    cap.append(id);

    const buy = document.createElement("a");
    buy.className = "listed-buy";
    buy.href = item.url || api.buyHref(item.listingId);
    buy.target = "_blank";
    buy.rel = "noopener";
    buy.textContent = "Buy on Hup ↗";
    cap.append(buy);

    article.append(cap);
    return article;
  }

  function renderFilters() {
    if (!els.filters) return;
    const mark = els.filters.querySelector('[data-filter="mark"]');
    const mine = els.filters.querySelector('[data-filter="mine"]');
    if (mark) mark.textContent = state.account === api.MARK ? "Mine" : "Mark";
    if (mine) mine.hidden = !state.account || state.account === api.MARK;
    for (const button of els.filters.querySelectorAll("[data-filter]")) {
      button.classList.toggle("on", button.dataset.filter === state.filter);
    }
  }

  function render() {
    renderFilters();
    const items = state.loading ? [] : visibleItems();
    const view = state.loading ? [] : shownItems(items);
    const frag = document.createDocumentFragment();
    for (const item of view) frag.append(cardElement(item));
    els.grid.replaceChildren(frag);
    els.summary.textContent = state.loading ? "Loading listings…" : state.failed ? "" : summaryText();
    els.empty.hidden = state.loading || state.failed || view.length > 0;
    els.empty.textContent = emptyText();
    els.note.hidden = !state.failed;
    if (els.retry) els.retry.hidden = !state.failed;
    if (els.more) {
      const rest = !state.loading && !state.failed && state.filter === "all" && view.length < items.length;
      els.more.hidden = !rest;
      els.more.textContent = "Load more";
    }
    watchCards();
  }

  function inView(el) {
    const rect = el.getBoundingClientRect();
    const height = window.innerHeight || 800;
    return rect.bottom > -200 && rect.top < height + 320;
  }

  function consider(item) {
    if (!item) return;
    const ready = !!(mediaSrc(item) || item.chainSrc);
    if (ready) paintCard(item);
    else if (!item.imageQueued && !item.imageFailed) {
      item.imageQueued = true;
      imageQueue.push(item);
    }
    if (item.liveIters == null && !item.iterQueued && !item.iterFailed) {
      item.iterQueued = true;
      iterQueue.push(item);
    }
  }

  function enqueueVisible(items) {
    const ranked = items.filter(Boolean).slice().sort((a, b) => {
      const ca = cardOf(a);
      const cb = cardOf(b);
      const ta = ca ? ca.getBoundingClientRect().top : 0;
      const tb = cb ? cb.getBoundingClientRect().top : 0;
      return ta - tb;
    });
    for (const item of ranked) consider(item);
    pumpImages();
    pumpIters();
  }

  function settle(item) {
    const card = cardOf(item);
    if (!card || !observer) return;
    const hasImage = !!(mediaSrc(item) || item.chainSrc || item.imageFailed);
    const hasIter = item.liveIters != null || item.iterFailed;
    if (hasImage && hasIter) observer.unobserve(card);
  }

  function watchCards() {
    if (observer) observer.disconnect();
    if (!els.grid) return;
    observer = new IntersectionObserver((entries) => {
      const hit = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const item = state.byId.get(entry.target.dataset.id);
        if (item) hit.push(item);
      }
      if (hit.length) enqueueVisible(hit);
    }, { root: null, rootMargin: "200px 0px 320px 0px", threshold: 0.01 });
    const primed = [];
    for (const card of els.grid.querySelectorAll(".listed-card")) {
      const item = state.byId.get(card.dataset.id);
      if (!item) continue;
      if (mediaSrc(item) || item.chainSrc) paintCard(item);
      const needsImage = !(mediaSrc(item) || item.chainSrc || item.imageFailed);
      const needsIter = item.liveIters == null && !item.iterFailed;
      if (needsImage || needsIter) observer.observe(card);
      if (inView(card)) primed.push(item);
    }
    if (primed.length) enqueueVisible(primed);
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
          if (mediaSrc(item) || item.chainSrc) {
            paintCard(item);
            continue;
          }
          if (!item.fractal || !chain || !chain.readImages) {
            item.imageQueued = false;
            item.imageFailed = true;
            paintCard(item);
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
          if (!mediaSrc(item)) {
            const svg = map && map.get ? map.get(item.fractal) : "";
            const src = chainImageUrl(svg);
            if (src) item.chainSrc = src;
            else item.imageFailed = true;
          }
          item.imageQueued = false;
          paintCard(item);
        }
      }
    } finally {
      imagePump = false;
      if (imageQueue.length && gen === generation) pumpImages();
    }
  }

  async function pumpIters() {
    if (iterPump) return;
    iterPump = true;
    const gen = generation;
    try {
      while (iterQueue.length && gen === generation) {
        const batch = [];
        while (iterQueue.length && batch.length < ITER_BATCH) {
          const item = iterQueue.shift();
          if (!item || item.liveIters != null) continue;
          batch.push(item);
        }
        if (!batch.length) continue;
        let map = new Map();
        try {
          if (chain && chain.checkIterations) map = await chain.checkIterations(batch.map((item) => item.tokenId));
        } catch {
          map = new Map();
        }
        if (gen !== generation) return;
        for (const item of batch) {
          if (map && map.has && map.has(item.fractal)) item.liveIters = map.get(item.fractal);
          else item.iterFailed = true;
          item.iterQueued = false;
          paintCard(item);
        }
      }
    } finally {
      iterPump = false;
      if (iterQueue.length && gen === generation) pumpIters();
    }
  }

  function resetQueues() {
    imageQueue.length = 0;
    iterQueue.length = 0;
  }

  function archivePath(block) {
    const path = String((block && block.path) || (block && block.id ? `blocks/${block.id}/index.json` : ""));
    if (!path || path.includes("..") || path.startsWith("/") || /^[a-z]+:/i.test(path) || !/^[\w./-]+$/.test(path)) {
      return "";
    }
    return path;
  }

  function useArchive(gen) {
    if (gen !== generation || !archiveMap || !state.items.length) return;
    api.applyArchive(state.items, archiveMap);
    for (const item of state.items) {
      if (mediaSrc(item)) paintCard(item);
    }
  }

  async function loadArchive(gen) {
    try {
      const res = await fetch(`${MEDIA}blocks.json`);
      if (!res.ok || gen !== generation) return;
      const blocks = await res.json();
      const indexes = await Promise.all((blocks || []).map(async (block) => {
        try {
          const path = archivePath(block);
          if (!path) return null;
          const reply = await fetch(MEDIA + path);
          if (!reply.ok) return null;
          const index = await reply.json();
          if (index && !index.id && block.id) index.id = block.id;
          return index;
        } catch {
          return null;
        }
      }));
      if (gen !== generation) return;
      archiveMap = api.indexArchive(indexes);
      useArchive(gen);
    } catch {
      // image() still paints pieces the archive does not list.
    }
  }

  async function load() {
    const gen = ++generation;
    archiveMap = null;
    resetQueues();
    dropBlobs();
    state.loading = true;
    state.failed = false;
    state.items = [];
    state.byId = new Map();
    if (els.note) {
      els.note.hidden = true;
      els.note.textContent = "";
    }
    render();
    const archive = loadArchive(gen);
    let data = null;
    try {
      const res = await fetch(HUP_LISTINGS, { cache: "no-store" });
      if (!res.ok) throw new Error("Hup listings are unavailable.");
      data = await res.json();
    } catch {
      if (gen !== generation) return;
      state.loading = false;
      state.failed = true;
      if (els.note) els.note.textContent = "Listings could not be loaded.";
      render();
      return;
    }
    if (gen !== generation) return;
    // One worker document holds every listing. All stays unrendered until that filter is chosen.
    state.items = api.parseListings(data);
    state.byId = new Map(state.items.map((item) => [item.tokenId, item]));
    useArchive(gen);
    state.loading = false;
    render();
    await archive;
    if (gen !== generation) return;
    useArchive(gen);
    watchCards();
  }

  function boot() {
    if (!api || !els.grid || (!state.home && (!els.filters || !els.sort))) {
      if (els.note) {
        els.note.hidden = false;
        els.note.textContent = "This page could not load.";
      }
      return;
    }
    syncAccount();
    els.grid.addEventListener("click", async (event) => {
      const button = event.target.closest(".listed-id");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      const value = button.dataset.copy || "";
      if (!value) return;
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(value);
          ok = true;
        }
      } catch {}
      if (!ok) return;
      button.textContent = "Copied";
      button.classList.add("is-copied");
      clearTimeout(button._copyTimer);
      button._copyTimer = setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = button.dataset.label || value;
        button.classList.remove("is-copied");
      }, 900);
    });
    if (els.filters) {
      els.filters.addEventListener("click", (event) => {
        const button = event.target.closest("[data-filter]");
        if (!button || button.hidden) return;
        const next = button.dataset.filter || "mark";
        if (next === state.filter) return;
        if (next === "all") state.shown = PAGE_SIZE;
        state.filter = next;
        render();
      });
    }
    if (els.sort) {
      els.sort.addEventListener("change", () => {
        state.sort = els.sort.value || "price-asc";
        render();
      });
    }
    if (els.more) {
      els.more.addEventListener("click", () => {
        state.shown += PAGE_SIZE;
        render();
      });
    }
    if (els.retry) els.retry.addEventListener("click", () => { load(); });
    if (chain && chain.onChange) {
      chain.onChange(() => {
        const before = state.account;
        const beforeFilter = state.filter;
        syncAccount();
        if (state.account !== before || state.filter !== beforeFilter) render();
        else renderFilters();
      });
    }
    load();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
