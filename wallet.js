(() => {
  // My Pix: the connected wallet's Burnt Pix, with inline Hup prices.
  // Nothing here holds a key. Apply sends one Universal Profile batch,
  // or one transaction per step for a plain account, through the wallet.

  const bulk = window.RefinedPixBulk;
  const chain = window.RefinedPixChain;
  const PAGE = 120;
  const UNTOUCHED_PAGE = 200;
  const IMAGE_BATCH = 4;
  const SORT_KEY = "refinedpix.pix.sort";
  const ITER_PREFIX = "refinedpix.pix.iters.";
  const SEED_PREFIX = "refinedpix.pix.seeds.";
  const GAS_KEY = "refinedpix.pix.gas";
  const VIEWS = new Set(["all", "refined", "untouched"]);
  const SORTS = new Set(["refined", "num-asc", "num-desc", "gas"]);
  const LEVELS = bulk && bulk.REFINED_LEVELS ? bulk.REFINED_LEVELS : ["1M", "2M", "3M", "4M", "7M", "10M"];
  const STEPS = [
    { key: "1m", label: "1M" },
    { key: "2m", label: "2M" },
    { key: "5m", label: "5M" },
    { key: "10m", label: "10M" },
  ];
  const MEDIA = "https://media.refinedpix.com/";
  const HUP_LISTINGS = "https://hup.refinedpix.com/";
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
    bar: document.getElementById("pix-bar"),
    count: document.getElementById("pix-count"),
    status: document.getElementById("pix-status"),
    reset: document.getElementById("pix-reset"),
    apply: document.getElementById("pix-apply"),
    refDefault: document.getElementById("pix-ref-default"),
    refApply: document.getElementById("pix-ref-apply"),
    sort: document.getElementById("pix-sort"),
    levels: document.getElementById("pix-levels"),
    refTools: document.querySelector(".pix-ref-default"),
    overlay: document.getElementById("overlay"),
    sheet: document.querySelector("#overlay .sheet"),
    close: document.getElementById("dlg-close"),
    hero: document.getElementById("dlg-hero"),
    heroImg: document.getElementById("dlg-hero-img"),
    noteLine: document.getElementById("dlg-note"),
    viewBar: document.getElementById("dlg-bar"),
    dlgIters: document.getElementById("dlg-iters"),
    thumbs: document.getElementById("dlg-thumbs"),
    fsOpen: document.getElementById("dlg-fs"),
    prev: document.getElementById("dlg-prev"),
    next: document.getElementById("dlg-next"),
    pos: document.getElementById("dlg-pos"),
    meta: document.getElementById("dlg-meta"),
    fs: document.getElementById("fs"),
    fsClose: document.getElementById("fs-close"),
    fsImg: document.getElementById("fs-img"),
    fsIters: document.getElementById("fs-iters"),
  };

  const state = {
    account: null,
    items: [],
    byId: new Map(),
    edits: new Map(),
    overlays: new Map(),
    filter: "refined",
    sort: "refined",
    levels: new Set(LEVELS),
    shown: PAGE,
    checking: false,
    reading: false,
    archiveSettled: false,
    busy: false,
    status: "",
    statusError: false,
    statusHref: "",
    preview: false,
    defaultRef: "0",
  };

  let generation = 0;
  let paintQueued = false;
  let cardObserver = null;
  let imagePump = false;
  const imageQueue = [];
  const blobs = [];
  let archiveBySeed = new Map();
  let archiveByToken = new Map();
  let viewerId = "";
  let viewerIter = "1m";
  let viewerIterChosen = false;
  let viewerFocus = null;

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

  function httpsUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch {}
    return "";
  }

  function safeRel(value) {
    const rel = String(value || "");
    if (!rel || rel.includes("..") || rel.startsWith("/") || !/^[\w./-]+$/.test(rel)) return "";
    return rel;
  }

  function labelFor(item) {
    return bulk.pixCaption(item).text;
  }

  function listingFromFeed(feed, tokenId, account) {
    if (!feed || !tokenId || !account) return null;
    const row = feed.get(keyOf(tokenId));
    if (!row || String(row.seller || "").toLowerCase() !== account.toLowerCase()) return null;
    return {
      listingId: row.listingId,
      price: row.price,
      decimals: row.decimals == null ? 18 : row.decimals,
      symbol: row.symbol || "LYX",
      url: httpsUrl(row.url),
      seller: row.seller,
      referralBps: row.referralBps == null ? null : row.referralBps,
    };
  }

  function hupHref(item) {
    if (!item.listing) return "";
    if (item.listing.url) return item.listing.url;
    return `https://hup.social/nfts/42/collection/${chain.BURNT_PIX}/${item.tokenId}`;
  }

  function archiveSrc(item, key) {
    if (!item || !item.images || !item.blockId) return "";
    const rel = safeRel(item.images[key]);
    if (!rel) return "";
    return `${MEDIA}blocks/${item.blockId}/${rel}`;
  }

  function hasArchive(item) {
    return STEPS.some((step) => archiveSrc(item, step.key));
  }

  function mediaSrc(item) {
    if (!item) return "";
    for (const name of bulk.previewKeysFor(item.liveIters)) {
      const src = archiveSrc(item, name);
      if (src) return src;
    }
    return "";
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

  function editFor(item) {
    return state.edits.get(keyOf(item.tokenId)) || null;
  }

  function originalPrice(item) {
    if (item.listing && item.listing.price != null) {
      try { return bulk.formatLyxAmount(item.listing.price); } catch { return ""; }
    }
    return "";
  }

  function refBaseline(item) {
    // getListing referralBps is basis points. The field is percent: 200 → 2.
    if (item.listing && item.listing.referralBps != null) {
      try { return bulk.formatRefPercent(item.listing.referralBps); } catch { return "0"; }
    }
    if (item.listing) return "0";
    return state.defaultRef;
  }

  function refValue(item) {
    const edit = editFor(item);
    if (edit && edit.refTouched && !edit.delist) return edit.ref;
    return refBaseline(item);
  }

  function sameRef(item, ref) {
    const parsed = bulk.parseRefPercent(ref);
    const base = bulk.parseRefPercent(refBaseline(item));
    if (parsed.error || base.error) return String(ref == null ? "" : ref).trim() === String(refBaseline(item)).trim();
    return parsed.bps === base.bps;
  }

  function changeFor(item) {
    const edit = editFor(item);
    if (!edit) return null;
    if (edit.delist) return bulk.draftChange(item, edit);
    if (!item.listing && !edit.refTouched) {
      return bulk.draftChange(item, { ...edit, ref: state.defaultRef });
    }
    return bulk.draftChange(item, edit);
  }

  function collectChanges() {
    const out = [];
    for (const item of state.items) {
      const change = changeFor(item);
      if (change) out.push(change);
    }
    return out;
  }

  function activeSort() {
    return bulk.walletSortForView(state.filter, state.sort);
  }

  function pageStep() {
    return state.filter === "untouched" ? UNTOUCHED_PAGE : PAGE;
  }

  // Seeds, images, and cards follow the open view. Iterations still cover
  // every pix, because that is what decides Refined and Untouched.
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

  function inputValue(item) {
    const edit = editFor(item);
    if (edit) return edit.delist ? "" : edit.text;
    return originalPrice(item);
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
      syncBar(false);
    }
  }

  function setStatus(message, flags) {
    state.status = message || "";
    state.statusError = !!(flags && flags.error);
    state.statusHref = (flags && flags.href) || "";
  }

  function syncBar(show) {
    els.bar.hidden = !show;
    document.body.classList.toggle("has-bulk", !!show);
    if (!show) {
      document.documentElement.style.removeProperty("--bulk-h");
      return;
    }
    const measure = () => {
      const height = els.bar.offsetHeight;
      if (height) document.documentElement.style.setProperty("--bulk-h", `${height}px`);
    };
    measure();
    requestAnimationFrame(measure);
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
    const listed = state.items.filter((item) => item.listing).length;
    els.summary.textContent = `${en.format(total)} Burnt Pix · ${en.format(refined)} refined · ${en.format(listed)} listed`;
  }

  function renderBar() {
    const info = bulk.describePending(collectChanges());
    const show = state.busy || info.count > 0 || info.invalid > 0 || !!state.status;
    syncBar(show);
    if (!show) return;
    els.count.textContent = info.text;
    els.status.classList.toggle("is-err", state.statusError);
    els.status.replaceChildren();
    if (state.status) {
      els.status.append(document.createTextNode(state.status));
      if (state.statusHref) {
        els.status.append(document.createTextNode(" "));
        const link = document.createElement("a");
        link.href = state.statusHref;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "View ↗";
        els.status.append(link);
      }
    } else if (info.invalid) {
      const bad = collectChanges().filter((change) => change.kind === "invalid");
      const refBad = bad.filter((change) => change.invalidField === "ref" || change.invalidField === "both").length;
      const priceBad = bad.length - bad.filter((change) => change.invalidField === "ref").length;
      if (refBad && !priceBad) {
        els.status.textContent = refBad === 1
          ? "Enter a referral from 0 to 50%."
          : "Enter a referral from 0 to 50% on each highlighted piece.";
      } else if (refBad && priceBad) {
        els.status.textContent = "Check the highlighted price and referral fields.";
      } else {
        els.status.textContent = info.invalid === 1
          ? "Enter a LYX price before applying."
          : "Enter a LYX price on each highlighted piece.";
      }
    } else {
      els.status.textContent = "";
    }
    els.apply.disabled = state.busy || info.count === 0 || info.invalid > 0;
    els.reset.disabled = state.busy || (info.count === 0 && info.invalid === 0 && !state.status);
    if (els.refDefault) els.refDefault.disabled = state.busy;
    if (els.refApply) els.refApply.disabled = state.busy;
    document.body.classList.toggle("pix-busy", state.busy);
  }

  function emptyCopy() {
    if (state.filter === "untouched") return "No untouched pix in this wallet.";
    if (state.filter === "all") return "No Burnt Pix in this wallet.";
    return "No refined pix in this wallet.";
  }

  function badge(iters) {
    return bulk.refinedBadge ? bulk.refinedBadge(iters) : null;
  }

  function paintCard(card, item) {
    const change = changeFor(item);
    card.classList.toggle("is-pending", !!(change && change.kind !== "invalid"));
    const pending = card.querySelector(".pix-pending");
    if (pending) pending.textContent = change ? change.label : "";
    const field = card.querySelector(".pix-field:not(.pix-ref)");
    const refField = card.querySelector(".pix-ref");
    const invalid = !!(change && change.kind === "invalid");
    const where = change && change.invalidField;
    if (field) field.classList.toggle("is-invalid", invalid && where !== "ref");
    if (refField) refField.classList.toggle("is-invalid", invalid && where !== "price");
    const slot = card.querySelector(".refined-slot");
    if (slot) {
      slot.replaceChildren();
      const mark = badge(item.liveIters);
      if (mark) slot.append(mark);
    }
    const id = card.querySelector(".pix-id");
    if (id && !id.classList.contains("is-copied")) paintIdentity(id, item);
    const stats = card.querySelector(".pix-stats");
    if (stats) {
      const text = bulk.formatHuntLine(item);
      stats.textContent = text;
      stats.classList.toggle("is-empty", text === "—");
    }
    const src = mediaSrc(item) || item.chainSrc || "";
    const img = card.querySelector("img");
    const thumb = card.querySelector(".thumb");
    if (img && src && img.getAttribute("src") !== src) {
      img.alt = "";
      img.hidden = false;
      img.src = src;
      revealImage(img, thumb, src);
    } else if (img && src) {
      revealImage(img, thumb, src);
    }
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

  function cardElement(item) {
    const article = document.createElement("article");
    article.className = "card pix-card";
    article.dataset.id = item.tokenId;

    const thumb = document.createElement("div");
    thumb.className = "thumb empty";
    const art = document.createElement("button");
    art.type = "button";
    art.className = "pix-art";
    art.setAttribute("aria-label", `Open refinement previews for ${labelFor(item)}`);
    const img = document.createElement("img");
    img.alt = "";
    img.hidden = true;
    img.decoding = "async";
    img.loading = "lazy";
    img.width = 1024;
    img.height = 1024;
    art.append(img);
    thumb.append(art);
    article.append(thumb);

    const cap = document.createElement("div");
    cap.className = "cap";

    const top = document.createElement("div");
    top.className = "cap-top";
    if (item.listing) {
      const href = hupHref(item);
      const price = (() => {
        try { return bulk.formatLyxAmount(item.listing.price); } catch { return ""; }
      })();
      const text = price ? `${price} LYX · Hup ↗` : "Hup ↗";
      if (href) {
        const link = document.createElement("a");
        link.className = "hup-buy";
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = text;
        top.append(link);
      } else {
        const span = document.createElement("span");
        span.className = "hup-price";
        span.textContent = text;
        top.append(span);
      }
    } else {
      const quiet = document.createElement("span");
      quiet.className = "badge free";
      quiet.textContent = "Unlisted";
      top.append(quiet);
    }
    const slot = document.createElement("span");
    slot.className = "refined-slot";
    top.append(slot);
    cap.append(top);

    const id = document.createElement("button");
    id.type = "button";
    id.className = "pix-id";
    id.setAttribute("aria-label", "Copy number");
    paintIdentity(id, item);
    cap.append(id);

    const stats = document.createElement("p");
    stats.className = "pix-stats";
    cap.append(stats);

    const row = document.createElement("div");
    row.className = "pix-price";
    const field = document.createElement("label");
    field.className = "pix-field";
    const sr = document.createElement("span");
    sr.className = "sr";
    sr.textContent = `Price in LYX for ${labelFor(item)}`;
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Price LYX";
    input.dataset.token = item.tokenId;
    input.dataset.field = "price";
    input.value = inputValue(item);
    input.disabled = state.busy;
    const unit = document.createElement("span");
    unit.className = "pix-unit";
    unit.textContent = "LYX";
    field.append(sr, input, unit);
    row.append(field);

    const refField = document.createElement("label");
    refField.className = "pix-field pix-ref";
    const refSr = document.createElement("span");
    refSr.className = "sr";
    refSr.textContent = `Referral percent for ${labelFor(item)}`;
    const refTag = document.createElement("span");
    refTag.className = "pix-ref-tag";
    refTag.textContent = "Ref %";
    const refInput = document.createElement("input");
    refInput.type = "text";
    refInput.inputMode = "decimal";
    refInput.autocomplete = "off";
    refInput.spellcheck = false;
    refInput.placeholder = "0";
    refInput.setAttribute("aria-label", `Ref % for ${labelFor(item)}`);
    refInput.dataset.token = item.tokenId;
    refInput.dataset.field = "ref";
    refInput.value = refValue(item);
    refInput.disabled = state.busy;
    refField.append(refSr, refTag, refInput);
    row.append(refField);

    if (item.listing) {
      const delist = document.createElement("button");
      delist.type = "button";
      delist.className = "pix-delist";
      const change = changeFor(item);
      delist.textContent = change && change.kind === "cancel" ? "Undo" : "Delist";
      delist.disabled = state.busy;
      delist.addEventListener("click", () => toggleDelist(item));
      row.append(delist);
    }
    cap.append(row);

    const pending = document.createElement("p");
    pending.className = "pix-pending";
    cap.append(pending);
    article.append(cap);

    input.addEventListener("input", () => onPriceInput(item, input));
    refInput.addEventListener("input", () => onRefInput(item, refInput));
    paintCard(article, item);
    return article;
  }

  function syncCard(input, item) {
    if (state.status && !state.busy) setStatus("");
    const card = input.closest(".pix-card");
    if (card) {
      paintCard(card, item);
      const button = card.querySelector(".pix-delist");
      const change = changeFor(item);
      if (button) button.textContent = change && change.kind === "cancel" ? "Undo" : "Delist";
    }
    renderBar();
  }

  function onPriceInput(item, input) {
    const text = input.value;
    const id = keyOf(item.tokenId);
    const existing = state.edits.get(id);
    const refTouched = !!(existing && existing.refTouched && !existing.delist);
    const ref = refTouched ? existing.ref : undefined;
    const samePrice = text.trim() === originalPrice(item);
    const refOk = !refTouched || sameRef(item, ref);
    if (samePrice && refOk) state.edits.delete(id);
    else state.edits.set(id, { text, delist: false, refTouched, ref });
    syncCard(input, item);
  }

  function onRefInput(item, input) {
    const ref = input.value;
    const id = keyOf(item.tokenId);
    const existing = state.edits.get(id);
    const text = existing && !existing.delist ? existing.text : originalPrice(item);
    const samePrice = text.trim() === originalPrice(item);
    const parsed = bulk.parseRefPercent(ref);
    if (samePrice && !parsed.error && sameRef(item, ref)) state.edits.delete(id);
    else state.edits.set(id, { text, ref, delist: false, refTouched: true });
    syncCard(input, item);
  }

  function toggleDelist(item) {
    const id = keyOf(item.tokenId);
    const change = changeFor(item);
    if (change && change.kind === "cancel") state.edits.delete(id);
    else state.edits.set(id, { text: "", delist: true });
    if (state.status && !state.busy) setStatus("");
    scheduleRender();
  }

  function renderGrid() {
    if (els.refTools) els.refTools.hidden = state.filter === "refined";
    renderChips();
    if (!state.preview && state.items.length && !pageReady()) {
      els.grid.replaceChildren();
      els.empty.hidden = true;
      els.more.hidden = true;
      return;
    }
    const active = document.activeElement;
    const focusId = active && active.dataset ? active.dataset.token || "" : "";
    const focusField = active && active.dataset && active.dataset.field ? active.dataset.field : "";
    const caret = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const filtered = visibleItems();
    const slice = filtered.slice(0, state.shown);
    const frag = document.createDocumentFragment();
    for (const item of slice) frag.append(cardElement(item));
    els.grid.replaceChildren(frag);
    const waiting = (state.reading || (state.checking && !pageReady())) && !slice.length;
    els.empty.hidden = slice.length > 0 || waiting;
    els.empty.textContent = emptyCopy();
    const left = filtered.length - slice.length;
    els.more.hidden = left <= 0;
    if (left > 0) els.more.textContent = "Load more";
    if (focusId) {
      const match = [...els.grid.querySelectorAll("input[data-token]")].find((input) => {
        return input.dataset.token === focusId && (input.dataset.field || "price") === (focusField || "price");
      });
      if (match) {
        match.focus();
        if (caret != null) {
          try { match.setSelectionRange(caret, caret); } catch {}
        }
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
      renderBar();
    });
  }

  function cardOf(item) {
    if (!item || !els.grid || item.tokenId == null) return null;
    try {
      return els.grid.querySelector(`.pix-card[data-id="${CSS.escape(String(item.tokenId))}"]`);
    } catch {
      return null;
    }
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
    if (!item || !viewNeedsDetail(item)) return;
    if (mediaSrc(item) || item.chainSrc) {
      const card = cardOf(item);
      if (card) paintCard(card, item);
    } else if (state.archiveSettled && !item.imageQueued && !item.imageFailed && item.fractal) {
      item.imageQueued = true;
      imageQueue.push(item);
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
  }

  function watchCards() {
    if (cardObserver) cardObserver.disconnect();
    if (!els.grid) return;
    cardObserver = new IntersectionObserver((entries) => {
      const hit = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const item = state.byId.get(keyOf(entry.target.dataset.id));
        if (item) hit.push(item);
      }
      if (hit.length) enqueueVisible(hit);
    }, { root: null, rootMargin: "240px 0px 720px 0px", threshold: 0.01 });
    const primed = [];
    for (const card of els.grid.querySelectorAll(".pix-card")) {
      const item = state.byId.get(keyOf(card.dataset.id));
      if (!item) continue;
      const needsImage = state.archiveSettled && !(mediaSrc(item) || item.chainSrc || item.imageFailed);
      if (needsImage) cardObserver.observe(card);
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
          if (!viewNeedsDetail(item)) {
            item.imageQueued = false;
            continue;
          }
          if (mediaSrc(item) || item.chainSrc) {
            const card = cardOf(item);
            if (card) paintCard(card, item);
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
          if (!mediaSrc(item)) {
            const svg = map && map.get ? map.get(item.fractal) : "";
            const src = chainImageUrl(svg);
            if (src) item.chainSrc = src;
            else item.imageFailed = true;
          }
          item.imageQueued = false;
          const card = cardOf(item);
          if (card) paintCard(card, item);
          if (viewerId && keyOf(item.tokenId) === viewerId) paintViewerImages();
        }
      }
    } finally {
      imagePump = false;
      if (imageQueue.length && gen === generation) pumpImages();
    }
  }

  async function fetchFeed() {
    const res = await fetch(HUP_LISTINGS, { cache: "no-store" });
    if (!res.ok) throw new Error("Hup listings are unavailable.");
    const data = await res.json();
    const feed = new Map();
    const listings = data && data.listings;
    if (listings && typeof listings === "object") {
      for (const [id, row] of Object.entries(listings)) {
        if (id && row) feed.set(keyOf(id), row);
      }
    }
    return feed;
  }

  async function refreshFeed(account) {
    let feed = null;
    try { feed = await fetchFeed(); } catch { return; }
    for (const item of state.items) {
      const id = keyOf(item.tokenId);
      const next = listingFromFeed(feed, item.tokenId, account);
      const overlay = state.overlays.get(id);
      const prevBps = item.listing && item.listing.referralBps != null ? item.listing.referralBps : null;
      if (!overlay) {
        item.listing = keepReferral(next, prevBps);
        continue;
      }
      if (overlay.kind === "cancel") {
        if (!next) state.overlays.delete(id);
        item.listing = null;
        continue;
      }
      if (next) {
        try {
          if (BigInt(next.price) === overlay.wei) {
            const overlayBps = overlay.referralBps == null ? null : BigInt(overlay.referralBps);
            const feedBps = next.referralBps == null ? null : BigInt(next.referralBps);
            if (feedBps != null && overlayBps != null && feedBps === overlayBps) state.overlays.delete(id);
            const kept = overlayBps != null ? overlay.referralBps : prevBps;
            item.listing = keepReferral(next, kept);
            continue;
          }
        } catch {}
      }
      const keptBps = overlay.referralBps == null
        ? ((next && next.referralBps != null) ? next.referralBps : prevBps)
        : overlay.referralBps;
      item.listing = {
        listingId: (next && next.listingId) || overlay.listingId || "",
        price: overlay.wei.toString(),
        decimals: 18,
        symbol: "LYX",
        url: (next && next.url) || "",
        seller: account,
        referralBps: keptBps,
        referralKnown: keptBps != null,
      };
    }
  }

  function keepReferral(next, prevBps) {
    if (!next) return null;
    if (next.referralBps != null) return next;
    if (prevBps == null) return next;
    return { ...next, referralBps: prevBps, referralKnown: true };
  }

  async function hydrateReferrals(gen) {
    const ids = [];
    for (const item of state.items) {
      if (item.listing && item.listing.listingId != null && item.listing.listingId !== "") {
        ids.push(item.listing.listingId);
      }
    }
    if (!ids.length || !chain.readHupListings) return;
    let map;
    try { map = await chain.readHupListings(ids); } catch { return; }
    if (gen !== generation) return;
    let changed = false;
    for (const item of state.items) {
      if (!item.listing || item.listing.listingId == null || item.listing.listingId === "") continue;
      let key = "";
      try { key = BigInt(item.listing.listingId).toString(); } catch { continue; }
      const row = map.get(key);
      if (!row) continue;
      const id = keyOf(item.tokenId);
      const overlay = state.overlays.get(id);
      if (overlay && overlay.kind !== "cancel" && overlay.referralBps != null) {
        try {
          const sameBps = BigInt(overlay.referralBps) === row.referralBps;
          const samePrice = overlay.wei != null && row.price === BigInt(overlay.wei);
          if (sameBps && samePrice) state.overlays.delete(id);
          else continue;
        } catch {
          continue;
        }
      }
      const prev = item.listing.referralBps == null ? null : (() => {
        try { return BigInt(item.listing.referralBps); } catch { return null; }
      })();
      if (prev !== row.referralBps) changed = true;
      item.listing.referralBps = row.referralBps;
      item.listing.referralKnown = true;
    }
    if (changed && gen === generation) scheduleRender();
  }

  function safeBlockPath(value) {
    const path = String(value || "");
    if (!path || path.includes("..") || path.startsWith("/") || /^[a-z]+:/i.test(path) || !/^[\w./-]+$/.test(path)) return "";
    return path;
  }

  function safeBlockId(value) {
    const id = String(value || "");
    if (!id || !/^[\w.-]+$/.test(id)) return "";
    return id;
  }

  function applyStat(item, row, overwrite) {
    if (!row) return;
    const fill = (empty) => overwrite || empty;
    // Gas comes only from the archive row. A later seed row must not replace a token row.
    if (fill(item.gasPerIter == null || item.gasPerIter === "") && row.gasPerIter != null && row.gasPerIter !== "") {
      item.gasPerIter = row.gasPerIter;
    }
    if (fill(item.coverage == null) && row.coverage != null && row.coverage !== "") item.coverage = row.coverage;
    if (fill(!item.tier) && row.tier) item.tier = String(row.tier);
    if (fill(!item.fullAt) && row.fullAt) item.fullAt = String(row.fullAt);
  }

  function applyArchiveToItem(item) {
    if (!item) return;
    const hit = archiveByToken.get(keyOf(item.tokenId));
    if (hit) {
      if (hit.seed) item.seed = hit.seed;
      if (hit.images && hit.blockId) {
        item.images = hit.images;
        item.blockId = hit.blockId;
      }
      applyStat(item, hit, false);
    }
    if (item.seed) {
      item.seedFailed = false;
      const stat = archiveBySeed.get(String(item.seed));
      applyStat(item, stat, false);
      if ((!item.images || !item.blockId) && stat && stat.images && stat.blockId) {
        item.images = stat.images;
        item.blockId = stat.blockId;
      }
    }
  }

  async function readJson(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadArchive(gen) {
    try {
      const blocks = await readJson(`${MEDIA}blocks.json`);
      const blokIndexes = await Promise.all((Array.isArray(blocks) ? blocks : []).map(async (block) => {
        const path = safeBlockPath(block && (block.path || (block.id ? `blocks/${block.id}/index.json` : "")));
        if (!path) return null;
        const index = await readJson(MEDIA + path);
        if (index && block && block.id && !index.id) index.id = block.id;
        return index;
      }));
      const parts = await readJson("eerste_1m.json");
      const eersteIndexes = await Promise.all((Array.isArray(parts) ? parts : []).map(async (part) => {
        const path = safeBlockPath(part && part.path);
        if (!path) return null;
        return readJson(path);
      }));
      if (gen !== generation) return;
      const bySeed = new Map();
      const rememberSeed = (row, blockId, overwriteImages) => {
        if (!row || row.seed == null || row.seed === "") return;
        const seed = String(row.seed);
        const prev = bySeed.get(seed) || {};
        const next = {
          gasPerIter: overwriteImages && row.gasPerIter != null && row.gasPerIter !== ""
            ? row.gasPerIter
            : (prev.gasPerIter != null ? prev.gasPerIter : row.gasPerIter),
          coverage: prev.coverage != null ? prev.coverage : row.coverage,
          tier: prev.tier || row.tier,
          fullAt: prev.fullAt || row.fullAt,
          images: prev.images || null,
          blockId: prev.blockId || "",
        };
        const id = safeBlockId(blockId);
        if (row.images && id && (overwriteImages || !next.images)) {
          next.images = row.images;
          next.blockId = id;
        }
        bySeed.set(seed, next);
      };
      for (const index of eersteIndexes) {
        if (!index || !Array.isArray(index.items)) continue;
        const blockId = safeBlockId(index.id);
        for (const row of index.items) rememberSeed(row, blockId, false);
      }
      const byToken = new Map();
      for (const index of blokIndexes) {
        if (!index || !Array.isArray(index.items)) continue;
        const blockId = safeBlockId(index.id);
        for (const row of index.items) {
          rememberSeed(row, blockId, true);
          if (!row || !row.tokenId) continue;
          byToken.set(keyOf(row.tokenId), {
            seed: row.seed == null ? "" : String(row.seed),
            images: row.images || null,
            blockId,
            gasPerIter: row.gasPerIter,
            coverage: row.coverage,
            tier: row.tier,
            fullAt: row.fullAt,
            currentIterations: row.currentIterations,
          });
        }
      }
      archiveBySeed = bySeed;
      archiveByToken = byToken;
      for (const item of state.items) applyArchiveToItem(item);
      if (viewerId) {
        paintViewerImages();
        paintViewerMeta();
      }
    } catch {
      // image() still paints pieces the archive does not list.
    } finally {
      if (gen === generation) {
        state.archiveSettled = true;
        scheduleRender();
      }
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

  function retireGasCache() {
    // Estimates used to be stored here and were far from the index values.
    try { localStorage.removeItem(GAS_KEY); } catch {}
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
    if (!state.account) return;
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

  function paintIdentity(el, item) {
    const cap = bulk.pixCaption(item);
    el.textContent = cap.text;
    el.dataset.copy = cap.copy || "";
    el.dataset.label = cap.text;
    el.removeAttribute("title");
  }

  async function copyValue(el) {
    const value = el.dataset.copy || "";
    if (!value) return;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const area = document.createElement("textarea");
        area.value = value;
        area.readOnly = true;
        area.style.position = "fixed";
        area.style.left = "-999px";
        document.body.append(area);
        area.select();
        ok = document.execCommand("copy");
        area.remove();
      } catch {}
    }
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
    for (const item of needSeeds) item.seedQueued = true;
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
              if (seed == null) {
                if (!quiet && !item.seed) item.seedFailed = true;
              } else {
                item.seed = String(seed);
                item.seedFailed = false;
                applyArchiveToItem(item);
                if (viewerId && keyOf(item.tokenId) === viewerId) {
                  paintViewerImages();
                  paintViewerMeta();
                }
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
      for (const item of needSeeds) item.seedQueued = false;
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
    resetQueues();
    dropBlobs();
    state.preview = false;
    state.archiveSettled = false;
    state.account = account;
    state.items = [];
    state.byId = new Map();
    state.edits = new Map();
    state.overlays = new Map();
    state.shown = pageStep();
    state.reading = true;
    setStatus("");
    setConnected(true);
    els.retry.hidden = true;
    els.summary.textContent = "Reading the wallet…";
    els.note.hidden = false;
    els.note.textContent = "Reading the wallet…";
    els.grid.replaceChildren();
    els.empty.hidden = true;
    renderBar();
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
    let feed = new Map();
    try { feed = await fetchFeed(); } catch { feed = new Map(); }
    if (gen !== generation) return;
    state.items = ids.map((tokenId) => {
      const fractal = chain.fractalAddress(tokenId);
      const item = {
        tokenId,
        fractal,
        seed: "",
        blockId: "",
        images: null,
        liveIters: null,
        chainSrc: "",
        listing: listingFromFeed(feed, tokenId, account),
      };
      state.byId.set(keyOf(tokenId), item);
      return item;
    });
    state.reading = false;
    archiveBySeed = new Map();
    archiveByToken = new Map();
    retireGasCache();
    applyCaches(account);
    loadArchive(gen);
    hydrateReferrals(gen);
    await resolveFacts(gen);
  }

  async function applyChanges() {
    if (state.busy || state.preview) return;
    const changes = collectChanges().filter((change) => change.kind !== "invalid");
    const info = bulk.describePending(changes);
    if (!info.count) return;
    const account = chain.getSnapshot().account;
    if (!account) return;
    state.busy = true;
    setStatus("Checking listings…");
    renderBar();
    try {
      const watched = changes.filter((change) => change.kind === "update" || change.kind === "cancel");
      if (watched.length) {
        const onchain = await chain.readHupListings(watched.map((change) => change.listingId));
        for (const change of watched) {
          const row = onchain.get(BigInt(change.listingId).toString());
          if (!row || row.status !== bulk.LISTING_ACTIVE || row.seller.toLowerCase() !== account.toLowerCase()) {
            throw new Error("A listing is no longer active. Refresh and try again.");
          }
          if (row.token.toLowerCase() !== bulk.ZERO_ADDRESS) {
            throw new Error("A listing is not priced in LYX.");
          }
          if (change.kind === "update" && !change.referralChanged) change.referralBps = row.referralBps;
          if (change.kind === "update" && change.referralChanged) {
            const bps = BigInt(change.referralBps);
            if (bps < 0n || bps > BigInt(bulk.MAX_REFERRAL_BPS)) {
              throw new Error("Enter a referral from 0 to 50%.");
            }
          }
        }
      }
      const lists = changes.filter((change) => change.kind === "list");
      const operators = lists.length
        ? await chain.readOperators(bulk.HUP_TRADE, lists.map((change) => change.tokenId))
        : new Map();
      const prepared = bulk.preparePriceChanges(changes, { account, operators });
      const result = await chain.submitPriceChanges({
        prepared,
        onStatus: (message) => {
          setStatus(message);
          renderBar();
        },
      });
      const done = new Set((result.doneIds || []).map(keyOf));
      if (done.size) {
        for (const change of changes) {
          if (!done.has(keyOf(change.tokenId))) continue;
          state.edits.delete(keyOf(change.tokenId));
          if (change.kind === "cancel" || change.kind === "update" || change.kind === "list") {
            state.overlays.set(keyOf(change.tokenId), {
              kind: change.kind,
              wei: change.wei,
              listingId: change.listingId,
              referralBps: change.referralBps,
            });
          }
        }
        await refreshFeed(account);
        await hydrateReferrals(generation);
      }
      setStatus(result.message || "", {
        error: !!result.error && !result.cancelled,
        href: result.href || "",
      });
      if (result.ok) {
        setTimeout(() => {
          if (!state.busy && bulk.describePending(collectChanges()).count === 0) {
            setStatus("");
            renderBar();
          }
        }, 4200);
      }
    } catch (error) {
      setStatus(error && error.message ? error.message : "Could not apply the changes.", { error: true });
    } finally {
      state.busy = false;
      scheduleRender();
    }
  }

  function resetEdits() {
    if (state.busy) return;
    state.edits.clear();
    setStatus("");
    scheduleRender();
  }

  async function applyDefaultRef() {
    if (state.busy) return;
    const gen = generation;
    const parsed = bulk.parseRefPercent(state.defaultRef);
    if (parsed.error) {
      if (els.refDefault) els.refDefault.classList.add("is-invalid");
      setStatus(parsed.error, { error: true });
      renderBar();
      return;
    }
    const text = bulk.formatRefPercent(parsed.bps);
    state.defaultRef = text;
    if (els.refDefault) {
      els.refDefault.value = text;
      els.refDefault.classList.remove("is-invalid");
    }
    const unknown = state.items.some((item) => item.listing && item.listing.referralBps == null);
    if (unknown && !state.preview) {
      setStatus("Reading referrals…");
      renderBar();
      await hydrateReferrals(gen);
      if (gen !== generation || state.busy) return;
    }
    let skipped = 0;
    for (const item of state.items) {
      const id = keyOf(item.tokenId);
      const existing = state.edits.get(id);
      if (existing && existing.delist) continue;
      if (!item.listing) {
        if (existing && existing.refTouched) {
          if (String(existing.text || "").trim() === "") state.edits.delete(id);
          else state.edits.set(id, { text: existing.text, delist: false, refTouched: false });
        }
        continue;
      }
      if (item.listing.referralBps == null) {
        skipped += 1;
        continue;
      }
      const priceText = existing && !existing.delist ? existing.text : originalPrice(item);
      const known = bulk.formatRefPercent(item.listing.referralBps);
      if (priceText.trim() === originalPrice(item) && text === known) {
        state.edits.delete(id);
        continue;
      }
      state.edits.set(id, { text: priceText, ref: text, delist: false, refTouched: true });
    }
    if (skipped) setStatus("Referral is still unknown on some listings.");
    else if (state.status && !state.busy) setStatus("");
    scheduleRender();
  }

  function showPreview() {
    state.preview = true;
    state.account = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
    state.edits = new Map();
    state.overlays = new Map();
    state.items = [];
    state.byId = new Map();
    state.defaultRef = "0";
    if (els.refDefault) els.refDefault.value = "0";
    state.archiveSettled = true;
    const samples = [
      { n: 1, seed: "311614", iters: 400000, price: "75", id: 11, color: "#8AA184", bps: 200, blockId: "eerste_1m_01", images: { "1m": "img/311614_1m.webp", "2m": "img/311614_2m.webp", "5m": "img/311614_5m.webp", "10m": "img/311614_10m.webp" } },
      { n: 2, seed: "900001", iters: 1000000, price: "40", id: 12, color: "#6E8F78" },
      { n: 3, seed: "1500000", iters: 3000000, price: "", id: 13, color: "#5A6E86", edit: "50", ref: "3" },
      { n: 4, seed: "4200000", iters: 10000000, price: "30", id: 14, color: "#5C4A30", gas: 2795 },
      { n: 5, seed: "207875068", iters: 7000000, price: "75", id: 15, color: "#7A6544", bps: 0, gas: 3100 },
      { n: 6, seed: "12", iters: 0, price: "", id: 16, color: "#696F6A" },
      { n: 7, seed: "", iters: 2000000, price: "", id: 17, color: "#4A6678" },
    ];
    for (const sample of samples) {
      const tokenId = "0x" + sample.n.toString(16).padStart(64, "0");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#202020"/><rect x="6" y="6" width="52" height="52" fill="${sample.color}"/></svg>`;
      const item = {
        tokenId,
        fractal: chain.fractalAddress(tokenId),
        seed: sample.seed,
        seedFailed: sample.seed === "",
        blockId: sample.blockId || "",
        images: sample.images || null,
        liveIters: sample.iters,
        gasPerIter: sample.gas,
        coverage: sample.cov,
        tier: sample.tier || "",
        fullAt: sample.fullAt || "",
        chainSrc: `data:image/svg+xml,${encodeURIComponent(svg)}`,
        listing: sample.price ? {
          listingId: sample.id,
          price: bulk.lyxToWei(sample.price).toString(),
          decimals: 18,
          symbol: "LYX",
          url: `https://hup.social/nfts/42/${sample.id}`,
          seller: state.account,
          referralBps: BigInt(sample.bps || 0),
          referralKnown: true,
        } : null,
      };
      if (sample.edit || sample.ref) {
        state.edits.set(keyOf(tokenId), {
          text: sample.edit || sample.price || "",
          ref: sample.ref,
          delist: false,
          refTouched: sample.ref != null,
        });
      }
      state.items.push(item);
      state.byId.set(keyOf(tokenId), item);
    }
    setConnected(true);
    els.note.hidden = true;
    syncControls();
    renderSummary();
    renderGrid();
    renderBar();
    loadArchive(generation);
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

  function viewerList() {
    return visibleItems();
  }

  function viewerItem() {
    if (!viewerId) return null;
    return viewerList().find((item) => keyOf(item.tokenId) === viewerId) || null;
  }

  function preferredIter(item) {
    const key = bulk.bestPreviewKey ? bulk.bestPreviewKey(item && item.images) : "";
    if (key && archiveSrc(item, key)) return key;
    for (const name of ["10m", "5m", "2m", "1m"]) {
      if (archiveSrc(item, name)) return name;
    }
    return "1m";
  }

  function fillViewerImage(node, src, alt) {
    if (!node) return;
    if (src) {
      node.hidden = false;
      node.alt = alt || "";
      if (node.getAttribute("src") !== src) node.src = src;
    } else {
      node.removeAttribute("src");
      node.alt = "";
      node.hidden = true;
    }
  }

  function renderIterBar(root, selected, enabled) {
    if (!root) return;
    root.replaceChildren();
    if (!enabled) return;
    for (const step of STEPS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.iter = step.key;
      btn.textContent = step.label;
      btn.classList.toggle("on", step.key === selected);
      btn.addEventListener("click", () => setViewerIter(step.key));
      root.append(btn);
    }
  }

  function paintViewerImages() {
    const item = viewerItem();
    if (!item || !els.overlay) return;
    const archive = hasArchive(item);
    if (archive && !viewerIterChosen) viewerIter = preferredIter(item);
    const step = STEPS.find((row) => row.key === viewerIter) || STEPS[0];
    const src = archive ? archiveSrc(item, step.key) : (item.chainSrc || "");
    const alt = archive ? `${item.seed || ""} at ${step.label}` : (item.seed ? String(item.seed) : "");
    fillViewerImage(els.heroImg, src, alt);
    fillViewerImage(els.fsImg, src, alt);
    if (els.hero) els.hero.classList.toggle("empty", !src);
    if (els.noteLine) els.noteLine.hidden = archive;
    if (els.viewBar) els.viewBar.hidden = !archive;
    if (els.thumbs) els.thumbs.hidden = !archive;
    if (els.fsIters) els.fsIters.hidden = !archive;
    renderIterBar(els.dlgIters, viewerIter, archive);
    renderIterBar(els.fsIters, viewerIter, archive);
    if (els.thumbs && archive) {
      els.thumbs.replaceChildren();
      for (const row of STEPS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.iter = row.key;
        btn.classList.toggle("on", row.key === viewerIter);
        const thumbSrc = archiveSrc(item, row.key);
        if (thumbSrc) {
          const img = document.createElement("img");
          img.src = thumbSrc;
          img.alt = row.label;
          btn.append(img);
        } else {
          const ph = document.createElement("div");
          ph.className = "ph";
          btn.append(ph);
        }
        const cap = document.createElement("span");
        cap.textContent = row.label;
        btn.append(cap);
        btn.addEventListener("click", () => setViewerIter(row.key));
        els.thumbs.append(btn);
      }
    } else if (els.thumbs) {
      els.thumbs.replaceChildren();
    }
  }

  function paintViewerMeta() {
    const item = viewerItem();
    const detail = window.RefinedPixDetail;
    if (!item || !els.meta || !detail) return;
    const list = viewerList();
    const index = list.findIndex((row) => keyOf(row.tokenId) === viewerId);
    if (els.pos) els.pos.textContent = `${en.format(index + 1)} / ${en.format(list.length)}`;
    if (els.prev) els.prev.disabled = index <= 0;
    if (els.next) els.next.disabled = index < 0 || index >= list.length - 1;
    els.meta.replaceChildren(detail.renderIdentity(item, (value) => copyText(value)), detail.renderFacts(item));
    if (!item.tokenId) return;
    const links = document.createElement("div");
    links.className = "links";
    const ue = document.createElement("a");
    ue.href = `https://universaleverything.io/asset/${chain.BURNT_PIX}/tokenId/${item.tokenId}`;
    ue.target = "_blank";
    ue.rel = "noopener";
    ue.textContent = "Universal Everything ↗";
    links.append(ue);
    const href = hupHref(item);
    if (href) {
      const hup = document.createElement("a");
      hup.href = href;
      hup.target = "_blank";
      hup.rel = "noopener";
      hup.textContent = "Hup ↗";
      links.append(hup);
    }
    els.meta.append(links);
  }

  async function copyText(value) {
    const text = String(value || "");
    if (!text) return false;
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

  function renderViewer(focusClose) {
    const item = viewerItem();
    if (!item || !els.overlay) return;
    paintViewerImages();
    paintViewerMeta();
    els.overlay.hidden = false;
    document.body.style.overflow = "hidden";
    if (focusClose && els.close) els.close.focus();
  }

  function ensureChainImage(item) {
    if (!item || hasArchive(item) || item.chainSrc || item.imageFailed || !item.fractal) return;
    if (item.imageQueued) return;
    item.imageQueued = true;
    imageQueue.unshift(item);
    pumpImages();
  }

  function openViewer(item) {
    if (!item) return;
    viewerFocus = document.activeElement;
    viewerId = keyOf(item.tokenId);
    viewerIterChosen = false;
    viewerIter = hasArchive(item) ? preferredIter(item) : "1m";
    renderViewer(true);
    ensureChainImage(item);
  }

  function shiftViewer(delta) {
    const list = viewerList();
    const index = list.findIndex((row) => keyOf(row.tokenId) === viewerId);
    const next = list[index + delta];
    if (!next) return;
    viewerId = keyOf(next.tokenId);
    viewerIterChosen = false;
    viewerIter = hasArchive(next) ? preferredIter(next) : "1m";
    renderViewer(false);
    ensureChainImage(next);
  }

  function setViewerIter(key) {
    if (!STEPS.some((step) => step.key === key)) return;
    viewerIterChosen = true;
    viewerIter = key;
    paintViewerImages();
  }

  function stepNeighbor(delta) {
    const index = STEPS.findIndex((step) => step.key === viewerIter);
    const next = STEPS[index + delta];
    return next ? next.key : viewerIter;
  }

  function closeFullscreen() {
    if (!els.fs || els.fs.hidden) return;
    els.fs.hidden = true;
  }

  function openFullscreen() {
    const item = viewerItem();
    if (!item || !els.fs) return;
    paintViewerImages();
    els.fs.hidden = false;
    if (els.fsClose) els.fsClose.focus();
  }

  function closeViewer() {
    closeFullscreen();
    if (!els.overlay || els.overlay.hidden) return;
    els.overlay.hidden = true;
    document.body.style.overflow = "";
    viewerId = "";
    const back = viewerFocus;
    viewerFocus = null;
    if (back && typeof back.focus === "function") back.focus();
  }

  function syncControls() {
    for (const node of els.filters.querySelectorAll("[data-filter]")) {
      node.classList.toggle("on", node.dataset.filter === state.filter);
    }
    syncSortMenu();
    if (els.refTools) els.refTools.hidden = state.filter === "refined";
    renderChips();
  }

  function restorePrefs() {
    const sort = stored(SORT_KEY);
    state.filter = "refined";
    if (SORTS.has(sort)) state.sort = sort;
    syncControls();
  }

  function boot() {
    if (!bulk || !chain) {
      els.note.hidden = false;
      els.note.textContent = "This page could not load.";
      return;
    }
    retireGasCache();
    restorePrefs();
    els.filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button || state.busy) return;
      const next = button.dataset.filter;
      state.filter = VIEWS.has(next) ? next : "refined";
      state.shown = pageStep();
      closeViewer();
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
        if (!button || button.disabled || state.busy) return;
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
      if (event.target.closest("input, textarea, a, label, .pix-delist")) return;
      const art = event.target.closest(".pix-art");
      if (!art) return;
      const card = art.closest(".pix-card");
      const item = card && state.byId.get(keyOf(card.dataset.id));
      if (item) openViewer(item);
    });
    if (els.close) els.close.addEventListener("click", closeViewer);
    if (els.overlay) {
      els.overlay.addEventListener("click", (event) => {
        if (event.target === els.overlay) closeViewer();
      });
    }
    if (els.hero) els.hero.addEventListener("click", openFullscreen);
    if (els.fsOpen) els.fsOpen.addEventListener("click", openFullscreen);
    if (els.prev) els.prev.addEventListener("click", () => shiftViewer(-1));
    if (els.next) els.next.addEventListener("click", () => shiftViewer(1));
    if (els.fsClose) {
      els.fsClose.addEventListener("click", (event) => {
        event.stopPropagation();
        closeFullscreen();
      });
    }
    if (els.fs) {
      els.fs.addEventListener("click", (event) => {
        if (event.target === els.fs) closeFullscreen();
      });
    }
    document.addEventListener("keydown", (event) => {
      if (!els.overlay || els.overlay.hidden) return;
      const typing = event.target && (event.target.closest && event.target.closest("input, textarea"));
      const fsOpenNow = els.fs && !els.fs.hidden;
      if (event.key === "Escape") {
        if (fsOpenNow) closeFullscreen();
        else closeViewer();
        return;
      }
      if (typing) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (fsOpenNow) setViewerIter(stepNeighbor(-1));
        else shiftViewer(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (fsOpenNow) setViewerIter(stepNeighbor(1));
        else shiftViewer(1);
      }
    });
    els.more.addEventListener("click", () => {
      state.shown += pageStep();
      scheduleRender();
    });
    els.retry.addEventListener("click", () => {
      const account = chain.getSnapshot().account;
      if (account) load(account);
    });
    els.reset.addEventListener("click", resetEdits);
    els.apply.addEventListener("click", () => { applyChanges(); });
    if (els.refDefault) {
      els.refDefault.addEventListener("input", () => {
        state.defaultRef = els.refDefault.value;
        const parsed = bulk.parseRefPercent(state.defaultRef);
        els.refDefault.classList.toggle("is-invalid", !!parsed.error);
        if (state.status && !state.busy) setStatus("");
        scheduleRender();
      });
    }
    if (els.refApply) els.refApply.addEventListener("click", () => { applyDefaultRef(); });
    window.addEventListener("resize", () => {
      if (!els.bar.hidden) syncBar(true);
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
        state.edits.clear();
        state.overlays.clear();
        dropBlobs();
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
