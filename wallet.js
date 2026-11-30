(() => {
  // My Pix: the connected wallet's Burnt Pix, with inline Hup prices.
  // Nothing here holds a key. Apply sends one Universal Profile batch,
  // or one transaction per step for a plain account, through the wallet.

  const bulk = window.RefinedPixBulk;
  const chain = window.RefinedPixChain;
  const PAGE = 24;
  const ITER_BATCH = 80;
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
  };

  const state = {
    account: null,
    items: [],
    byId: new Map(),
    edits: new Map(),
    overlays: new Map(),
    filter: "refined",
    shown: PAGE,
    reading: false,
    busy: false,
    status: "",
    statusError: false,
    statusHref: "",
    preview: false,
    defaultRef: "0",
  };

  let generation = 0;
  let imageGen = 0;
  let paintQueued = false;
  const blobs = [];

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
    return bulk.sortWalletPix(bulk.filterWalletPix(state.items, state.filter));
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
    if (state.filter === "listed") return "No listed pix in this wallet.";
    if (state.filter === "unlisted") return "No unlisted pix in this wallet.";
    if (state.filter === "all") return "No Burnt Pix in this wallet.";
    return "No refined pix in this wallet.";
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
    const src = mediaSrc(item) || item.chainSrc || "";
    const img = card.querySelector("img");
    const thumb = card.querySelector(".thumb");
    if (img && src) {
      if (img.getAttribute("src") !== src) img.src = src;
      img.hidden = false;
      img.alt = "";
      thumb.classList.remove("empty");
    }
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
    const waiting = state.reading && !slice.length;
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
    fillImages(slice, ++imageGen);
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

  async function fillImages(slice, gen) {
    const need = [];
    for (const item of slice) {
      const preview = mediaSrc(item);
      if (preview) {
        item.chainSrc = item.chainSrc || "";
        const card = [...els.grid.querySelectorAll(".pix-card")].find((node) => node.dataset.id === item.tokenId);
        if (card) paintCard(card, item);
        continue;
      }
      if (!item.chainSrc && item.fractal) need.push(item);
    }
    for (let i = 0; i < need.length; i += 4) {
      if (gen !== imageGen) return;
      let map;
      try {
        map = await chain.readImages(need.slice(i, i + 4).map((item) => item.fractal));
      } catch {
        continue;
      }
      if (gen !== imageGen) return;
      for (const item of need.slice(i, i + 4)) {
        const svg = map.get(item.fractal);
        const src = chainImageUrl(svg);
        if (!src) continue;
        item.chainSrc = src;
        const card = [...els.grid.querySelectorAll(".pix-card")].find((node) => node.dataset.id === item.tokenId);
        if (card) paintCard(card, item);
      }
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

  async function loadMedia(gen) {
    try {
      const res = await fetch(`${MEDIA}blocks.json`);
      if (!res.ok) return;
      const blocks = await res.json();
      const indexes = await Promise.all((blocks || []).map(async (block) => {
        try {
          const path = block.path || `blocks/${block.id}/index.json`;
          const reply = await fetch(MEDIA + path);
          if (!reply.ok) return null;
          return reply.json();
        } catch {
          return null;
        }
      }));
      if (gen !== generation) return;
      for (const index of indexes) {
        if (!index || !Array.isArray(index.items)) continue;
        for (const row of index.items) {
          if (!row || !row.tokenId) continue;
          const item = state.byId.get(keyOf(row.tokenId));
          if (!item) continue;
          item.seed = row.seed;
          item.images = row.images || null;
          item.blockId = index.id || "";
        }
      }
      if (gen === generation) scheduleRender();
    } catch {
      // On-chain image() still paints pieces that are not in the archive.
    }
  }

  async function loadIterations(items, gen) {
    const ids = items.map((item) => item.tokenId);
    const chunks = [];
    for (let i = 0; i < ids.length; i += ITER_BATCH) chunks.push(ids.slice(i, i + ITER_BATCH));
    let cursor = 0;
    let done = 0;
    state.reading = true;
    if (els.note) {
      els.note.hidden = false;
      els.note.textContent = `Reading refinements · 0 / ${en.format(ids.length)}`;
    }
    async function worker() {
      while (cursor < chunks.length) {
        const index = cursor++;
        const chunk = chunks[index];
        let map = new Map();
        try { map = await chain.checkIterations(chunk); } catch { map = new Map(); }
        if (gen !== generation) return;
        for (const item of items) {
          if (item.fractal && map.has(item.fractal)) item.liveIters = map.get(item.fractal);
        }
        done += chunk.length;
        if (els.note) els.note.textContent = `Reading refinements · ${en.format(Math.min(done, ids.length))} / ${en.format(ids.length)}`;
        scheduleRender();
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, () => worker()));
    if (gen !== generation) return;
    state.reading = false;
    if (els.note) {
      els.note.hidden = true;
      els.note.textContent = "";
    }
    scheduleRender();
  }

  async function load(account) {
    const gen = ++generation;
    imageGen += 1;
    dropBlobs();
    state.preview = false;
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
    renderSummary();
    if (state.items.length) {
      loadIterations(state.items, gen);
    } else {
      state.reading = false;
      if (els.note) {
        els.note.hidden = true;
        els.note.textContent = "";
      }
    }
    scheduleRender();
    loadMedia(gen);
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
    const samples = [
      { n: 1, iters: 7000000, price: "75", id: 11, color: "#B3A07A", bps: 500 },
      { n: 2, iters: 4000000, price: "75", id: 12, color: "#6B5A7A", bps: 300, edit: "90" },
      { n: 3, iters: 4000000, price: "40", id: 13, color: "#8d7aa0", bps: 300, ref: "5" },
      { n: 4, iters: 2000000, price: "", id: 14, color: "#4A6678", edit: "50", ref: "3" },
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

  function boot() {
    if (!bulk || !chain) {
      els.note.hidden = false;
      els.note.textContent = "This page could not load.";
      return;
    }
    els.filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button || state.busy) return;
      state.filter = button.dataset.filter;
      state.shown = PAGE;
      for (const node of els.filters.querySelectorAll("[data-filter]")) {
        node.classList.toggle("on", node === button);
      }
      scheduleRender();
    });
    els.more.addEventListener("click", () => {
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
