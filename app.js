(() => {
  const COLLECTION = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  // Universal Page (universal.page) has shut down: the domain is a Namecheap
  // expiry page and collection/token URLs return nginx 404. The working
  // token page is Universal Everything, same format as stille-feed.
  const UE_ASSET = `https://universaleverything.io/asset/${COLLECTION}/tokenId/`;
  const HUP_PROFILE = "https://hup.social/@minimalnl";
  // Official mint site, listed in the LUKSO ecosystem directory.
  // No /mint path (404) and the JS has no seed query-param handling.
  const BURNTPIX_MINT = "https://burntpix.app/";
  const chain = window.RefinedPixChain;
  const IS_LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const MEDIA_BASE = IS_LOCAL ? "" : "https://media.refinedpix.com/";
  const PAGE_SIZE = 24;
  // Parts 1..EERSTE_1M_VISIBLE are their own tabs. Later parts stay behind "+".
  // Each week, add the new part to eerste_1m.json and raise this number by one.
  const EERSTE_1M_VISIBLE = 5;
  const STEPS = [
    { key: "1m", label: "1M" },
    { key: "2m", label: "2M" },
    { key: "5m", label: "5M" },
    { key: "10m", label: "10M" },
  ];

  const els = {
    summary: document.getElementById("summary"),
    blocks: document.getElementById("blocks"),
    filters: document.getElementById("filters"),
    iters: document.getElementById("iters"),
    sort: document.getElementById("sort"),
    note: document.getElementById("note"),
    grid: document.getElementById("grid"),
    empty: document.getElementById("empty"),
    more: document.getElementById("more"),
    overlay: document.getElementById("overlay"),
    sheet: document.querySelector(".sheet"),
    close: document.getElementById("dlg-close"),
    hero: document.getElementById("dlg-hero"),
    heroImg: document.getElementById("dlg-hero-img"),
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
    gate: document.getElementById("gate"),
    selectTools: document.getElementById("select-tools"),
    selectToggle: document.getElementById("select-toggle"),
    selectUnlisted: document.getElementById("select-unlisted"),
    selectUnrefined: document.getElementById("select-unrefined"),
    selectClear: document.getElementById("select-clear"),
    selectNote: document.getElementById("select-note"),
    bulkBar: document.getElementById("bulk-bar"),
    bulkCount: document.getElementById("bulk-count"),
    bulkList: document.getElementById("bulk-list"),
    bulkSend: document.getElementById("bulk-send"),
    bulkStatus: document.getElementById("bulk-status"),
    bulkListPanel: document.getElementById("bulk-list-panel"),
    bulkSendPanel: document.getElementById("bulk-send-panel"),
    bulkPrice: document.getElementById("bulk-price"),
    bulkBps: document.getElementById("bulk-bps"),
    bulkTo: document.getElementById("bulk-to"),
    bulkListSummary: document.getElementById("bulk-list-summary"),
    bulkSendSummary: document.getElementById("bulk-send-summary"),
    bulkListConfirm: document.getElementById("bulk-list-confirm"),
    bulkSendConfirm: document.getElementById("bulk-send-confirm"),
  };

  const HUP_LISTINGS = "https://hup.refinedpix.com/";
  const MARK_WALLET = "0x7070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd";

  const state = {
    blocks: [],
    blockId: null,
    index: null,
    filter: "all",
    iter: "10m",
    sort: "gas",
    shown: PAGE_SIZE,
    filtered: [],
    lastFocus: null,
    detailIndex: -1,
    detailIter: "10m",
    listings: new Map(),
    selecting: false,
    selected: new Set(),
    canSelect: false,
    bulkMode: null,
    bulkStatus: "",
    bulkError: false,
    bulkHref: "",
    bulkBusy: false,
    checkingIters: false,
    pinnedListings: new Map(),
    eersteParts: [],
    eersteKey: null,
  };

  const en = new Intl.NumberFormat("en-US");

  function formatCount(n) {
    return en.format(n ?? 0);
  }

  function formatIters(n) {
    if (n == null || n === 0) return "0";
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
    return en.format(n);
  }

  function formatGas(n) {
    return n == null ? "—" : en.format(n);
  }

  function formatCoverage(n) {
    if (n == null) return "—";
    return Number.isInteger(n) ? `${n}%` : `${n}%`;
  }

  function formatFullAt(s) {
    if (!s) return "—";
    return String(s).replace(/^niet binnen\s+/i, "not within ").replace("<=", "≤");
  }

  function refinedTier(n) {
    const shared = window.RefinedPixBulk && window.RefinedPixBulk.refinedTier;
    if (typeof shared === "function") return shared(n);
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    if (v >= 10_000_000) return "10M";
    if (v >= 7_000_000) return "7M";
    if (v >= 4_000_000) return "4M";
    if (v >= 3_000_000) return "3M";
    if (v >= 2_000_000) return "2M";
    if (v >= 1_000_000) return "1M";
    return null;
  }

  function refinedBadge(iters) {
    const shared = window.RefinedPixBulk && window.RefinedPixBulk.refinedBadge;
    if (typeof shared === "function") return shared(iters);
    const tier = refinedTier(iters);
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

  function fillRefinedSlot(slot, iters) {
    if (!slot) return;
    slot.innerHTML = "";
    const badge = refinedBadge(iters);
    if (badge) slot.appendChild(badge);
  }


  function applyMintStatus(btn, status, extra) {
    extra = extra || {};
    btn.disabled = status === "connect" || status === "confirm" || status === "pending";
    btn.classList.remove("is-ok", "is-err", "is-wait");
    const label = btn.querySelector(".mint-label") || btn;
    if (status === "connect") {
      btn.classList.add("is-wait");
      label.textContent = "Connecting…";
    } else if (status === "confirm") {
      btn.classList.add("is-wait");
      label.textContent = "Confirm in wallet…";
    } else if (status === "pending") {
      btn.classList.add("is-wait");
      label.textContent = "Pending…";
    } else if (status === "minted") {
      btn.classList.add("is-ok");
      btn.disabled = true;
      if (extra.href) {
        btn.hidden = true;
        let link = btn.parentElement.querySelector(".mint-ok");
        if (!link) {
          link = document.createElement("a");
          link.className = "mint-ok";
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          btn.after(link);
        }
        link.href = extra.href;
        link.textContent = "Minted ↗";
        link.hidden = false;
        if (extra.ue) {
          let ue = btn.parentElement.querySelector(".mint-ue");
          if (!ue) {
            ue = document.createElement("a");
            ue.className = "mint-ue";
            ue.target = "_blank";
            ue.rel = "noopener noreferrer";
            ue.textContent = "Universal Everything ↗";
            link.after(ue);
          }
          ue.href = extra.ue;
        }
      } else {
        label.textContent = "Minted";
      }
    } else if (status === "cancel") {
      label.textContent = extra.message || "Cancelled";
      const reset = () => { label.textContent = "Mint"; btn.disabled = false; };
      clearTimeout(btn._mintTimer);
      btn._mintTimer = setTimeout(reset, 2200);
    } else if (status === "error") {
      btn.classList.add("is-err");
      label.textContent = extra.message || "Mint failed";
      const reset = () => {
        btn.classList.remove("is-err");
        label.textContent = "Mint";
        btn.disabled = false;
      };
      clearTimeout(btn._mintTimer);
      btn._mintTimer = setTimeout(reset, 3200);
    } else {
      label.textContent = "Mint";
      btn.disabled = false;
    }
  }

  function mintButton(item) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mint-btn";
    btn.innerHTML = '<span class="mint-label">Mint</span>';
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!chain) return;
      if (btn.disabled) return;
      await chain.mintBurntPix(item.seed, {
        onStatus: async (status, extra) => {
          extra = extra || {};
          if (status === "minted") {
            try {
              const addr = await chain.mintedAddress(item.seed);
              if (addr) {
                const tokenId = chain.tokenIdFromFractal(addr);
                extra.tokenId = tokenId;
                extra.ue = tokenHref(tokenId);
                markItemMinted(item, { address: addr, tokenId });
              }
            } catch {}
          }
          applyMintStatus(btn, status, extra);
          if (status === "minted") refreshVisible();
        },
      });
    });
    return btn;
  }

  function tokenHref(tokenId) {
    return `${UE_ASSET}${tokenId}`;
  }

  async function copyText(text) {
    const value = String(text);
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {}
    }
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, value.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok;
  }

  function flashCopied(btn, ms = 1500) {
    clearTimeout(btn._copyTimer);
    btn.classList.add("done");
    btn._copyTimer = setTimeout(() => btn.classList.remove("done"), ms);
  }

  function statusLabel(status) {
    if (status === "mark") return "for sale by Mark";
    if (status === "minted") return "minted";
    if (status === "other") return "other";
    return "free";
  }

  function blockNumber(id) {
    const m = String(id || state.blockId || "").match(/(\d+)/);
    return m ? m[1].padStart(2, "0") : "";
  }

  function blockLabel(id) {
    const num = blockNumber(id);
    return num ? `Blok ${num}` : "Blok";
  }

  const MAIL_TO = "mark.minimalnl@gmail.com";

  function mailParts(item) {
    const num = blockNumber(state.blockId);
    const label = blockLabel(state.blockId);
    const subject = `Burnt Pix #${item.seed} (Blok ${num})`;
    let body = `Hi Mark,\n\nI would like to buy Burnt Pix seed ${item.seed} (${label}).\n\n`;
    if (item.tokenId) {
      body += `Token ID: ${item.tokenId}\n`;
      body += `Universal Everything: ${tokenHref(item.tokenId)}\n`;
    }
    body += "My offer (LYX): ";
    const su = encodeURIComponent(subject);
    const bd = encodeURIComponent(body);
    return {
      subject,
      body,
      mailto: `mailto:${MAIL_TO}?subject=${su}&body=${bd}`,
      gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(MAIL_TO)}&su=${su}&body=${bd}`,
      copyText: `${MAIL_TO}\n\nSubject: ${subject}\n\n${body}`,
    };
  }

  function closeMailPop() {
    const pop = document.getElementById("mail-pop");
    if (pop) pop.remove();
    document.querySelectorAll(".sale-btn[aria-expanded='true']").forEach((b) => {
      b.setAttribute("aria-expanded", "false");
    });
  }

  function placeMailPop(pop, anchor) {
    const r = anchor.getBoundingClientRect();
    const pad = 8;
    pop.style.position = "fixed";
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let top = r.bottom + pad;
    let left = r.left;
    if (top + h > window.innerHeight - pad) top = r.top - pad - h;
    if (left + w > window.innerWidth - pad) left = Math.max(pad, r.right - w);
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  }

  function openMailPop(anchor, item, e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const already = anchor.getAttribute("aria-expanded") === "true";
    closeMailPop();
    if (already) return;
    const parts = mailParts(item);
    const pop = document.createElement("div");
    pop.id = "mail-pop";
    pop.className = "mail-pop";
    pop.setAttribute("role", "menu");

    const gmail = document.createElement("a");
    gmail.href = parts.gmail;
    gmail.target = "_blank";
    gmail.rel = "noopener noreferrer";
    gmail.textContent = "Gmail ↗";
    gmail.setAttribute("role", "menuitem");
    gmail.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeMailPop();
    });

    const app = document.createElement("a");
    app.href = parts.mailto;
    app.textContent = "Mail app ↗";
    app.setAttribute("role", "menuitem");
    app.addEventListener("click", (ev) => ev.stopPropagation());
    app.addEventListener("click", () => closeMailPop());

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Copy message";
    copyBtn.setAttribute("role", "menuitem");
    copyBtn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const ok = await copyText(parts.copyText);
      if (ok) {
        copyBtn.textContent = "Copied";
        copyBtn.classList.add("done");
        setTimeout(() => closeMailPop(), 1500);
      }
    });

    pop.append(gmail, app, copyBtn);
    document.body.appendChild(pop);
    anchor.setAttribute("aria-expanded", "true");
    placeMailPop(pop, anchor);
  }

  function saleButton(item, variant) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = variant === "meta" ? "sale-btn sale-btn-meta" : "badge mark sale-btn";
    btn.textContent = "For sale by Mark ↗";
    btn.title = "Email Mark about this pix";
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", (e) => openMailPop(btn, item, e));
    return btn;
  }

  function formatLyx(price, decimals = 18, symbol = "LYX") {
    let raw;
    try {
      raw = BigInt(typeof price === "bigint" ? price : String(price));
    } catch {
      return "";
    }
    const places = 4;
    const dec = Number.isFinite(Number(decimals)) && Number(decimals) >= 0 ? Math.floor(Number(decimals)) : 18;
    const scale = 10n ** BigInt(dec);
    const neg = raw < 0n;
    if (neg) raw = -raw;
    let whole = raw / scale;
    const frac = raw % scale;
    let fracStr = "";
    if (frac !== 0n) {
      let digits = frac.toString().padStart(dec, "0");
      if (digits.length > places) {
        let rounded = BigInt(digits.slice(0, places));
        if ((digits[places] || "0") >= "5") rounded += 1n;
        const limit = 10n ** BigInt(places);
        if (rounded >= limit) {
          whole += 1n;
          digits = "";
        } else {
          digits = rounded.toString().padStart(places, "0");
        }
      }
      fracStr = digits.replace(/0+$/, "");
    }
    const body = fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
    return `${neg ? "-" : ""}${body} ${symbol || "LYX"}`;
  }

  function listingFor(item) {
    if (!item || !item.tokenId) return null;
    return state.listings.get(String(item.tokenId).toLowerCase()) || null;
  }

  function isMarkWallet() {
    const account = chain && chain.getSnapshot && chain.getSnapshot().account;
    return typeof account === "string" && account.toLowerCase() === MARK_WALLET;
  }

  function canQuickList(item) {
    return !!(isMarkWallet() && item && item.status === "mark" && item.tokenId && !listingFor(item));
  }

  function hupListHref(item) {
    return `https://hup.social/nfts/42/collection/${COLLECTION}/${String(item.tokenId).toLowerCase()}`;
  }

  function stopCardClick(el) {
    el.addEventListener("click", (e) => e.stopPropagation());
    return el;
  }

  function hupBuyLink(listing, variant) {
    const price = formatLyx(listing.price, listing.decimals, listing.symbol || "LYX");
    const a = document.createElement("a");
    a.href = listing.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.className = variant === "meta" ? "hup-buy hup-buy-meta" : "hup-buy";
    a.textContent = variant === "meta" ? "Buy on Hup ↗" : `${price} · Hup ↗`;
    if (price) a.title = price;
    return stopCardClick(a);
  }

  function hupListLink(item) {
    const a = document.createElement("a");
    a.href = hupListHref(item);
    a.target = "_blank";
    a.rel = "noopener";
    a.className = "hup-list";
    a.textContent = "List on Hup ↗";
    return stopCardClick(a);
  }

  function quietMailLink(item) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hup-mail";
    btn.textContent = "Email Mark";
    btn.addEventListener("click", (e) => openMailPop(btn, item, e));
    return btn;
  }

  function refreshMarketView() {
    if (document.body.classList.contains("gated") || !state.index) return;
    renderGrid();
    if (els.overlay && !els.overlay.hidden) renderDetail();
  }

  async function loadListings() {
    try {
      const res = await fetch(HUP_LISTINGS);
      if (!res.ok) return;
      const data = await res.json();
      const next = new Map();
      const listings = data && data.listings;
      if (listings && typeof listings === "object") {
        for (const [key, value] of Object.entries(listings)) {
          if (!key || !value || !value.url) continue;
          next.set(String(key).toLowerCase(), value);
        }
      }
      for (const [key, value] of state.pinnedListings) {
        if (next.has(key)) state.pinnedListings.delete(key);
        else next.set(key, value);
      }
      state.listings = next;
      refreshMarketView();
    } catch {
      // The gallery stands on its own if the listings feed is unreachable.
    }
  }

  function imgSrc(blockId, item, iter) {
    const rel = item && item.images && item.images[iter];
    if (!rel || String(rel).includes("..") || String(rel).startsWith("/")) return "";
    const id = (item && item.blockId) || blockId;
    if (!id || String(id).includes("..") || String(id).includes("/")) return "";
    return `${MEDIA_BASE}blocks/${id}/${rel}`;
  }

  function hasPreviews(block, index) {
    if (index && Array.isArray(index.items)) {
      return index.items.some((item) => item.images && item.images["10m"]);
    }
    return block && block.id === "blok01";
  }

  function fullAtRank(s) {
    if (!s) return 80;
    if (s.includes("niet")) return 90;
    const m = String(s).match(/([\d.]+)\s*M/i);
    return m ? parseFloat(m[1]) : 80;
  }

  function sortItems(items, mode) {
    const copy = items.slice();
    if (mode === "coverage") {
      copy.sort((a, b) => {
        const cov = (b.coverage ?? 0) - (a.coverage ?? 0);
        if (cov) return cov;
        const full = fullAtRank(a.fullAt) - fullAtRank(b.fullAt);
        if (full) return full;
        return (a.gasPerIter ?? 9e9) - (b.gasPerIter ?? 9e9);
      });
    } else if (mode === "iterations") {
      copy.sort((a, b) => {
        const it = (b.currentIterations ?? 0) - (a.currentIterations ?? 0);
        if (it) return it;
        return (a.gasPerIter ?? 9e9) - (b.gasPerIter ?? 9e9);
      });
    } else {
      copy.sort((a, b) => (a.gasPerIter ?? 9e9) - (b.gasPerIter ?? 9e9));
    }
    return copy;
  }

  function applyFilter() {
    const items = state.index?.items || [];
    const next = state.filter === "all"
      ? items
      : items.filter((item) => item.status === state.filter);
    state.filtered = sortItems(next, state.sort);
    state.shown = state.eersteKey === "+" ? (state.filtered.length || PAGE_SIZE) : PAGE_SIZE;
    pruneSelection();
    renderGrid();
  }

  function summaryText(block, index) {
    const counts = (index && index.counts) || (block && block.counts) || {};
    const total = (index && index.count) ?? (block && block.count) ?? 0;
    const parts = [`${formatCount(total)} seeds`, `${formatCount(counts.free || 0)} free`];
    parts.push(`${formatCount(counts.mark || 0)} for sale by Mark`);
    if (counts.other) parts.push(`${formatCount(counts.other)} other`);
    return parts.join("  ·  ");
  }

  function renderBlocks() {
    els.blocks.innerHTML = "";
    els.blocks.hidden = !state.blocks.length;
    for (const block of state.blocks) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.block = block.id;
      if (block.id === state.blockId) btn.classList.add("on");
      const label = document.createElement("span");
      label.textContent = blockLabel(block.id);
      btn.appendChild(label);
      const hint = document.createElement("span");
      hint.className = "hint";
      const req = requiredSquares(block.id);
      if (isSoon(block.id)) hint.textContent = "soon";
      else if (block.id === "blok01") hint.textContent = "wallet";
      else if (req === 1) hint.textContent = "1+ square";
      else if (req > 1) hint.textContent = `${req}+ squares`;
      else hint.textContent = "previews";
      btn.appendChild(hint);
      btn.addEventListener("click", () => selectBlock(block.id));
      els.blocks.appendChild(btn);
    }
    renderEerste();
  }

  function updateOtherFilter() {
    const otherBtn = els.filters.querySelector('[data-filter="other"]');
    const count = state.index?.counts?.other || 0;
    const hasOther = count > 0 || (state.index?.items || []).some((i) => i.status === "other");
    otherBtn.hidden = !hasOther;
    if (!hasOther && state.filter === "other") {
      state.filter = "all";
      setPressed(els.filters, "filter", "all");
    }
  }

  function setPressed(root, attr, value) {
    for (const btn of root.querySelectorAll(`[data-${attr}]`)) {
      btn.classList.toggle("on", btn.dataset[attr] === value);
    }
  }

  function renderSummary() {
    if (isEersteId(state.blockId)) {
      els.summary.textContent = summaryText(null, state.index);
      return;
    }
    const block = state.blocks.find((b) => b.id === state.blockId);
    if (block && isSoon(block.id) && isGated(block.id)) {
      els.summary.textContent = "Coming soon.";
      return;
    }
    let text = summaryText(block, state.index);
    if (block && requiredSquares(block.id) > 0 && !isGated(block.id)) {
      text += "  ·  access via Generative Square";
    }
    els.summary.textContent = text;
  }

  const SQUARE_REQ = { blok01: 0, blok02: 1, blok03: 2, blok04: 3, blok05: 4 };

  function requiredSquares(id) {
    return SQUARE_REQ[id || state.blockId] ?? 0;
  }

  function isReleased(id) {
    return Object.prototype.hasOwnProperty.call(SQUARE_REQ, id || state.blockId);
  }

  function isEersteId(id) {
    return String(id || "").startsWith("eerste_1m");
  }

  function isSoon(id) {
    const blockId = id || state.blockId;
    if (isEersteId(blockId)) return false;
    const block = state.blocks.find((b) => b.id === blockId);
    if (block && (block.soon === true || block.status === "soon")) return true;
    return !isReleased(blockId);
  }

  function requiresWallet(id) {
    return (id || state.blockId) === "blok01";
  }

  function walletConnected() {
    const snap = (chain && chain.getSnapshot && chain.getSnapshot()) || {};
    return !!snap.account;
  }

  function previewUnlocks(req) {
    if (chain && chain.isPreviewUnlocked && chain.isPreviewUnlocked()) return true;
    if (!IS_LOCAL) return null;
    const n = Number(new URLSearchParams(location.search).get("preview_squares"));
    return Number.isFinite(n) && n >= req;
  }

  function squareBalance() {
    return Number((chain && chain.getSnapshot && chain.getSnapshot().gsBalance) || 0);
  }

  function isUnlocked(id) {
    const blockId = id || state.blockId;
    if (isEersteId(blockId)) return walletConnected();
    if (isSoon(blockId)) {
      return !!(chain && chain.isPreviewUnlocked && chain.isPreviewUnlocked());
    }
    const req = requiredSquares(blockId);
    if (req > 0) {
      if (previewUnlocks(req)) return true;
      return squareBalance() >= req;
    }
    if (chain && chain.isPreviewUnlocked && chain.isPreviewUnlocked()) return true;
    if (requiresWallet(blockId)) return walletConnected();
    return true;
  }

  function isGated(id) {
    return !isUnlocked(id || state.blockId);
  }

  function gateHeading(req) {
    if (isSoon()) return "Coming soon.";
    if (requiresWallet() && req <= 0) return "Connect your wallet to enter the Schatkamer.";
    if (req <= 1) return "Get early access by holding a Generative Square.";
    return `Get early access by holding at least ${req} Generative Squares.`;
  }

  function updateGateCopy() {
    const req = requiredSquares();
    const soon = isSoon();
    const walletOnly = !soon && requiresWallet() && req <= 0;
    const h2 = els.gate && els.gate.querySelector(".gate-card > h2");
    if (h2) h2.textContent = gateHeading(req);
    const snap = (chain && chain.getSnapshot && chain.getSnapshot()) || {};
    const connectBtn = document.getElementById("gate-connect");
    const none = document.getElementById("gate-none");
    const hint = document.getElementById("ggHint");
    const drawer = document.getElementById("gg");
    if (connectBtn) connectBtn.hidden = soon || !!snap.account;
    if (hint) {
      if (soon || walletOnly) {
        if (drawer && !drawer.hidden && chain && typeof chain.closeGg === "function") chain.closeGg();
        hint.hidden = true;
      } else if (!drawer || drawer.hidden) {
        hint.hidden = false;
      }
    }
    if (!none) return;
    if (soon || walletOnly) {
      none.hidden = true;
      none.textContent = "";
      return;
    }
    const have = Number(snap.gsBalance || 0);
    if (snap.account && have < req) {
      const addr = chain && chain.short ? chain.short(snap.account) : snap.account;
      const label = blockLabel(state.blockId);
      if (have === 0) {
        none.textContent = `No Generative Square found on ${addr} — ${label} requires ${req}.`;
      } else if (have === 1) {
        none.textContent = `You hold 1 Generative Square on ${addr} — ${label} requires ${req}.`;
      } else {
        none.textContent = `You hold ${have} Generative Squares on ${addr} — ${label} requires ${req}.`;
      }
      none.hidden = false;
    } else {
      none.hidden = true;
      none.textContent = "";
    }
  }

  function setGated(on) {
    if (on) {
      if (chain && typeof chain.closeGg === "function") chain.closeGg();
      updateGateCopy();
    }
    document.body.classList.toggle("gated", !!on);
    if (els.gate) els.gate.hidden = !on;
  }

  function renderNote() {
    if (isGated()) {
      els.note.hidden = true;
      els.note.textContent = "";
      return;
    }
    const ready = (state.index?.items || []).some((item) => item.images && Object.keys(item.images).length);
    if (!ready) {
      els.note.hidden = false;
      els.note.textContent = "Previews for this blok will follow later. The list and filters already work.";
    } else {
      els.note.hidden = true;
      els.note.textContent = "";
    }
  }

  function fillImage(node, src, alt) {
    node.onerror = null;
    if (src) {
      node.removeAttribute("hidden");
      node.alt = alt || "";
      node.onerror = () => {
        node.onerror = null;
        node.removeAttribute("src");
        node.classList.add("ph");
      };
      node.src = src;
      node.classList.remove("ph");
    } else {
      node.removeAttribute("src");
      node.alt = "";
      node.classList.add("ph");
    }
  }

  function cardHtml(item) {
    const src = imgSrc(state.blockId, item, state.iter);
    const article = document.createElement("article");
    article.className = "card";
    article.tabIndex = 0;
    article.dataset.seed = item.seed;
    article.setAttribute("role", "button");
    const selectable = state.selecting && canBulkSelect(item);
    if (selectable) {
      article.classList.add("can-select");
      if (state.selected.has(String(item.seed))) article.classList.add("is-selected");
      article.setAttribute("aria-pressed", state.selected.has(String(item.seed)) ? "true" : "false");
    } else if (state.selecting) {
      article.title = "Only minted Burnt Pix can be selected";
    }
    const listing = listingFor(item);
    const listedPrice = listing ? formatLyx(listing.price, listing.decimals, listing.symbol || "LYX") : "";
    let aria = listedPrice ? `Seed ${item.seed}, ${listedPrice}` : `Seed ${item.seed}, ${statusLabel(item.status)}`;
    if (selectable && state.selected.has(String(item.seed))) aria += ", selected";
    article.setAttribute("aria-label", aria);

    const thumb = document.createElement("div");
    thumb.className = src ? "thumb" : "thumb empty";
    if (src) {
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.width = 256;
      img.height = 256;
      img.addEventListener("error", () => {
        img.remove();
        thumb.classList.add("empty");
      });
      img.src = src;
      thumb.appendChild(img);
    }
    if (selectable) {
      const pick = document.createElement("span");
      pick.className = "pick";
      pick.setAttribute("aria-hidden", "true");
      thumb.appendChild(pick);
    }
    article.appendChild(thumb);

    const cap = document.createElement("div");
    cap.className = "cap";

    const top = document.createElement("div");
    top.className = "cap-top";
    if (listing) {
      top.appendChild(hupBuyLink(listing, "card"));
    } else if (item.status === "mark") {
      top.appendChild(saleButton(item, "card"));
    } else {
      const badge = document.createElement("div");
      badge.className = `badge ${item.status || "free"}`;
      badge.textContent = statusLabel(item.status);
      top.appendChild(badge);
    }
    const slot = document.createElement("span");
    slot.className = "refined-slot";
    if (item.liveIters != null) fillRefinedSlot(slot, item.liveIters);
    top.appendChild(slot);
    cap.appendChild(top);

    const metrics = document.createElement("div");
    metrics.className = "metrics";
    const bits = [
      `${formatGas(item.gasPerIter)} gas/iter`,
      formatCoverage(item.coverage),
      formatFullAt(item.fullAt),
    ];
    if (item.tier) bits.push(item.tier);
    metrics.textContent = bits.join("  ·  ");
    cap.appendChild(metrics);

    if (item.status === "mark" && item.tokenId) {
      const links = document.createElement("div");
      links.className = "links";
      links.innerHTML = `
        <a href="${tokenHref(item.tokenId)}" target="_blank" rel="noopener">Universal Everything ↗</a>
        <a href="${HUP_PROFILE}" target="_blank" rel="noopener">Hup ↗</a>
      `;
      if (canQuickList(item) && !state.selecting) links.appendChild(hupListLink(item));
      links.addEventListener("click", (e) => e.stopPropagation());
      cap.appendChild(links);
    } else if (item.status === "minted" && item.tokenId) {
      const links = document.createElement("div");
      links.className = "links";
      const ue = document.createElement("a");
      ue.href = tokenHref(item.tokenId);
      ue.target = "_blank";
      ue.rel = "noopener";
      ue.textContent = "Universal Everything ↗";
      links.appendChild(ue);
      links.addEventListener("click", (e) => e.stopPropagation());
      cap.appendChild(links);
    } else if (item.status === "free") {
      const links = document.createElement("div");
      links.className = "links";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-seed";
      copyBtn.title = "Copy seed";
      copyBtn.innerHTML = '<span class="copy-idle">Copy seed</span><span class="copy-done">Copied</span>';
      copyBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ok = await copyText(item.seed);
        if (ok) flashCopied(copyBtn);
      });
      links.appendChild(copyBtn);
      links.appendChild(mintButton(item));
      links.addEventListener("click", (e) => e.stopPropagation());
      cap.appendChild(links);
    }

    article.appendChild(cap);
    article.addEventListener("click", () => onCardActivate(item));
    article.addEventListener("keydown", (e) => {
      if (e.target !== article) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onCardActivate(item);
      }
    });
    return article;
  }

  function renderGrid() {
    closeMailPop();
    const slice = state.filtered.slice(0, state.shown);
    els.grid.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (const item of slice) frag.appendChild(cardHtml(item));
    els.grid.appendChild(frag);
    els.empty.hidden = slice.length > 0;
    const remaining = state.filtered.length - slice.length;
    els.more.hidden = remaining <= 0;
    if (remaining > 0) {
      els.more.textContent = `Load more (${formatCount(remaining)} left)`;
    }
    checkVisibleMinted(slice);
    checkVisibleIters(slice);
    renderBulk();
  }

  let mintedCheckGen = 0;

  function markItemMinted(item, info) {
    if (!item || !info) return;
    item.status = "minted";
    if (info.tokenId) item.tokenId = info.tokenId;
    if (chain && chain.rememberMinted) chain.rememberMinted(item.seed, info);
  }

  function recountSummary() {
    const items = state.index?.items;
    if (!items) return;
    const counts = { free: 0, mark: 0, other: 0, minted: 0 };
    for (const item of items) {
      if (counts[item.status] != null) counts[item.status] += 1;
    }
    state.index.counts = { ...state.index.counts, ...counts };
    renderSummary();
  }

  function refreshVisible() {
    const items = state.index?.items || [];
    const next = state.filter === "all"
      ? items
      : items.filter((item) => item.status === state.filter);
    state.filtered = sortItems(next, state.sort);
    if (state.shown > state.filtered.length) state.shown = Math.max(state.filtered.length, 0);
    recountSummary();
    renderGrid();
    const open = detailItem();
    if (open && (open.status === "minted" || open.status === "mark" || open.status === "free")) {
      renderDetail();
    }
  }

  let itersCheckGen = 0;

  function paintRefinedOnCard(item) {
    const card = els.grid.querySelector(`.card[data-seed="${CSS.escape(String(item.seed))}"]`);
    if (!card) return;
    fillRefinedSlot(card.querySelector(".refined-slot"), item.liveIters);
  }

  async function checkVisibleIters(slice) {
    if (!chain || typeof chain.checkIterations !== "function") return;
    const minted = slice.filter((item) => (
      (item.status === "mark" || item.status === "minted") && item.tokenId
    ));
    if (!minted.length) return;
    const gen = ++itersCheckGen;
    let map;
    try {
      map = await chain.checkIterations(minted.map((item) => item.tokenId));
    } catch {
      return;
    }
    if (gen !== itersCheckGen) return;
    for (const item of minted) {
      const addr = chain.fractalAddress ? chain.fractalAddress(item.tokenId) : null;
      if (!addr || !map.has(addr)) continue;
      item.liveIters = map.get(addr);
      paintRefinedOnCard(item);
    }
    const open = detailItem();
    if (open && open.liveIters != null) renderDetailMeta(open);
  }

  async function checkVisibleMinted(slice) {
    if (!chain || typeof chain.checkMinted !== "function") return;
    const frees = slice.filter((item) => item.status === "free").map((item) => item.seed);
    if (!frees.length) return;
    const gen = ++mintedCheckGen;
    let map;
    try {
      map = await chain.checkMinted(frees);
    } catch {
      return;
    }
    if (gen !== mintedCheckGen) return;
    let changed = false;
    for (const item of slice) {
      if (item.status !== "free") continue;
      const info = map.get(String(item.seed));
      if (info && info.tokenId) {
        markItemMinted(item, info);
        changed = true;
      }
    }
    if (changed) refreshVisible();
  }

  function updateVisibleImages() {
    for (const card of els.grid.querySelectorAll(".card")) {
      const item = (state.index?.items || []).find((i) => i.seed === card.dataset.seed);
      if (!item) continue;
      const src = imgSrc(state.blockId, item, state.iter);
      const thumb = card.querySelector(".thumb");
      let img = thumb.querySelector("img");
      if (src) {
        thumb.classList.remove("empty");
        if (!img) {
          img = document.createElement("img");
          img.alt = "";
          img.loading = "lazy";
          img.width = 256;
          img.height = 256;
          img.addEventListener("error", () => {
            img.remove();
            thumb.classList.add("empty");
          });
          thumb.appendChild(img);
        }
        img.src = src;
      } else {
        thumb.classList.add("empty");
        if (img) img.remove();
      }
    }
  }

  function detailItem() {
    return state.filtered[state.detailIndex] || null;
  }

  function isFullscreenOpen() {
    return !els.fs.hidden;
  }

  function renderIterSwitch(root, selected) {
    root.innerHTML = "";
    for (const step of STEPS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.iter = step.key;
      btn.textContent = step.label;
      if (step.key === selected) btn.classList.add("on");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        setDetailIter(step.key);
      });
      root.appendChild(btn);
    }
  }

  function renderThumbs(item) {
    els.thumbs.innerHTML = "";
    for (const step of STEPS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.iter = step.key;
      if (step.key === state.detailIter) btn.classList.add("on");
      const src = imgSrc(state.blockId, item, step.key);
      if (src) {
        const img = document.createElement("img");
        img.src = src;
        img.alt = step.label;
        btn.appendChild(img);
      } else {
        const ph = document.createElement("div");
        ph.className = "ph";
        btn.appendChild(ph);
      }
      const cap = document.createElement("span");
      cap.textContent = step.label;
      btn.appendChild(cap);
      btn.addEventListener("click", () => setDetailIter(step.key));
      els.thumbs.appendChild(btn);
    }
  }

  function updatePreviewImages() {
    const item = detailItem();
    if (!item) return;
    const src = imgSrc(state.blockId, item, state.detailIter);
    const label = STEPS.find((s) => s.key === state.detailIter)?.label || "";
    fillImage(els.heroImg, src, src ? `${item.seed} bij ${label}` : "");
    els.hero.classList.toggle("empty", !src);
    fillImage(els.fsImg, src, src ? `${item.seed} bij ${label}` : "");
    setPressed(els.dlgIters, "iter", state.detailIter);
    setPressed(els.fsIters, "iter", state.detailIter);
    for (const btn of els.thumbs.querySelectorAll("[data-iter]")) {
      btn.classList.toggle("on", btn.dataset.iter === state.detailIter);
    }
  }

  function setDetailIter(key) {
    state.detailIter = key;
    updatePreviewImages();
  }

  function stepIter(delta) {
    const i = STEPS.findIndex((s) => s.key === state.detailIter);
    const next = i + delta;
    if (next < 0 || next >= STEPS.length) return;
    setDetailIter(STEPS[next].key);
  }

  function renderDetailMeta(item) {
    const seedBtn = document.createElement("button");
    seedBtn.type = "button";
    seedBtn.className = "seed";
    seedBtn.id = "dlg-seed";
    seedBtn.title = "Copy seed";
    seedBtn.textContent = item.seed;
    seedBtn.addEventListener("click", async () => {
      const ok = await copyText(item.seed);
      if (!ok) return;
      seedBtn.textContent = "Copied";
      seedBtn.classList.add("done");
      clearTimeout(seedBtn._copyTimer);
      seedBtn._copyTimer = setTimeout(() => {
        seedBtn.textContent = item.seed;
        seedBtn.classList.remove("done");
      }, 1500);
    });

    const facts = document.createElement("ul");
    facts.className = "facts";
    const rows = [
      ["status", statusLabel(item.status), item.status === "mark"],
      ["coverage", `${formatCoverage(item.coverage)}  ·  ${formatFullAt(item.fullAt)}`],
      ["gas / iter", formatGas(item.gasPerIter)],
      ["tier", item.tier || "—"],
    ];
    if (item.tokenId) rows.push(["token", item.tokenId]);
    for (const [label, value, gold] of rows) {
      const li = document.createElement("li");
      li.innerHTML = `${label}  <strong class="${gold ? "gold" : ""}"></strong>`;
      li.querySelector("strong").textContent = value;
      facts.appendChild(li);
    }
    const iterLi = document.createElement("li");
    iterLi.className = "fact-iters";
    iterLi.appendChild(document.createTextNode("on-chain iterations  "));
    const live = item.liveIters;
    const badge = refinedBadge(live);
    if (badge) {
      iterLi.appendChild(badge);
      iterLi.appendChild(document.createTextNode("  "));
    }
    const iterVal = document.createElement("strong");
    if (live != null) iterVal.textContent = en.format(live);
    else if (item.currentIterations != null) iterVal.textContent = formatIters(item.currentIterations);
    else iterVal.textContent = "—";
    iterLi.appendChild(iterVal);
    facts.appendChild(iterLi);

    els.meta.innerHTML = "";
    els.meta.appendChild(seedBtn);
    els.meta.appendChild(facts);

    const listing = listingFor(item);
    if (listing || item.status === "mark" || item.status === "minted") {
      const saleRow = document.createElement("div");
      saleRow.className = "meta-sale";
      if (listing) {
        const price = document.createElement("span");
        price.className = "hup-price";
        price.textContent = formatLyx(listing.price, listing.decimals, listing.symbol || "LYX");
        saleRow.append(price, hupBuyLink(listing, "meta"));
      } else if (item.status === "mark") {
        saleRow.appendChild(saleButton(item, "meta"));
      } else {
        const mintedBadge = document.createElement("div");
        mintedBadge.className = "badge minted";
        mintedBadge.textContent = "minted";
        saleRow.appendChild(mintedBadge);
      }
      const metaSlot = document.createElement("span");
      metaSlot.className = "refined-slot";
      fillRefinedSlot(metaSlot, item.liveIters);
      saleRow.appendChild(metaSlot);
      els.meta.insertBefore(saleRow, facts);
    }

    if (item.status === "mark" || item.status === "minted" || (listing && item.tokenId)) {
      const links = document.createElement("div");
      links.className = "links";
      if (item.tokenId) {
        const ue = document.createElement("a");
        ue.href = tokenHref(item.tokenId);
        ue.target = "_blank";
        ue.rel = "noopener";
        ue.textContent = "Universal Everything ↗";
        links.appendChild(ue);
      }
      if (item.status === "mark") {
        const hup = document.createElement("a");
        hup.href = HUP_PROFILE;
        hup.target = "_blank";
        hup.rel = "noopener";
        hup.textContent = "Hup ↗";
        links.appendChild(hup);
        if (listing) links.appendChild(quietMailLink(item));
        else if (canQuickList(item)) links.appendChild(hupListLink(item));
      }
      if (links.childNodes.length) els.meta.appendChild(links);
    } else if (item.status === "free") {
      const links = document.createElement("div");
      links.className = "links";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-seed";
      copyBtn.innerHTML = '<span class="copy-idle">Copy seed</span><span class="copy-done">Copied</span>';
      copyBtn.addEventListener("click", async () => {
        const ok = await copyText(item.seed);
        if (ok) flashCopied(copyBtn);
      });
      links.appendChild(copyBtn);
      links.appendChild(mintButton(item));
      els.meta.appendChild(links);
    }
  }

  function renderDetail() {
    const item = detailItem();
    if (!item) return;
    const total = state.filtered.length;
    els.pos.textContent = `${formatCount(state.detailIndex + 1)} / ${formatCount(total)}`;
    els.prev.disabled = state.detailIndex <= 0;
    els.next.disabled = state.detailIndex >= total - 1;
    renderIterSwitch(els.dlgIters, state.detailIter);
    renderIterSwitch(els.fsIters, state.detailIter);
    renderThumbs(item);
    renderDetailMeta(item);
    updatePreviewImages();
  }

  function openDetail(item) {
    const idx = state.filtered.findIndex((i) => i.seed === item.seed);
    state.detailIndex = idx >= 0 ? idx : 0;
    state.detailIter = state.iter;
    state.lastFocus = document.activeElement;
    renderDetail();
    els.overlay.hidden = false;
    document.body.style.overflow = "hidden";
    els.close.focus();
  }

  function shiftDetail(delta) {
    const next = state.detailIndex + delta;
    if (next < 0 || next >= state.filtered.length) return;
    state.detailIndex = next;
    renderDetail();
  }

  function openFullscreen() {
    const item = detailItem();
    if (!item) return;
    renderIterSwitch(els.fsIters, state.detailIter);
    updatePreviewImages();
    els.fs.hidden = false;
    els.fsClose.focus();
  }

  function closeFullscreen() {
    if (els.fs.hidden) return;
    els.fs.hidden = true;
  }

  function closeDetail() {
    closeMailPop();
    closeFullscreen();
    if (els.overlay.hidden) return;
    els.overlay.hidden = true;
    document.body.style.overflow = "";
    state.detailIndex = -1;
    if (state.lastFocus && typeof state.lastFocus.focus === "function") {
      state.lastFocus.focus();
    }
  }

  function pageLocked() {
    return !walletConnected();
  }

  function splitEerste(parts) {
    const shown = [];
    const waiting = [];
    (Array.isArray(parts) ? parts : []).forEach((part, i) => {
      const page = Number(part && part.page);
      const n = Number.isFinite(page) && page > 0 ? page : i + 1;
      if (n <= EERSTE_1M_VISIBLE) shown.push(part);
      else waiting.push(part);
    });
    return { shown, waiting };
  }

  function renderEerste() {
    const nav = document.getElementById("eerste");
    if (!nav) return;
    nav.replaceChildren();
    const split = splitEerste(state.eersteParts);
    if (pageLocked() || !split.shown.length) {
      nav.hidden = true;
      return;
    }
    const label = document.createElement("span");
    label.className = "eerste-label";
    label.textContent = "Eerste 1M";
    nav.append(label);
    for (const part of split.shown) {
      const page = Number(part.page) || split.shown.indexOf(part) + 1;
      const n = String(page).padStart(2, "0");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.eerste = part.id;
      btn.textContent = n;
      btn.setAttribute("aria-label", `Eerste 1M ${n}`);
      if (state.eersteKey === part.id) btn.classList.add("on");
      btn.addEventListener("click", () => selectEerste(part.id));
      nav.append(btn);
    }
    if (split.waiting.length) {
      const plus = document.createElement("button");
      plus.type = "button";
      plus.dataset.eerste = "+";
      plus.textContent = "+";
      plus.setAttribute("aria-label", "Parts still waiting");
      if (state.eersteKey === "+") plus.classList.add("on");
      plus.addEventListener("click", () => selectEerste("+"));
      nav.append(plus);
    }
    nav.hidden = false;
  }

  const eersteCache = new Map();

  async function loadEersteIndex(part) {
    if (!part || !part.id) return null;
    if (eersteCache.has(part.id)) return eersteCache.get(part.id);
    const path = String(part.path || "");
    if (!path || path.includes("..") || path.startsWith("/") || /^[a-z]+:/i.test(path)) return null;
    const res = await fetch(path);
    if (!res.ok) return null;
    const index = await res.json();
    eersteCache.set(part.id, index);
    return index;
  }

  async function selectEerste(key) {
    if (state.bulkBusy || pageLocked()) return;
    const split = splitEerste(state.eersteParts);
    const parts = key === "+" ? split.waiting : split.shown.filter((part) => part.id === key);
    if (!parts.length) return;
    cancelUnrefinedCheck();
    const id = key === "+" ? "eerste_1m_rest" : key;
    state.eersteKey = key;
    state.blockId = id;
    state.filter = "all";
    state.selected.clear();
    state.bulkMode = null;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    setGated(false);
    renderBlocks();
    setPressed(els.filters, "filter", "all");
    const indexes = [];
    for (const part of parts) {
      try {
        const index = await loadEersteIndex(part);
        if (index && Array.isArray(index.items)) indexes.push({ part, index });
      } catch {}
      if (pageLocked() || state.blockId !== id) return;
    }
    if (!indexes.length) {
      state.index = { id, items: [], counts: {}, count: 0 };
      if (els.note) {
        els.note.hidden = false;
        els.note.textContent = "Could not load this part.";
      }
      els.grid.replaceChildren();
      els.empty.hidden = true;
      els.more.hidden = true;
      renderSummary();
      return;
    }
    const items = [];
    const counts = { free: 0, mark: 0, other: 0, minted: 0 };
    for (const row of indexes) {
      for (const item of row.index.items) items.push(Object.assign({}, item, { blockId: row.part.id }));
      for (const name of Object.keys(counts)) {
        counts[name] += Number(row.index.counts && row.index.counts[name]) || 0;
      }
    }
    state.index = { id, items, counts, count: items.length };
    renderSummary();
    renderNote();
    updateOtherFilter();
    applyFilter();
  }

  function addressOfToken(tokenId) {
    const hex = String(tokenId || "").replace(/^0x/i, "").toLowerCase();
    if (hex.length < 40) return "";
    return hex.slice(-40);
  }

  function readDeepLink() {
    let params;
    try { params = new URLSearchParams(location.search); } catch { return null; }
    const id = String(params.get("id") || "").trim().toLowerCase().replace(/^0x/, "");
    if (/^[0-9a-f]{40}$/.test(id) || /^[0-9a-f]{64}$/.test(id)) return { kind: "id", addr: id.slice(-40) };
    const pix = String(params.get("pix") || "").trim().toLowerCase().replace(/^0x/, "");
    if (/^[0-9a-f]{8}$/.test(pix)) return { kind: "pix", pix };
    return null;
  }

  function linkHit(item, query) {
    const addr = addressOfToken(item && item.tokenId);
    if (!addr) return false;
    if (query.kind === "id") return addr === query.addr;
    return addr.startsWith(query.pix);
  }

  async function openDeepLink() {
    const query = readDeepLink();
    if (!query || pageLocked()) return false;
    const hits = [];
    for (const block of state.blocks) {
      const path = `${MEDIA_BASE}${block.path || `blocks/${block.id}/index.json`}`;
      try {
        const res = await fetch(path);
        if (!res.ok) continue;
        const index = await res.json();
        for (const item of index.items || []) {
          if (!linkHit(item, query)) continue;
          hits.push({ blockId: block.id, seed: item.seed, addr: addressOfToken(item.tokenId) });
        }
      } catch {}
      if (pageLocked()) return false;
    }
    if (!hits.length) return false;
    hits.sort((a, b) => (a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : 0));
    const hit = hits[0];
    await selectBlock(hit.blockId);
    if (pageLocked() || isGated(hit.blockId)) return true;
    state.filter = "all";
    setPressed(els.filters, "filter", "all");
    applyFilter();
    const found = state.filtered.find((item) => String(item.seed) === String(hit.seed));
    if (!found) return true;
    const idx = state.filtered.indexOf(found);
    if (idx >= state.shown) {
      state.shown = idx + 1;
      renderGrid();
    }
    openDetail(found);
    return true;
  }

  let vaultHidden = false;

  function hideVault() {
    vaultHidden = !!(state.index || state.blocks.length);
    closeDetail();
    state.selecting = false;
    state.selected.clear();
    state.bulkMode = null;
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    if (els.bulkBar) els.bulkBar.hidden = true;
    document.body.classList.remove("has-bulk");
    if (els.grid) els.grid.replaceChildren();
    if (els.blocks) els.blocks.replaceChildren();
    const nav = document.getElementById("eerste");
    if (nav) {
      nav.replaceChildren();
      nav.hidden = true;
    }
    if (els.summary) els.summary.textContent = "";
    if (els.more) els.more.hidden = true;
    if (els.empty) els.empty.hidden = true;
    if (els.note) els.note.hidden = true;
  }

  function applyPageLock() {
    const locked = pageLocked();
    document.body.classList.toggle("schatkamer-locked", locked);
    const prompt = document.getElementById("page-gate");
    if (prompt) prompt.hidden = !locked;
    if (locked) hideVault();
    return locked;
  }

  async function selectBlock(id) {
    if (state.bulkBusy || pageLocked()) return;
    cancelUnrefinedCheck();
    state.eersteKey = null;
    state.blockId = id;
    state.filter = "all";
    state.selected.clear();
    state.bulkMode = null;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    const gated = isGated(id);
    setGated(gated);
    renderBlocks();
    setPressed(els.filters, "filter", "all");
    setPressed(els.blocks, "block", id);
    const block = state.blocks.find((b) => b.id === id);
    if (isSoon(id) && gated) {
      state.index = null;
      state.filtered = [];
      els.grid.innerHTML = "";
      els.empty.hidden = true;
      els.more.hidden = true;
      closeDetail();
      renderSummary();
      renderNote();
      scanOwnership();
      return;
    }
    const path = `${MEDIA_BASE}${block?.path || `blocks/${id}/index.json`}`;
    try {
      const res = await fetch(path);
      if (pageLocked() || state.blockId !== id) return;
      if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      state.index = await res.json();
    } catch (err) {
      console.error(err);
      state.index = { id, items: [], counts: {}, count: 0 };
      renderSummary();
      renderNote();
      if (gated) {
        state.filtered = [];
        els.grid.innerHTML = "";
        els.empty.hidden = true;
        els.more.hidden = true;
      } else {
        els.note.hidden = false;
        els.note.textContent = "Could not load this blok.";
        els.grid.innerHTML = "";
        els.empty.hidden = true;
        els.more.hidden = true;
      }
      scanOwnership();
      return;
    }
    renderSummary();
    renderNote();
    updateOtherFilter();
    if (gated) {
      state.filtered = [];
      els.grid.innerHTML = "";
      els.empty.hidden = true;
      els.more.hidden = true;
    } else {
      applyFilter();
    }
    scanOwnership();
  }

  let sawMark = false;

  function onWalletChange() {
    const wasGated = document.body.classList.contains("gated");
    const gated = isGated();
    const mark = isMarkWallet();
    const ownerChanged = mark !== sawMark;
    sawMark = mark;
    updateGateCopy();
    if (wasGated !== gated) {
      setGated(gated);
      renderBlocks();
      renderSummary();
      renderNote();
      updateOtherFilter();
      if (gated) {
        state.filtered = [];
        els.grid.innerHTML = "";
        els.empty.hidden = true;
        els.more.hidden = true;
        closeDetail();
      } else if (state.index) {
        applyFilter();
      }
    } else {
      renderSummary();
      if (ownerChanged && !gated && state.index) {
        renderGrid();
        if (els.overlay && !els.overlay.hidden) renderDetail();
      }
    }
    scanOwnership();
  }

  let ownGen = 0;
  let selectNoteTimer = 0;
  let bulkHoldTimer = 0;
  let unrefinedGen = 0;

  function canBulkSelect(item) {
    return !!(item && item.tokenId && item.status !== "free");
  }

  function selectedItems() {
    return state.filtered.filter((item) => state.selected.has(String(item.seed)));
  }

  function pruneSelection() {
    const keep = new Set(state.filtered.map((item) => String(item.seed)));
    for (const seed of [...state.selected]) {
      if (!keep.has(seed)) state.selected.delete(seed);
    }
    if (!state.selected.size) state.bulkMode = null;
  }

  function clearSelectNote() {
    clearTimeout(selectNoteTimer);
    if (!els.selectNote) return;
    els.selectNote.hidden = true;
    els.selectNote.textContent = "";
  }

  function showSelectNote(text) {
    if (!els.selectNote) return;
    els.selectNote.hidden = false;
    els.selectNote.textContent = text;
    clearTimeout(selectNoteTimer);
    selectNoteTimer = setTimeout(clearSelectNote, 4200);
  }

  function syncBulkLayout() {
    const bar = els.bulkBar;
    const open = !!(bar && !bar.hidden);
    document.body.classList.toggle("has-bulk", open);
    if (!open) {
      document.documentElement.style.removeProperty("--bulk-h");
      return;
    }
    document.documentElement.style.setProperty("--bulk-h", `${bar.offsetHeight}px`);
  }

  function listDraft() {
    const B = window.RefinedPixBulk;
    if (!B) return { ok: false, text: "Bulk actions are unavailable." };
    try {
      const price = B.lyxToWei(els.bulkPrice.value);
      const bps = B.parseBps(els.bulkBps.value);
      let text = B.listSummary(state.selected.size, B.formatLyxAmount(price));
      if (bps > 0n) text += ` · referral ${bps.toString()} bps`;
      return { ok: true, text, price, bps };
    } catch (e) {
      return { ok: false, text: e.message || "Enter a price in LYX." };
    }
  }

  function sendDraft() {
    const B = window.RefinedPixBulk;
    if (!B) return { ok: false, text: "Bulk actions are unavailable." };
    const account = chain && chain.getSnapshot ? chain.getSnapshot().account : "";
    try {
      const recipient = B.parseRecipient(els.bulkTo.value, account);
      return { ok: true, text: B.sendSummary(state.selected.size, recipient), recipient };
    } catch (e) {
      return { ok: false, text: e.message || "Enter a recipient address (0x…)." };
    }
  }

  function renderBulk() {
    if (!els.bulkBar) return;
    const gated = isGated();
    const hold = !!(state.bulkHold && state.bulkStatus);
    const open = !gated && (hold || (state.selecting && (state.selected.size > 0 || !!state.bulkStatus)));
    els.bulkBar.hidden = !open;
    if (!open) {
      syncBulkLayout();
      return;
    }
    const count = state.selected.size;
    const hasSelection = count > 0 && state.selecting;
    els.bulkCount.hidden = !hasSelection;
    els.bulkCount.textContent = `${count} selected`;
    els.bulkList.hidden = !hasSelection;
    els.bulkSend.hidden = !hasSelection;
    els.bulkList.classList.toggle("on", state.bulkMode === "list");
    els.bulkSend.classList.toggle("on", state.bulkMode === "send");
    els.bulkList.disabled = !!state.bulkBusy;
    els.bulkSend.disabled = !!state.bulkBusy;
    const list = listDraft();
    const send = sendDraft();
    els.bulkListPanel.hidden = !hasSelection || state.bulkMode !== "list";
    els.bulkSendPanel.hidden = !hasSelection || state.bulkMode !== "send";
    if (els.bulkListSummary) els.bulkListSummary.textContent = list.text;
    if (els.bulkSendSummary) els.bulkSendSummary.textContent = send.text;
    if (els.bulkListConfirm) els.bulkListConfirm.disabled = !!state.bulkBusy || !list.ok;
    if (els.bulkSendConfirm) els.bulkSendConfirm.disabled = !!state.bulkBusy || !send.ok;
    for (const input of [els.bulkPrice, els.bulkBps, els.bulkTo]) {
      if (input) input.disabled = !!state.bulkBusy;
    }
    if (els.bulkStatus) {
      els.bulkStatus.classList.toggle("is-err", !!state.bulkError);
      els.bulkStatus.textContent = "";
      if (state.bulkStatus) {
        els.bulkStatus.append(document.createTextNode(state.bulkStatus));
        if (state.bulkHref) {
          els.bulkStatus.append(document.createTextNode(" "));
          const link = document.createElement("a");
          link.href = state.bulkHref;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = "view ↗";
          els.bulkStatus.append(link);
        }
      }
    }
    syncBulkLayout();
  }

  function renderSelectChrome() {
    const show = state.canSelect && !isGated();
    if (els.selectTools) els.selectTools.hidden = !show;
    const on = !!(state.selecting && show);
    document.body.classList.toggle("selecting", on);
    if (els.selectToggle) {
      els.selectToggle.classList.toggle("on", on);
      els.selectToggle.setAttribute("aria-pressed", String(on));
      els.selectToggle.disabled = !!state.bulkBusy || !!state.checkingIters;
    }
    const locked = !!state.bulkBusy || !!state.checkingIters;
    if (els.selectUnlisted) {
      els.selectUnlisted.hidden = !on;
      els.selectUnlisted.disabled = locked;
    }
    if (els.selectUnrefined) {
      const checking = !!(on && state.checkingIters);
      els.selectUnrefined.hidden = !on;
      els.selectUnrefined.disabled = locked;
      els.selectUnrefined.textContent = checking ? "Checking…" : "Select unrefined";
      els.selectUnrefined.setAttribute("aria-busy", checking ? "true" : "false");
    }
    if (els.selectClear) {
      els.selectClear.hidden = !on;
      els.selectClear.disabled = locked;
    }
    if (!on) clearSelectNote();
    renderBulk();
  }

  function setBulkStatus(message, opts = {}) {
    state.bulkStatus = message || "";
    state.bulkError = !!opts.error;
    state.bulkHref = opts.href || "";
    if (opts.hold) {
      state.bulkHold = true;
      clearTimeout(bulkHoldTimer);
      bulkHoldTimer = setTimeout(() => {
        state.bulkHold = false;
        if (!state.selecting || !state.selected.size) {
          state.bulkStatus = "";
          state.bulkError = false;
          state.bulkHref = "";
        }
        renderBulk();
      }, 7000);
    }
    renderBulk();
  }

  function enterSelectMode() {
    if (!state.canSelect || state.bulkBusy || isGated()) return;
    closeDetail();
    state.selecting = true;
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    renderGrid();
    renderSelectChrome();
  }

  function cancelUnrefinedCheck() {
    unrefinedGen += 1;
    state.checkingIters = false;
  }

  function leaveSelectMode(opts = {}) {
    cancelUnrefinedCheck();
    state.selecting = false;
    state.selected.clear();
    state.bulkMode = null;
    if (!opts.keepStatus) {
      state.bulkHold = false;
      state.bulkStatus = "";
      state.bulkError = false;
      state.bulkHref = "";
    }
    if (state.index && !isGated()) renderGrid();
    renderSelectChrome();
  }

  function toggleSelected(item) {
    if (state.bulkBusy || state.checkingIters || !canBulkSelect(item)) return;
    const key = String(item.seed);
    if (state.selected.has(key)) state.selected.delete(key);
    else state.selected.add(key);
    const card = els.grid.querySelector(`.card[data-seed="${CSS.escape(key)}"]`);
    if (card) {
      const on = state.selected.has(key);
      card.classList.toggle("is-selected", on);
      card.setAttribute("aria-pressed", String(on));
      const label = card.getAttribute("aria-label") || "";
      card.setAttribute("aria-label", on ? label.replace(/, selected$/, "") + ", selected" : label.replace(/, selected$/, ""));
    }
    if (!state.selected.size) state.bulkMode = null;
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    renderBulk();
  }

  function onCardActivate(item) {
    if (state.selecting) {
      toggleSelected(item);
      return;
    }
    openDetail(item);
  }

  function selectUnlisted() {
    if (!state.selecting || state.bulkBusy || state.checkingIters) return;
    const eligible = state.filtered.filter((item) => canBulkSelect(item) && !listingFor(item));
    if (!eligible.length) {
      showSelectNote("No unlisted Burnt Pix in this view.");
      return;
    }
    clearSelectNote();
    for (const item of eligible) state.selected.add(String(item.seed));
    renderGrid();
  }

  async function confirmCandidateIterations(items, gen) {
    if (!chain || typeof chain.checkIterations !== "function") return;
    const pending = items.filter((item) => item && item.tokenId && item.liveIters == null);
    const size = 40;
    for (let i = 0; i < pending.length; i += size) {
      if (gen !== unrefinedGen || !state.selecting) return;
      const slice = pending.slice(i, i + size);
      let map = null;
      try {
        map = await chain.checkIterations(slice.map((item) => item.tokenId));
      } catch {
        map = null;
      }
      if (gen !== unrefinedGen || !state.selecting) return;
      if (!map) continue;
      for (const item of slice) {
        const addr = chain.fractalAddress ? chain.fractalAddress(item.tokenId) : null;
        if (!addr || !map.has(addr)) continue;
        item.liveIters = map.get(addr);
        paintRefinedOnCard(item);
      }
    }
  }

  async function selectUnrefined() {
    if (!state.selecting || state.bulkBusy || state.checkingIters) return;
    const B = window.RefinedPixBulk;
    if (!B || typeof B.pickUnrefined !== "function") return;
    const candidates = state.filtered.filter((item) => canBulkSelect(item) && !listingFor(item));
    if (!candidates.length) {
      showSelectNote("No unlisted Burnt Pix in this view.");
      return;
    }
    const gen = ++unrefinedGen;
    const needsChain = candidates.some((item) => item.liveIters == null);
    if (needsChain && chain && typeof chain.checkIterations === "function") {
      state.checkingIters = true;
      renderSelectChrome();
      try {
        await confirmCandidateIterations(candidates, gen);
      } finally {
        if (gen === unrefinedGen) {
          state.checkingIters = false;
          renderSelectChrome();
        }
      }
    }
    if (gen !== unrefinedGen || !state.selecting || state.bulkBusy) return;
    const result = B.pickUnrefined(state.filtered, {
      isMinted: canBulkSelect,
      isListed: (item) => !!listingFor(item),
    });
    if (!result.picked.length) {
      const onlyUnknown = result.skipped.unknown > 0
        && result.skipped.refined === 0
        && result.skipped.partial === 0;
      showSelectNote(onlyUnknown
        ? "Iteration counts are still unconfirmed."
        : "No unrefined Burnt Pix in this view.");
      return;
    }
    if (result.skipped.unknown > 0) {
      const n = result.skipped.unknown;
      showSelectNote(n === 1
        ? "Skipped 1 with an unconfirmed iteration count."
        : `Skipped ${n} with unconfirmed iteration counts.`);
    } else {
      clearSelectNote();
    }
    for (const item of result.picked) state.selected.add(String(item.seed));
    renderGrid();
  }

  function clearBulkSelection() {
    if (state.bulkBusy || state.checkingIters) return;
    state.selected.clear();
    state.bulkMode = null;
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    clearSelectNote();
    renderGrid();
  }

  function rememberListed(tokenIds, priceWei, account) {
    for (const id of tokenIds || []) {
      const key = String(id).toLowerCase();
      const row = {
        price: priceWei.toString(),
        decimals: 18,
        symbol: "LYX",
        seller: String(account || "").toLowerCase(),
        url: `https://hup.social/nfts/42/collection/${COLLECTION}/${key}`,
      };
      state.pinnedListings.set(key, row);
      state.listings.set(key, row);
    }
  }

  function finishBulk(result, extra) {
    if (result.seeds && result.seeds.length) {
      for (const seed of result.seeds) state.selected.delete(String(seed));
    }
    if (!state.selected.size) state.bulkMode = null;
    let message = result.message || "";
    if (extra && result.ok && !result.error && !result.cancelled && !result.pending) {
      message = `${message} ${extra}`.trim();
    }
    setBulkStatus(message, { error: !!result.error, href: result.href || "", hold: true });
    if (result.seeds && result.seeds.length) refreshMarketView();
  }

  async function confirmBulkList(event) {
    if (event) event.preventDefault();
    if (state.bulkBusy) return;
    const B = window.RefinedPixBulk;
    if (!B || !chain || !chain.submitBulkList) return;
    const draft = listDraft();
    if (!draft.ok) {
      setBulkStatus(draft.text, { error: true });
      return;
    }
    const items = selectedItems().filter(canBulkSelect);
    if (!items.length) {
      setBulkStatus("Nothing to list.", { error: true });
      return;
    }
    state.bulkBusy = true;
    state.bulkHold = false;
    setBulkStatus("Checking ownership…");
    try {
      const account = chain.getSnapshot().account;
      if (!account) {
        setBulkStatus("Connect a wallet first.", { error: true, hold: true });
        return;
      }
      const ids = items.map((item) => item.tokenId);
      const [owners, operators] = await Promise.all([
        chain.readTokenOwners(ids, { fresh: true }),
        chain.readOperators(B.HUP_TRADE, ids),
      ]);
      const prepared = B.prepareList(items, {
        account,
        owners,
        operators,
        listings: state.listings,
        price: draft.price,
        referralBps: draft.bps,
      });
      const skip = B.skipSummary(prepared.skipped);
      if (!prepared.ready.length) {
        setBulkStatus(skip ? `Nothing to list. Skipped ${skip}.` : "Nothing to list.", { error: true, hold: true });
        return;
      }
      const result = await chain.submitBulkList({
        prepared,
        onStatus: (message) => setBulkStatus(message),
      });
      if (result.doneIds && result.doneIds.length) rememberListed(result.doneIds, draft.price, account);
      finishBulk(result, skip ? `Skipped ${skip}.` : "");
      if (result.doneIds && result.doneIds.length) loadListings();
    } catch (e) {
      setBulkStatus(e?.message || "Something went wrong.", { error: true, hold: true });
    } finally {
      state.bulkBusy = false;
      renderSelectChrome();
    }
  }

  async function confirmBulkSend(event) {
    if (event) event.preventDefault();
    if (state.bulkBusy) return;
    const B = window.RefinedPixBulk;
    if (!B || !chain || !chain.submitBulkSend) return;
    const draft = sendDraft();
    if (!draft.ok) {
      setBulkStatus(draft.text, { error: true });
      return;
    }
    const items = selectedItems().filter(canBulkSelect);
    if (!items.length) {
      setBulkStatus("Nothing to send.", { error: true });
      return;
    }
    state.bulkBusy = true;
    state.bulkHold = false;
    setBulkStatus("Checking ownership…");
    try {
      const account = chain.getSnapshot().account;
      if (!account) {
        setBulkStatus("Connect a wallet first.", { error: true, hold: true });
        return;
      }
      const owners = await chain.readTokenOwners(items.map((item) => item.tokenId), { fresh: true });
      const prepared = B.prepareSend(items, { account, recipient: draft.recipient, owners });
      const skip = B.skipSummary(prepared.skipped);
      if (!prepared.ready.length) {
        setBulkStatus(skip ? `Nothing to send. Skipped ${skip}.` : "Nothing to send.", { error: true, hold: true });
        return;
      }
      const result = await chain.submitBulkSend({
        prepared,
        onStatus: (message) => setBulkStatus(message),
      });
      if (result.doneIds && result.doneIds.length && chain.noteOwners) {
        chain.noteOwners(result.doneIds.map((id) => [id, prepared.recipient]));
      }
      finishBulk(result, skip ? `Skipped ${skip}.` : "");
      scanOwnership();
    } catch (e) {
      setBulkStatus(e?.message || "Something went wrong.", { error: true, hold: true });
    } finally {
      state.bulkBusy = false;
      renderSelectChrome();
    }
  }

  function scanOwnership() {
    const gen = ++ownGen;
    const account = String((chain && chain.getSnapshot && chain.getSnapshot().account) || "").toLowerCase();
    const mark = account === MARK_WALLET;
    if (!account || isGated() || !state.index) {
      state.canSelect = !!account && !isGated() && mark;
      if (!state.canSelect && state.selecting) leaveSelectMode({ keepStatus: !!state.bulkStatus });
      else renderSelectChrome();
      return;
    }
    if (mark) state.canSelect = true;
    renderSelectChrome();
    const items = (state.index.items || []).filter(canBulkSelect);
    if (!items.length || !chain || !chain.readTokenOwners) return;
    chain.readTokenOwners(items.map((item) => item.tokenId)).then((map) => {
      if (gen !== ownGen) return;
      let owns = false;
      for (const item of items) {
        if (map.get(String(item.tokenId).toLowerCase()) === account) { owns = true; break; }
      }
      state.canSelect = mark || owns;
      if (!state.canSelect && state.selecting) leaveSelectMode({ keepStatus: !!state.bulkStatus });
      else renderSelectChrome();
    }).catch(() => {
      if (gen !== ownGen) return;
      state.canSelect = mark;
      if (!state.canSelect && state.selecting) leaveSelectMode({ keepStatus: !!state.bulkStatus });
      else renderSelectChrome();
    });
  }

  els.filters.addEventListener("click", (e) => {
    if (state.bulkBusy) return;
    const btn = e.target.closest("[data-filter]");
    if (!btn || btn.hidden) return;
    state.filter = btn.dataset.filter;
    setPressed(els.filters, "filter", state.filter);
    applyFilter();
  });

  els.iters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-iter]");
    if (!btn) return;
    state.iter = btn.dataset.iter;
    setPressed(els.iters, "iter", state.iter);
    updateVisibleImages();
  });

  els.sort.addEventListener("change", () => {
    if (state.bulkBusy) {
      els.sort.value = state.sort;
      return;
    }
    state.sort = els.sort.value;
    applyFilter();
  });

  els.more.addEventListener("click", () => {
    state.shown += PAGE_SIZE;
    renderGrid();
  });

  els.close.addEventListener("click", closeDetail);
  els.overlay.addEventListener("click", (e) => {
    if (e.target === els.overlay) closeDetail();
  });
  els.hero.addEventListener("click", openFullscreen);
  els.fsOpen.addEventListener("click", openFullscreen);
  els.prev.addEventListener("click", () => shiftDetail(-1));
  els.next.addEventListener("click", () => shiftDetail(1));
  els.fsClose.addEventListener("click", (e) => {
    e.stopPropagation();
    closeFullscreen();
  });
  els.fs.addEventListener("click", (e) => {
    if (e.target === els.fs) closeFullscreen();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#mail-pop") && !e.target.closest(".sale-btn")) closeMailPop();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMailPop();
  });
  window.addEventListener("scroll", closeMailPop, { passive: true });
  window.addEventListener("resize", () => {
    closeMailPop();
    if (document.body.classList.contains("has-bulk")) syncBulkLayout();
  });

  els.selectToggle?.addEventListener("click", () => {
    if (state.bulkBusy || !state.canSelect) return;
    if (state.selecting) leaveSelectMode();
    else enterSelectMode();
  });
  els.selectUnlisted?.addEventListener("click", selectUnlisted);
  els.selectUnrefined?.addEventListener("click", selectUnrefined);
  els.selectClear?.addEventListener("click", clearBulkSelection);
  els.bulkList?.addEventListener("click", () => {
    if (state.bulkBusy) return;
    state.bulkMode = state.bulkMode === "list" ? null : "list";
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    renderBulk();
  });
  els.bulkSend?.addEventListener("click", () => {
    if (state.bulkBusy) return;
    state.bulkMode = state.bulkMode === "send" ? null : "send";
    state.bulkHold = false;
    state.bulkStatus = "";
    state.bulkError = false;
    state.bulkHref = "";
    renderBulk();
  });
  els.bulkListPanel?.addEventListener("submit", confirmBulkList);
  els.bulkSendPanel?.addEventListener("submit", confirmBulkSend);
  for (const input of [els.bulkPrice, els.bulkBps, els.bulkTo]) {
    input?.addEventListener("input", () => {
      if (state.bulkBusy) return;
      state.bulkStatus = "";
      state.bulkError = false;
      state.bulkHref = "";
      renderBulk();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (els.overlay.hidden) return;
    const fsOpen = isFullscreenOpen();
    if (e.key === "Escape") {
      if (fsOpen) closeFullscreen();
      else closeDetail();
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (fsOpen) stepIter(-1);
      else shiftDetail(-1);
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (fsOpen) stepIter(1);
      else shiftDetail(1);
      return;
    }
    if (fsOpen && ["1", "2", "3", "4"].includes(e.key)) {
      e.preventDefault();
      setDetailIter(STEPS[Number(e.key) - 1].key);
    }
  });

  let archiveBoot = null;

  function showArchiveError(err) {
    console.error(err);
    if (!pageLocked() && els.summary) els.summary.textContent = "Could not load the archive index.";
  }

  async function bootArchive() {
    loadListings();
    try {
      const res = await fetch(`${MEDIA_BASE}blocks.json`);
      if (!res.ok) throw new Error(`Could not load blocks.json (${res.status})`);
      const blocks = await res.json();
      state.blocks = Array.isArray(blocks) ? blocks : [];
    } catch (err) {
      console.error(err);
      state.blocks = [];
    }
    try {
      const reply = await fetch("eerste_1m.json");
      if (reply.ok) {
        const parts = await reply.json();
        state.eersteParts = Array.isArray(parts) ? parts : [];
      }
    } catch {}
    if (pageLocked()) return;
    if (state.blocks.length) {
      const opened = await openDeepLink();
      if (pageLocked() || opened) return;
      const first = state.blocks.find((b) => b.id === "blok01") || state.blocks[0];
      if (first) await selectBlock(first.id);
      return;
    }
    const firstPart = splitEerste(state.eersteParts).shown[0];
    if (!firstPart) throw new Error("Could not load blocks.json");
    await selectEerste(firstPart.id);
  }

  function ensureArchive() {
    if (!archiveBoot) {
      archiveBoot = bootArchive().catch((err) => {
        archiveBoot = null;
        throw err;
      });
    }
    return archiveBoot;
  }

  function onArchiveReady() {
    return ensureArchive().then(() => {
      if (pageLocked()) return;
      if (vaultHidden) {
        vaultHidden = false;
        if (state.eersteKey) return selectEerste(state.eersteKey);
        if (state.blockId) return selectBlock(state.blockId);
        const first = state.blocks.find((b) => b.id === "blok01") || state.blocks[0];
        if (first) return selectBlock(first.id);
        return;
      }
      if (state.index) onWalletChange();
    }).catch(showArchiveError);
  }

  async function init() {
    if (chain && typeof chain.onChange === "function") chain.onChange(() => {
      if (applyPageLock()) return;
      onArchiveReady();
    });
    if (!applyPageLock()) onArchiveReady();
  }

  init().catch(showArchiveError);
})();
