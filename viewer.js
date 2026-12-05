// The one pix viewer. Schatkamer and My Pix both open this panel:
// pager, 10M previews, number, sale or price, gas, tier, iterations, and the
// same outbound links. The page supplies the list and the image URLs.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixViewer = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const COLLECTION = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  const UE_ASSET = `https://universaleverything.io/asset/${COLLECTION}/tokenId/`;
  const HUP_PROFILE = "https://hup.social/@minimalnl";
  const MAIL_TO = "mark.minimalnl@gmail.com";
  const STEPS = [
    { key: "1m", label: "1M" },
    { key: "2m", label: "2M" },
    { key: "5m", label: "5M" },
    { key: "10m", label: "10M" },
  ];
  const en = new Intl.NumberFormat("en-US");

  function formatCount(n) {
    return en.format(n ?? 0);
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

  function globals() {
    return typeof globalThis !== "undefined" ? globalThis : {};
  }

  function preferredIter(item) {
    const bulk = globals().RefinedPixBulk;
    const pick = bulk && bulk.bestPreviewKey;
    const key = pick ? pick(item && item.images) : "";
    return key || "10m";
  }

  function statusOf(item, host) {
    if (host && typeof host.status === "function") {
      const value = host.status(item);
      if (value) return value;
    }
    return item && item.status || "";
  }

  function listingOf(item, host) {
    if (!host || typeof host.listing !== "function") return null;
    return host.listing(item) || null;
  }

  function canListItem(item, listing, host) {
    if (host && typeof host.canList === "function") return !!host.canList(item);
    const mark = host && typeof host.isMark === "function" && host.isMark();
    return !!(mark && statusOf(item, host) === "mark" && item && item.tokenId && !listing);
  }

  // Which sale control and which links the Schatkamer panel draws.
  function decidePanel(item, listing, canList) {
    const status = item && item.status || "";
    let sale = "";
    if (listing) sale = "price";
    else if (status === "mark") sale = "for-sale";
    else if (status === "minted") sale = "minted";
    const links = [];
    if (status === "mark" || status === "minted" || (listing && item && item.tokenId)) {
      if (item && item.tokenId) links.push("ue");
      if (status === "mark") {
        links.push("hup");
        if (listing) links.push("email");
        else if (canList) links.push("list");
      }
    } else if (status === "free") {
      links.push("copy", "mint");
    }
    return { sale, links };
  }

  function tokenHref(tokenId) {
    return `${UE_ASSET}${tokenId}`;
  }

  function hupListHref(item) {
    return `https://hup.social/nfts/42/collection/${COLLECTION}/${String(item.tokenId).toLowerCase()}`;
  }

  function blockNumber(id) {
    const match = String(id || "").match(/(\d+)/);
    return match ? match[1].padStart(2, "0") : "";
  }

  function blockLabel(id) {
    const num = blockNumber(id);
    return num ? `Blok ${num}` : "Blok";
  }

  function mount(host) {
    host = host || {};
    const doc = typeof document !== "undefined" ? document : null;
    const els = doc ? {
      overlay: doc.getElementById("overlay"),
      close: doc.getElementById("dlg-close"),
      hero: doc.getElementById("dlg-hero"),
      heroImg: doc.getElementById("dlg-hero-img"),
      dlgIters: doc.getElementById("dlg-iters"),
      thumbs: doc.getElementById("dlg-thumbs"),
      fsOpen: doc.getElementById("dlg-fs"),
      prev: doc.getElementById("dlg-prev"),
      next: doc.getElementById("dlg-next"),
      pos: doc.getElementById("dlg-pos"),
      meta: doc.getElementById("dlg-meta"),
      fs: doc.getElementById("fs"),
      fsClose: doc.getElementById("fs-close"),
      fsImg: doc.getElementById("fs-img"),
      fsIters: doc.getElementById("fs-iters"),
    } : {};

    let index = -1;
    let currentKey = "";
    let iter = "10m";
    let lastFocus = null;
    let opened = false;

    function list() {
      const rows = typeof host.list === "function" ? host.list() : [];
      return Array.isArray(rows) ? rows : [];
    }

    function keyOf(item) {
      if (!item || typeof host.key !== "function") return "";
      const value = host.key(item);
      return value == null ? "" : String(value);
    }

    function imageOf(item, key) {
      if (typeof host.image !== "function") return "";
      return host.image(item, key) || "";
    }

    function copy(text) {
      if (typeof host.copy !== "function") return Promise.resolve(false);
      return host.copy(text);
    }

    function item() {
      const rows = list();
      if (host.follow === "key" && currentKey) {
        const found = rows.findIndex((row) => keyOf(row) === currentKey);
        if (found >= 0) index = found;
      }
      return rows[index] || null;
    }

    function mailBlockId(row) {
      if (typeof host.mailBlock === "function") return host.mailBlock(row) || "";
      return row && row.blockId || "";
    }

    function mailParts(row) {
      const id = mailBlockId(row);
      const num = blockNumber(id);
      const label = blockLabel(id);
      const subject = `Burnt Pix #${row.seed} (Blok ${num})`;
      let body = `Hi Mark,\n\nI would like to buy Burnt Pix seed ${row.seed} (${label}).\n\n`;
      if (row.tokenId) {
        body += `Token ID: ${row.tokenId}\n`;
        body += `Universal Everything: ${tokenHref(row.tokenId)}\n`;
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

    function closeMail() {
      if (!doc) return;
      const pop = doc.getElementById("mail-pop");
      if (pop) pop.remove();
      doc.querySelectorAll(".sale-btn[aria-expanded='true']").forEach((btn) => {
        btn.setAttribute("aria-expanded", "false");
      });
    }

    function placeMailPop(pop, anchor) {
      const rect = anchor.getBoundingClientRect();
      const pad = 8;
      pop.style.position = "fixed";
      const width = pop.offsetWidth;
      const height = pop.offsetHeight;
      let top = rect.bottom + pad;
      let left = rect.left;
      if (top + height > window.innerHeight - pad) top = rect.top - pad - height;
      if (left + width > window.innerWidth - pad) left = Math.max(pad, rect.right - width);
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      pop.style.top = `${top}px`;
      pop.style.left = `${left}px`;
    }

    function openMailPop(anchor, row, event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      const already = anchor.getAttribute("aria-expanded") === "true";
      closeMail();
      if (already) return;
      const parts = mailParts(row);
      const pop = doc.createElement("div");
      pop.id = "mail-pop";
      pop.className = "mail-pop";
      pop.setAttribute("role", "menu");

      const gmail = doc.createElement("a");
      gmail.href = parts.gmail;
      gmail.target = "_blank";
      gmail.rel = "noopener noreferrer";
      gmail.textContent = "Gmail ↗";
      gmail.setAttribute("role", "menuitem");
      gmail.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeMail();
      });

      const app = doc.createElement("a");
      app.href = parts.mailto;
      app.textContent = "Mail app ↗";
      app.setAttribute("role", "menuitem");
      app.addEventListener("click", (ev) => ev.stopPropagation());
      app.addEventListener("click", () => closeMail());

      const copyBtn = doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "Copy message";
      copyBtn.setAttribute("role", "menuitem");
      copyBtn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const ok = await copy(parts.copyText);
        if (ok) {
          copyBtn.textContent = "Copied";
          copyBtn.classList.add("done");
          setTimeout(() => closeMail(), 1500);
        }
      });

      pop.append(gmail, app, copyBtn);
      doc.body.appendChild(pop);
      anchor.setAttribute("aria-expanded", "true");
      placeMailPop(pop, anchor);
    }

    function stopClick(el) {
      el.addEventListener("click", (event) => event.stopPropagation());
      return el;
    }

    function saleButton(row, variant) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = variant === "meta" ? "sale-btn sale-btn-meta" : "badge mark sale-btn";
      btn.textContent = "For sale by Mark ↗";
      btn.title = "Email Mark about this pix";
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", (event) => openMailPop(btn, row, event));
      return btn;
    }

    function hupBuyLink(listing, variant) {
      const price = formatLyx(listing.price, listing.decimals, listing.symbol || "LYX");
      const link = doc.createElement("a");
      link.href = listing.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.className = variant === "meta" ? "hup-buy hup-buy-meta" : "hup-buy";
      link.textContent = variant === "meta" ? "Buy on Hup ↗" : `${price} · Hup ↗`;
      if (price) link.title = price;
      return stopClick(link);
    }

    function hupListLink(row) {
      const link = doc.createElement("a");
      link.href = hupListHref(row);
      link.target = "_blank";
      link.rel = "noopener";
      link.className = "hup-list";
      link.textContent = "List on Hup ↗";
      return stopClick(link);
    }

    function quietMailLink(row) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "hup-mail";
      btn.textContent = "Email Mark";
      btn.addEventListener("click", (event) => openMailPop(btn, row, event));
      return btn;
    }

    function fillImage(node, src, alt) {
      if (!node) return;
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

    function renderIterSwitch(box, selected) {
      if (!box) return;
      box.innerHTML = "";
      for (const step of STEPS) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.dataset.iter = step.key;
        btn.textContent = step.label;
        if (step.key === selected) btn.classList.add("on");
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          setIter(step.key);
        });
        box.appendChild(btn);
      }
    }

    function renderThumbs(row) {
      if (!els.thumbs) return;
      els.thumbs.innerHTML = "";
      for (const step of STEPS) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.dataset.iter = step.key;
        if (step.key === iter) btn.classList.add("on");
        const src = imageOf(row, step.key);
        if (src) {
          const img = doc.createElement("img");
          img.src = src;
          img.alt = step.label;
          btn.appendChild(img);
        } else {
          const ph = doc.createElement("div");
          ph.className = "ph";
          btn.appendChild(ph);
        }
        const cap = doc.createElement("span");
        cap.textContent = step.label;
        btn.appendChild(cap);
        btn.addEventListener("click", () => setIter(step.key));
        els.thumbs.appendChild(btn);
      }
    }

    function updatePreviewImages(row) {
      const src = imageOf(row, iter);
      const label = STEPS.find((step) => step.key === iter)?.label || "";
      const alt = src ? `${row.seed} bij ${label}` : "";
      fillImage(els.heroImg, src, alt);
      if (els.hero) els.hero.classList.toggle("empty", !src);
      fillImage(els.fsImg, src, alt);
      for (const box of [els.dlgIters, els.fsIters, els.thumbs]) {
        if (!box) continue;
        for (const btn of box.querySelectorAll("[data-iter]")) {
          btn.classList.toggle("on", btn.dataset.iter === iter);
        }
      }
    }

    function fillRefinedSlot(slot, iters) {
      if (!slot) return;
      slot.innerHTML = "";
      const bulk = globals().RefinedPixBulk;
      const badge = bulk && typeof bulk.refinedBadge === "function" ? bulk.refinedBadge(iters) : null;
      if (badge) slot.appendChild(badge);
    }

    function flashCopied(btn) {
      clearTimeout(btn._copyTimer);
      btn.classList.add("done");
      btn._copyTimer = setTimeout(() => btn.classList.remove("done"), 1500);
    }

    function renderMeta(row) {
      const detail = globals().RefinedPixDetail;
      if (!row || !els.meta || !detail) return;
      closeMail();
      const listing = listingOf(row, host);
      const view = Object.assign({}, row, { status: statusOf(row, host) });
      const choice = decidePanel(view, listing, canListItem(row, listing, host));
      const idRow = detail.renderIdentity(row, (value) => copy(value));
      const facts = detail.renderFacts(row);
      els.meta.innerHTML = "";
      els.meta.append(idRow, facts);

      if (choice.sale) {
        const saleRow = doc.createElement("div");
        saleRow.className = "meta-sale";
        if (choice.sale === "price") {
          const price = doc.createElement("span");
          price.className = "hup-price";
          price.textContent = formatLyx(listing.price, listing.decimals, listing.symbol || "LYX");
          saleRow.append(price, hupBuyLink(listing, "meta"));
        } else if (choice.sale === "for-sale") {
          saleRow.appendChild(saleButton(row, "meta"));
        } else {
          const mintedBadge = doc.createElement("div");
          mintedBadge.className = "badge minted";
          mintedBadge.textContent = "minted";
          saleRow.appendChild(mintedBadge);
        }
        const metaSlot = doc.createElement("span");
        metaSlot.className = "refined-slot";
        fillRefinedSlot(metaSlot, row.liveIters);
        saleRow.appendChild(metaSlot);
        els.meta.insertBefore(saleRow, facts);
      }

      if (choice.links.length) {
        const links = doc.createElement("div");
        links.className = "links";
        if (choice.links.includes("ue")) {
          const ue = doc.createElement("a");
          ue.href = tokenHref(row.tokenId);
          ue.target = "_blank";
          ue.rel = "noopener";
          ue.textContent = "Universal Everything ↗";
          links.appendChild(ue);
        }
        if (choice.links.includes("hup")) {
          const hup = doc.createElement("a");
          hup.href = HUP_PROFILE;
          hup.target = "_blank";
          hup.rel = "noopener";
          hup.textContent = "Hup ↗";
          links.appendChild(hup);
        }
        if (choice.links.includes("email")) links.appendChild(quietMailLink(row));
        if (choice.links.includes("list")) links.appendChild(hupListLink(row));
        if (choice.links.includes("copy")) {
          const copyBtn = doc.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "copy-seed";
          copyBtn.innerHTML = '<span class="copy-idle">Copy seed</span><span class="copy-done">Copied</span>';
          copyBtn.addEventListener("click", async () => {
            const ok = await copy(row.seed);
            if (ok) flashCopied(copyBtn);
          });
          links.appendChild(copyBtn);
        }
        if (choice.links.includes("mint") && typeof host.mintButton === "function") {
          links.appendChild(host.mintButton(row));
        }
        if (links.childNodes.length) els.meta.appendChild(links);
      }
    }

    function render() {
      const rows = list();
      if (host.follow === "key") {
        const found = rows.findIndex((row) => keyOf(row) === currentKey);
        if (found < 0) {
          if (opened) close();
          return;
        }
        index = found;
      }
      const row = rows[index];
      if (!row || !els.overlay) return;
      const total = rows.length;
      if (els.pos) els.pos.textContent = `${formatCount(index + 1)} / ${formatCount(total)}`;
      if (els.prev) els.prev.disabled = index <= 0;
      if (els.next) els.next.disabled = index >= total - 1;
      renderIterSwitch(els.dlgIters, iter);
      renderIterSwitch(els.fsIters, iter);
      renderThumbs(row);
      renderMeta(row);
      updatePreviewImages(row);
    }

    function setIter(key) {
      if (!STEPS.some((step) => step.key === key)) return;
      iter = key;
      const row = item();
      if (!row) return;
      updatePreviewImages(row);
    }

    function stepIter(delta) {
      const at = STEPS.findIndex((step) => step.key === iter);
      const next = at + delta;
      if (next < 0 || next >= STEPS.length) return;
      setIter(STEPS[next].key);
    }

    function fullscreen() {
      return !!(els.fs && !els.fs.hidden);
    }

    function openFullscreen() {
      const row = item();
      if (!row || !els.fs) return;
      renderIterSwitch(els.fsIters, iter);
      updatePreviewImages(row);
      els.fs.hidden = false;
      if (els.fsClose) els.fsClose.focus();
    }

    function closeFullscreen() {
      if (!els.fs || els.fs.hidden) return;
      els.fs.hidden = true;
    }

    function open(row) {
      if (!row || !els.overlay) return;
      const rows = list();
      let at = rows.findIndex((entry) => keyOf(entry) === keyOf(row));
      if (at < 0) {
        if (host.follow === "key") return;
        at = 0;
      }
      index = at;
      currentKey = keyOf(rows[at] || row);
      iter = preferredIter(rows[at] || row);
      lastFocus = doc.activeElement;
      opened = true;
      render();
      if (!opened || !els.overlay) return;
      els.overlay.hidden = false;
      doc.body.style.overflow = "hidden";
      if (els.close) els.close.focus();
    }

    function shift(delta) {
      const rows = list();
      const next = index + delta;
      if (next < 0 || next >= rows.length) return;
      index = next;
      currentKey = keyOf(rows[next]);
      iter = preferredIter(rows[next]);
      render();
    }

    function close() {
      closeMail();
      closeFullscreen();
      opened = false;
      index = -1;
      currentKey = "";
      if (!els.overlay || els.overlay.hidden) return;
      els.overlay.hidden = true;
      doc.body.style.overflow = "";
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
      lastFocus = null;
    }

    function sync() {
      if (opened) render();
    }

    function isOpen() {
      return opened && !!(els.overlay && !els.overlay.hidden);
    }

    if (doc && els.overlay) {
      if (els.close) els.close.addEventListener("click", close);
      els.overlay.addEventListener("click", (event) => {
        if (event.target === els.overlay) close();
      });
      if (els.hero) els.hero.addEventListener("click", openFullscreen);
      if (els.fsOpen) els.fsOpen.addEventListener("click", openFullscreen);
      if (els.prev) els.prev.addEventListener("click", () => shift(-1));
      if (els.next) els.next.addEventListener("click", () => shift(1));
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
      doc.addEventListener("click", (event) => {
        if (!event.target.closest("#mail-pop") && !event.target.closest(".sale-btn")) closeMail();
      });
      doc.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && doc.getElementById("mail-pop")) closeMail();
        if (!els.overlay || els.overlay.hidden) return;
        const fsOpenNow = fullscreen();
        if (event.key === "Escape") {
          if (fsOpenNow) closeFullscreen();
          else close();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (fsOpenNow) stepIter(-1);
          else shift(-1);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          if (fsOpenNow) stepIter(1);
          else shift(1);
          return;
        }
        if (fsOpenNow && ["1", "2", "3", "4"].includes(event.key)) {
          event.preventDefault();
          setIter(STEPS[Number(event.key) - 1].key);
        }
      });
      window.addEventListener("scroll", closeMail, { passive: true });
      window.addEventListener("resize", closeMail);
    }

    return {
      open,
      close,
      shift,
      render,
      sync,
      item,
      isOpen,
      fullscreen,
      setIter,
      stepIter,
      openFullscreen,
      closeFullscreen,
      closeMail,
      saleButton,
      hupBuyLink,
      hupListLink,
      quietMailLink,
    };
  }

  return { mount, formatLyx, preferredIter, decidePanel, tokenHref, hupListHref };
});
