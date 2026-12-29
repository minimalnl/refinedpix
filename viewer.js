// Shared on-chain and simulated preview viewer.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixViewer = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const COLLECTION = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  const STEPS = [
    { key: "1m", label: "1M" },
    { key: "2m", label: "2M" },
    { key: "4m", label: "4M" },
    { key: "7m", label: "7M" },
    { key: "10m", label: "10M" },
  ];
  const en = new Intl.NumberFormat("en-US");

  function formatCount(n) {
    return en.format(n ?? 0);
  }

  function tokenHref(tokenId) {
    return `https://universaleverything.io/asset/${COLLECTION}/tokenId/${tokenId}`;
  }

  // Owned pix link out to the token. Free-seed mint and copy actions are gone.
  function viewerLinks(item) {
    if (item && item.tokenId) return ["ue"];
    return [];
  }

  function mount(host) {
    host = host || {};
    const doc = typeof document !== "undefined" ? document : null;
    const els = doc ? {
      overlay: doc.getElementById("overlay"),
      close: doc.getElementById("dlg-close"),
      hero: doc.getElementById("dlg-hero"),
      heroImg: doc.getElementById("dlg-hero-img"),
      note: doc.getElementById("dlg-note"),
      bar: doc.getElementById("dlg-bar"),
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
    let iter = "";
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

    function configuredSteps(row) {
      if (typeof host.steps === "function") {
        const steps = host.steps(row);
        return Array.isArray(steps) ? steps : [];
      }
      if (Array.isArray(host.steps) && host.steps.length) return host.steps;
      return STEPS;
    }

    function stepSources(row) {
      const found = [];
      for (const step of configuredSteps(row)) {
        const src = imageOf(row, step.key);
        if (src) found.push({ key: step.key, label: step.label, src });
      }
      if (host.includeChain !== false) {
        const current = imageOf(row);
        if (current || host.keepCurrent) found.unshift({key:"",label: host.chainLabel || "On-chain",src:current || ""});
      }
      return found;
    }

    function heroOf(row) {
      const steps = stepSources(row);
      if (steps.length) {
        return steps.find((step) => step.key === iter) || steps[steps.length - 1];
      }
      const src = imageOf(row) || "";
      return src ? { key: "", label: "", src } : null;
    }

    function fillImage(node, src, alt) {
      if (!node) return;
      node.onerror = null;
      if (!src) {
        node.removeAttribute("src");
        node.alt = "";
        node.hidden = true;
        return;
      }
      node.hidden = false;
      node.alt = alt || "";
      node.onerror = () => {
        if(host.failed && isOpen()) host.failed(item(), src);
        node.onerror = null;
        node.removeAttribute("src");
        node.hidden = true;
      };
      if (node.getAttribute("src") !== src) node.src = src;
    }

    function renderSteps(row) {
      const steps = stepSources(row);
      const show = steps.length > 1;
      if (els.dlgIters) els.dlgIters.hidden = !show;
      if (els.thumbs) els.thumbs.hidden = true;
      if (els.fsIters) els.fsIters.hidden = !show;
      if (els.bar) els.bar.hidden = false;
      if (!show) {
        if (els.dlgIters) els.dlgIters.replaceChildren();
        if (els.thumbs) els.thumbs.replaceChildren();
        if (els.fsIters) els.fsIters.replaceChildren();
        return steps;
      }
      const paint = (box) => {
        if (!box) return;
        box.replaceChildren();
        for (const step of steps) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.dataset.iter = step.key;
          btn.textContent = step.label;
          btn.setAttribute("aria-pressed", String(step.key === iter));
          if (step.key === iter) btn.classList.add("on");
          btn.addEventListener("click", (event) => {
            event.stopPropagation();
            setIter(step.key);
          });
          box.append(btn);
        }
      };
      paint(els.dlgIters);
      paint(els.fsIters);
      return steps;
    }

    function renderMeta(row) {
      if (!row || !els.meta) return;
      if (typeof host.renderMeta === "function") {
        host.renderMeta(els.meta, row, (value) => copy(value));
        return;
      }
      const detail = typeof globalThis !== "undefined" ? globalThis.RefinedPixDetail : null;
      if (!detail) return;
      const idRow = detail.renderIdentity(row, (value) => copy(value));
      const facts = detail.renderFacts(row);
      els.meta.replaceChildren(idRow, facts);
      const links = viewerLinks(row);
      if (!links.length) return;
      const box = doc.createElement("div");
      box.className = "links";
      if (links.includes("ue")) {
        const ue = doc.createElement("a");
        ue.href = tokenHref(row.tokenId);
        ue.target = "_blank";
        ue.rel = "noopener";
        ue.textContent = "Universal Everything ↗";
        box.append(ue);
      }
      if (host.links) host.links(box,row);
      els.meta.append(box);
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
      if (host.ensure) host.ensure(row);
      const steps = renderSteps(row);
      if (steps.length && !steps.some((step) => step.key === iter)) iter = steps[steps.length - 1].key;
      const hero = heroOf(row);
      const alt = hero && hero.label ? `${row.seed || "Pix"} at ${hero.label}` : (row.seed || "Pix");
      fillImage(els.heroImg, hero && hero.src, alt);
      fillImage(els.fsImg, hero && hero.src, alt);
      if (els.hero) els.hero.classList.toggle("empty", !(hero && hero.src));
      els.fsOpen.hidden = !(hero && hero.src);
      els.note.hidden = !!hero && !hero.key && !!hero.src;
      els.note.textContent = typeof host.previewNote === "function"
        ? host.previewNote(row, hero)
        : hero?.key ? "Preview" : row.imageStatus || "No preview available";
      if (hero?.key) {
        const pill = doc.createElement("span");
        pill.className="sim";
        pill.textContent="Preview";
        els.fsIters.prepend(pill);
        els.fsIters.hidden=false;
      }
      renderMeta(row);
    }

    function currentIter() {
      return iter;
    }

    function setIter(key) {
      const row = item();
      if (!row || !stepSources(row).some((step) => step.key === key)) return;
      iter = key;
      render();
    }

    function stepIter(delta) {
      const row = item();
      const steps = row ? stepSources(row) : [];
      const at = steps.findIndex((step) => step.key === iter);
      const next = at + delta;
      if (next < 0 || next >= steps.length) return;
      setIter(steps[next].key);
    }

    function fullscreen() {
      return !!(els.fs && !els.fs.hidden);
    }

    function openFullscreen() {
      const row = item();
      if (!row || !els.fs || !heroOf(row)) return;
      els.fs.hidden = false;
      render();
      if (els.fsClose) els.fsClose.focus();
    }

    function closeFullscreen() {
      if (!els.fs || els.fs.hidden) return;
      els.fs.hidden = true;
    }

    function rowStart(steps) {
      return steps.find(s=>s.key===host.preferred?.())?.key ?? steps[0]?.key ?? "";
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
      const steps = stepSources(rows[at] || row);
      iter = rowStart(steps);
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
      const steps = stepSources(rows[next]);
      iter = rowStart(steps);
      render();
    }

    function close() {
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
      doc.addEventListener("keydown", (event) => {
        if (!els.overlay || els.overlay.hidden) return;
        const typing = event.target && /^(input|textarea|select)$/i.test(event.target.tagName || "");
        if (typing) return;
        const fsOpenNow = fullscreen();
        if (event.key === "Escape") {
          if (fsOpenNow) closeFullscreen();
          else close();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (fsOpenNow && stepSources(item()).length > 1) stepIter(-1);
          else shift(-1);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          if (fsOpenNow && stepSources(item()).length > 1) stepIter(1);
          else shift(1);
          return;
        }
        if ((event.key === "[" || event.key === "]") && stepSources(item()).length > 1) {
          event.preventDefault();
          stepIter(event.key === "]" ? 1 : -1);
        }
      });
    }

    return { open, close, shift, render, sync, item, isOpen, fullscreen, iter: currentIter, setIter, openFullscreen, closeFullscreen };
  }

  return { mount, tokenHref, viewerLinks, STEPS };
});
