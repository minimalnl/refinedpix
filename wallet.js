(() => {
  // My Pix: the connected wallet's Burnt Pix, with inline Hup prices.
  // Nothing here holds a key. Apply sends one Universal Profile batch,
  // or one transaction per step for a plain account, through the wallet.

  const bulk = window.RefinedPixBulk;
  const chain = window.RefinedPixChain;
  const PAGE = 120;
  const IMAGE_BATCH = 4;
  const ITER_BATCH = 8;
  const CLASSIFY_BATCH = 24;
  const VIEW_KEY = "refinedpix.pix.view";
  const SORT_KEY = "refinedpix.pix.sort";
  const VIEWS = new Set(["all", "refined", "untouched"]);
  const SORTS = new Set(["refined", "num-asc", "num-desc", "gas", "coverage", "tier"]);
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
    numMin: document.getElementById("pix-min"),
    numMax: document.getElementById("pix-max"),
  };

  const state = {
    account: null,
    items: [],
    byId: new Map(),
    edits: new Map(),
    overlays: new Map(),
    filter: "refined",
    sort: "refined",
    numMin: null,
    numMax: null,
    shown: PAGE,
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
  let moreObserver = null;
  let moreArmed = true;
  let imagePump = false;
  let iterPump = false;
  let classifyRunning = false;
  let classifyToken = 0;
  const imageQueue = [];
  const iterQueue = [];
  const blobs = [];

  function stored(key) {
    try { return localStorage.getItem(key) || ""; } catch { return ""; }
  }

  function store(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  function readBound(input) {
    if (!input) return null;
    const text = String(input.value || "").trim();
    const bad = text !== "" && !/^\d+$/.test(text);
    input.classList.toggle("is-invalid", bad);
    if (!text || bad) return null;
    try { return BigInt(text); } catch { return null; }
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
    if (item.seed != null && item.seed !== "") return String(item.seed);
    return bulk.shortAddress(item.fractal || item.tokenId);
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

  function mediaSrc(item) {
    if (!item.images || !item.blockId) return "";
    for (const name of bulk.previewKeysFor(item.liveIters)) {
      const rel = safeRel(item.images[name]);
      if (rel) return `${MEDIA}blocks/${item.blockId}/${rel}`;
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

  function visibleItems() {
    const filtered = bulk.filterWalletPix(state.items, state.filter).filter((item) => {
      return bulk.numberInRange(item, state.numMin, state.numMax);
    });
    return bulk.sortWalletPix(filtered, state.sort);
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
      if (moreObserver) moreObserver.disconnect();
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
    if (state.numMin != null || state.numMax != null) return "No pix in this number range.";
    if (state.filter === "untouched") return "No untouched pix in this wallet.";
    if (state.filter === "all") return "No Burnt Pix in this wallet.";
    return "No refined pix in this wallet.";
  }

  function stillClassifying() {
    if (state.filter === "all") return false;
    return state.items.some((item) => {
      return !item.iterFailed && item.liveIters == null && bulk.refinementOf(item).kind === "unknown";
    });
  }

  function badge(iters) {
    const tier = bulk.refinedTier(iters);
    if (!tier) return null;
    const el = document.createElement("span");
    el.className = `refined refined-${tier.toLowerCase()}`;
    el.title = `${en.format(iters)} iterations on-chain`;
    const swatch = document.createElement("i");
    swatch.className = "refined-swatch";
    swatch.setAttribute("aria-hidden", "true");
    el.append(swatch, document.createTextNode(tier));
    return el;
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
    if (id) id.textContent = labelFor(item);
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
    const art = document.createElement("a");
    art.className = "pix-art";
    art.href = `https://universaleverything.io/asset/${chain.BURNT_PIX}/tokenId/${item.tokenId}`;
    art.target = "_blank";
    art.rel = "noopener";
    art.setAttribute("aria-label", `Open ${labelFor(item)} on Universal Everything`);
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

    const id = document.createElement("div");
    id.className = "pix-id";
    id.textContent = labelFor(item);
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
    const active = document.activeElement;
    const focusId = active && active.dataset ? active.dataset.token || "" : "";
    const focusField = active && active.dataset && active.dataset.field ? active.dataset.field : "";
    const caret = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const filtered = visibleItems();
    const slice = filtered.slice(0, state.shown);
    const frag = document.createDocumentFragment();
    for (const item of slice) frag.append(cardElement(item));
    els.grid.replaceChildren(frag);
    const waiting = (state.reading || stillClassifying()) && !slice.length;
    els.empty.hidden = slice.length > 0 || waiting;
    els.empty.textContent = emptyCopy();
    const left = filtered.length - slice.length;
    els.more.hidden = left <= 0;
    if (left > 0) els.more.textContent = `Load more (${en.format(left)} left)`;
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
    watchMore();
    ensureClassified();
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
    iterQueue.length = 0;
    classifyToken += 1;
  }

  function inView(el) {
    const rect = el.getBoundingClientRect();
    const height = window.innerHeight || 800;
    return rect.bottom > -240 && rect.top < height + 720;
  }

  function consider(item) {
    if (!item) return;
    if (mediaSrc(item) || item.chainSrc) {
      const card = cardOf(item);
      if (card) paintCard(card, item);
    } else if (state.archiveSettled && !item.imageQueued && !item.imageFailed && item.fractal) {
      item.imageQueued = true;
      imageQueue.push(item);
    }
    if (item.liveIters == null && !item.iterQueued && !item.iterFailed && item.fractal) {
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
      const needsIter = item.liveIters == null && !item.iterFailed;
      if (needsImage || needsIter) cardObserver.observe(card);
      if (inView(card)) primed.push(item);
    }
    if (primed.length) enqueueVisible(primed);
  }

  function watchMore() {
    if (moreObserver) moreObserver.disconnect();
    if (!els.more || els.more.hidden) return;
    moreObserver = new IntersectionObserver((entries) => {
      const hit = entries.some((entry) => entry.isIntersecting);
      if (!hit) {
        moreArmed = true;
        return;
      }
      if (!moreArmed || state.busy) return;
      moreArmed = false;
      state.shown += PAGE;
      scheduleRender();
    }, { root: null, rootMargin: "700px 0px", threshold: 0 });
    moreObserver.observe(els.more);
  }

  function applyLiveIters(item, value) {
    const before = bulk.refinementOf(item);
    if (value != null) item.liveIters = value;
    else item.iterFailed = true;
    item.iterQueued = false;
    const card = cardOf(item);
    if (card) paintCard(card, item);
    const after = bulk.refinementOf(item);
    const rankChanged = bulk.refinedTier(before.iterations) !== bulk.refinedTier(after.iterations);
    return before.kind !== after.kind || rankChanged;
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
          if (!item || item.liveIters != null) {
            if (item) item.iterQueued = false;
            continue;
          }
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
        let resort = false;
        for (const item of batch) {
          const value = map && map.has && map.has(item.fractal) ? map.get(item.fractal) : null;
          if (applyLiveIters(item, value)) resort = true;
        }
        if (resort) scheduleRender();
      }
    } finally {
      iterPump = false;
      if (iterQueue.length && gen === generation) pumpIters();
    }
  }

  function nextUnknown(limit) {
    const out = [];
    for (const item of state.items) {
      if (out.length >= limit) break;
      if (item.iterFailed || item.iterQueued || item.liveIters != null) continue;
      if (bulk.refinementOf(item).kind !== "unknown") continue;
      out.push(item);
    }
    return out;
  }

  function classifyNote(pending) {
    if (!els.note || state.preview) return;
    if (state.filter === "all" || !pending) {
      if (els.note.textContent.startsWith("Reading refinements")) {
        els.note.hidden = true;
        els.note.textContent = "";
      }
      return;
    }
    const done = Math.max(0, state.items.length - pending);
    els.note.hidden = false;
    els.note.textContent = `Reading refinements · ${en.format(done)} / ${en.format(state.items.length)}`;
  }

  async function ensureClassified() {
    if (classifyRunning || state.filter === "all" || state.preview) return;
    classifyRunning = true;
    const token = ++classifyToken;
    const gen = generation;
    const mode = state.filter;
    try {
      while (token === classifyToken && gen === generation && state.filter === mode) {
        const matched = bulk.filterWalletPix(state.items, mode).filter((item) => {
          return bulk.numberInRange(item, state.numMin, state.numMax);
        }).length;
        const pending = nextUnknown(state.items.length).length;
        if (matched >= state.shown + PAGE || !pending) break;
        const batch = nextUnknown(CLASSIFY_BATCH);
        if (!batch.length) break;
        classifyNote(pending);
        for (const item of batch) item.iterQueued = true;
        let map = new Map();
        try {
          map = await chain.checkIterations(batch.map((item) => item.tokenId));
        } catch {
          map = new Map();
        }
        if (token !== classifyToken || gen !== generation) return;
        for (const item of batch) {
          if (map.has(item.fractal)) item.liveIters = map.get(item.fractal);
          else item.iterFailed = true;
          item.iterQueued = false;
        }
        scheduleRender();
      }
    } finally {
      const mine = token === classifyToken && gen === generation;
      classifyRunning = false;
      if (mine) classifyNote(nextUnknown(state.items.length).length);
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

  function applyStat(item, row, withIters, overwrite) {
    if (!row) return;
    const fill = (empty) => overwrite || empty;
    if (fill(item.gasPerIter == null) && row.gasPerIter != null && row.gasPerIter !== "") item.gasPerIter = row.gasPerIter;
    if (fill(item.coverage == null) && row.coverage != null && row.coverage !== "") item.coverage = row.coverage;
    if (fill(!item.tier) && row.tier) item.tier = String(row.tier);
    if (fill(!item.fullAt) && row.fullAt) item.fullAt = String(row.fullAt);
    if (withIters && item.currentIterations == null && row.currentIterations != null && row.currentIterations !== "") {
      item.currentIterations = row.currentIterations;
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
      for (const index of eersteIndexes) {
        if (!index || !Array.isArray(index.items)) continue;
        for (const row of index.items) {
          if (!row || row.seed == null || row.seed === "") continue;
          const seed = String(row.seed);
          const prev = bySeed.get(seed) || {};
          bySeed.set(seed, {
            gasPerIter: prev.gasPerIter != null ? prev.gasPerIter : row.gasPerIter,
            coverage: prev.coverage != null ? prev.coverage : row.coverage,
            tier: prev.tier || row.tier,
            fullAt: prev.fullAt || row.fullAt,
          });
        }
      }
      const byToken = new Map();
      for (const index of blokIndexes) {
        if (!index || !Array.isArray(index.items)) continue;
        const blockId = safeBlockId(index.id);
        for (const row of index.items) {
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
      for (const item of state.items) {
        const hit = byToken.get(keyOf(item.tokenId));
        if (hit) {
          if (hit.seed) item.seed = hit.seed;
          if (hit.images) {
            item.images = hit.images;
            item.blockId = hit.blockId || "";
          }
          applyStat(item, hit, true, false);
        }
        if (item.seed) applyStat(item, bySeed.get(String(item.seed)), false, true);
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
    state.shown = PAGE;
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
    if (els.note && els.note.textContent === "Reading the wallet…") {
      els.note.hidden = true;
      els.note.textContent = "";
    }
    renderSummary();
    scheduleRender();
    loadArchive(gen);
    hydrateReferrals(gen);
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
      { n: 1, iters: 7000000, price: "75", id: 11, color: "#B3A07A", bps: 200, gas: 2795, cov: 100, tier: "Legendary", fullAt: "<= 4M" },
      { n: 2, iters: 4000000, price: "75", id: 12, color: "#6B5A7A", bps: 300, edit: "90", gas: 3100, cov: 99.5, tier: "Exotic", fullAt: "niet binnen 10M" },
      { n: 3, iters: 4000000, price: "40", id: 13, color: "#8d7aa0", bps: 300, ref: "5", gas: 4500, cov: 100, tier: "Epic", fullAt: "<= 9M" },
      { n: 4, iters: 2000000, price: "", id: 14, color: "#4A6678", edit: "50", ref: "3", gas: 2800, cov: 100, tier: "Legendary", fullAt: "<= 2M" },
      { n: 5, iters: 1000000, price: "30", id: 15, color: "#5F7556", bps: 0 },
      { n: 6, iters: 0, price: "", id: 16, color: "#696F6A" },
    ];
    for (const sample of samples) {
      const tokenId = "0x" + sample.n.toString(16).padStart(64, "0");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#202020"/><rect x="6" y="6" width="52" height="52" fill="${sample.color}"/></svg>`;
      const item = {
        tokenId,
        fractal: chain.fractalAddress(tokenId),
        seed: String(200000000 + sample.n),
        blockId: "",
        images: null,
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
    renderSummary();
    renderGrid();
    renderBar();
  }

  function syncControls() {
    for (const node of els.filters.querySelectorAll("[data-filter]")) {
      node.classList.toggle("on", node.dataset.filter === state.filter);
    }
    if (els.sort) els.sort.value = SORTS.has(state.sort) ? state.sort : "refined";
  }

  function restorePrefs() {
    const view = stored(VIEW_KEY);
    const sort = stored(SORT_KEY);
    if (VIEWS.has(view)) state.filter = view;
    if (SORTS.has(sort)) state.sort = sort;
    syncControls();
  }

  function boot() {
    if (!bulk || !chain) {
      els.note.hidden = false;
      els.note.textContent = "This page could not load.";
      return;
    }
    restorePrefs();
    els.filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button || state.busy) return;
      const next = button.dataset.filter;
      state.filter = VIEWS.has(next) ? next : "refined";
      store(VIEW_KEY, state.filter);
      state.shown = PAGE;
      moreArmed = true;
      syncControls();
      scheduleRender();
    });
    if (els.sort) {
      els.sort.addEventListener("change", () => {
        const next = els.sort.value;
        state.sort = SORTS.has(next) ? next : "refined";
        store(SORT_KEY, state.sort);
        state.shown = PAGE;
        moreArmed = true;
        scheduleRender();
      });
    }
    const onRange = () => {
      state.numMin = readBound(els.numMin);
      state.numMax = readBound(els.numMax);
      state.shown = PAGE;
      moreArmed = true;
      scheduleRender();
    };
    if (els.numMin) els.numMin.addEventListener("input", onRange);
    if (els.numMax) els.numMax.addEventListener("input", onRange);
    els.more.addEventListener("click", () => {
      moreArmed = false;
      state.shown += PAGE;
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
