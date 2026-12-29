(() => {
  const Blocks = window.RefinedPixBlocks;
  const C = window.RefinedPixChain;
  const V = window.RefinedPixViewer;
  if (!Blocks || !C) return;

  const $ = (id) => document.getElementById(id);
  const requested = Blocks.wantsCatalog(location.search, location.hash);
  const media = Blocks.mediaBase(location.search);
  const selected = new Set(readSelection());
  const cache = new Map();

  let index = null;
  let groupKey = "";
  let blockId = "";
  let depth = Blocks.DEFAULT_DEPTH;
  const cardDepths = new Map();
  let sort = "num-asc";
  let limit = Blocks.PAGE_SIZE;
  let items = [];
  let visible = [];
  let loading = false;
  let viewer = null;
  let revision = 0;
  let galleryLookup = Blocks.normalizeGalleryLookup(null);
  let galleryWait = null;
  const liveBySeed = new Map();

  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function readSelection() {
    try {
      const raw = JSON.parse(sessionStorage.getItem("refinedpix.blocks.selection") || "[]");
      return Array.isArray(raw) ? raw.map(String).filter((seed) => /^\d+$/.test(seed)) : [];
    } catch {
      return [];
    }
  }

  function saveSelection() {
    try {
      sessionStorage.setItem("refinedpix.blocks.selection", JSON.stringify([...selected]));
    } catch {}
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function flash(btn, text) {
    const original = btn.textContent;
    btn.textContent = (await copy(text)) ? "Copied" : "Copy failed";
    setTimeout(() => { btn.textContent = original; }, 1200);
  }

  function note(text) {
    const el = $("note");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
  }

  function setNavVisible(account) {
    const link = $("blocks-nav");
    if (!link) return;
    const show = Blocks.catalogVisible(account);
    link.hidden = !show;
    if (show) {
      const url = new URL(location.href);
      url.searchParams.set("view", "blocks");
      url.hash = "";
      link.href = url.pathname + url.search;
    }
  }

  function hideWalletChrome() {
    for (const id of ["controls", "sources", "share", "gate", "manage-pix", "actions", "transactions", "retry"]) {
      const el = $(id);
      if (el) el.hidden = true;
    }
    $("title").hidden = false;
    $("title").textContent = "Blocks";
    const previewNote = $("catalog-preview-note");
    if (previewNote) previewNote.hidden = false;
    $("home")?.removeAttribute("aria-current");
    $("collection")?.removeAttribute("aria-current");
    $("mine")?.removeAttribute("aria-current");
    $("blocks-nav")?.setAttribute("aria-current", "page");
    document.body.classList.add("catalog-page");
  }

  function depthOf(item) {
    return Blocks.resolveDepth(item && cardDepths.get(String(item.seed)), depth);
  }

  function imageOf(item, stage) {
    const depthKey = stage || depthOf(item);
    return Blocks.previewUrl(media, blockId, item.seed, depthKey);
  }

  function currentGroup() {
    return Blocks.groups100(index?.blocks || []).find((group) => group.key === groupKey) || null;
  }

  function currentBlock() {
    return (index?.blocks || []).find((block) => block.id === blockId) || null;
  }

  function renderNav() {
    const top = $("block-groups");
    const sub = $("block-subs");
    if (!top || !sub || !index) return;
    const groups = Blocks.groups100(index.blocks);
    if (!groups.length) {
      top.replaceChildren();
      sub.replaceChildren();
      top.hidden = true;
      sub.hidden = true;
      return;
    }
    if (!groups.some((group) => group.key === groupKey)) groupKey = groups[0].key;
    top.hidden = false;
    top.replaceChildren(...groups.map((group) => {
      const btn = node("button", group.key === groupKey ? "on" : "", group.label);
      btn.type = "button";
      btn.dataset.group = group.key;
      btn.append(node("span", "hint", `${group.count} seeds`));
      btn.onclick = () => selectGroup(group.key);
      return btn;
    }));
    const group = currentGroup();
    const blocks = group ? Blocks.subBlocks(index.blocks, group.key) : [];
    if (!blocks.some((block) => block.id === blockId)) blockId = blocks[0]?.id || "";
    sub.hidden = !blocks.length;
    sub.replaceChildren(...blocks.map((block) => {
      const btn = node("button", block.id === blockId ? "on" : "", block.label);
      btn.type = "button";
      btn.dataset.block = block.id;
      const hint = node("span", "hint", `${block.count} seeds`);
      btn.append(hint);
      btn.onclick = () => selectBlock(block.id);
      return btn;
    }));
  }

  function renderDepths() {
    const box = $("catalog-depths");
    if (!box) return;
    const depths = index?.depths?.length ? index.depths : Blocks.DEPTHS;
    box.replaceChildren(...depths.map((stage) => {
      const btn = node("button", stage === depth ? "on" : "", stage);
      btn.type = "button";
      btn.dataset.depth = stage;
      btn.onclick = () => {
        depth = stage;
        cardDepths.clear();
        render();
        if (viewer?.isOpen()) viewer.setIter(depth);
        else viewer?.sync();
      };
      return btn;
    }));
  }

  function paintSelection() {
    const bar = $("catalog-select");
    if (!bar) return;
    const count = selected.size;
    bar.hidden = !count;
    $("catalog-selected").textContent = count === 1 ? "1 seed selected" : `${count} seeds selected`;
    $("catalog-clear").disabled = !count;
    $("catalog-copy").disabled = !count;
    $("catalog-request").disabled = !count;
    document.body.classList.toggle("has-catalog-select", count > 0);
  }

  function rememberLive(rows) {
    for (const item of rows || []) {
      if (item && item.seed) liveBySeed.set(String(item.seed), item);
    }
  }

  function liveItems(rows) {
    const live = Blocks.applyGalleryLiveAll(rows, galleryLookup);
    rememberLive(live);
    return live;
  }

  function listingItems(seeds) {
    return Blocks.listingSeeds(seeds).map((seed) => liveBySeed.get(seed) || { seed, iter: 0 });
  }

  function requestListing(seeds) {
    const href = Blocks.listingMailto(listingItems(seeds));
    if (!href) return;
    window.location.href = href;
  }

  async function loadGalleryLive() {
    if (galleryWait) return galleryWait;
    galleryWait = fetch(Blocks.galleryIndexUrl(media))
      .then((response) => {
        if (!response.ok) throw new Error("Gallery unavailable");
        return response.json();
      })
      .then((data) => {
        galleryLookup = Blocks.normalizeGalleryLookup(data);
        return galleryLookup;
      })
      .catch(() => {
        galleryLookup = Blocks.normalizeGalleryLookup(null);
        return galleryLookup;
      });
    return galleryWait;
  }

  function paintCardPreview(article, item) {
    const stage = depthOf(item);
    const thumb = article.querySelector(".thumb");
    const open = article.querySelector(".pix-art");
    if (!thumb || !open) return;
    thumb.classList.remove("empty");
    let img = open.querySelector("img");
    if (!img) {
      img = node("img");
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      open.append(img);
    }
    const src = imageOf(item, stage);
    img.onerror = () => {
      img.remove();
      thumb.classList.add("empty");
    };
    if (img.getAttribute("src") !== src) img.src = src;
    const stats = article.querySelector(".pix-stats");
    if (stats) stats.textContent = Blocks.formatMetrics(item, stage) || "—";
    for (const btn of article.querySelectorAll(".catalog-card-depths button")) {
      const on = btn.dataset.depth === stage;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  function cardDepthRow(article, item) {
    const depths = index?.depths?.length ? index.depths : Blocks.DEPTHS;
    const row = node("div", "catalog-card-depths");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Preview depth");
    for (const stage of depths) {
      const btn = node("button", "", stage);
      btn.type = "button";
      btn.dataset.depth = stage;
      btn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        cardDepths.set(String(item.seed), stage);
        paintCardPreview(article, item);
        if (viewer?.isOpen() && viewer.item()?.seed === item.seed) viewer.setIter(stage);
      };
      row.append(btn);
    }
    return row;
  }

  function card(item) {
    const article = node("article", "card catalog-card");
    article.dataset.seed = item.seed;
    if (selected.has(item.seed)) article.classList.add("is-selected");
    const thumb = node("div", "thumb");
    const open = node("button", "pix-art");
    open.type = "button";
    open.setAttribute("aria-label", "Open " + item.seed);
    open.onclick = () => viewer.open(item);
    const pick = node("input", "pick");
    pick.type = "checkbox";
    pick.checked = selected.has(item.seed);
    pick.setAttribute("aria-label", "Select " + item.seed);
    pick.onchange = () => {
      if (pick.checked) selected.add(item.seed);
      else selected.delete(item.seed);
      saveSelection();
      article.classList.toggle("is-selected", pick.checked);
      paintSelection();
    };
    thumb.append(open, pick);
    const cap = node("div", "cap");
    const line = node("div", "number-line");
    const marks = node("div", "number-marks");
    const seedBtn = node("button", "pix-id", item.seed);
    seedBtn.type = "button";
    seedBtn.setAttribute("aria-label", "Copy " + item.seed);
    seedBtn.onclick = () => flash(seedBtn, item.seed);
    marks.append(seedBtn);
    const vault = window.RefinedPixBulk && window.RefinedPixBulk.vaultMark(item);
    if (vault) marks.append(vault);
    line.append(marks);
    const iters = node("div", "pix-iters" + (Blocks.itemIter(item) > 0 ? "" : " is-zero"), Blocks.formatIterCard(item));
    const efficiency = node("div", "pix-stats");
    const links = node("div", "links");
    const ask = node("button", "quiet catalog-ask", "Request listing");
    ask.type = "button";
    ask.onclick = () => requestListing([item]);
    links.append(ask);
    cap.append(line, iters, efficiency, links);
    article.append(thumb, cardDepthRow(article, item), cap);
    paintCardPreview(article, item);
    return article;
  }

  function render() {
    if (!index) return;
    renderNav();
    renderDepths();
    const sorted = Blocks.sortItems(items, sort, depth);
    visible = sorted;
    const shown = sorted.slice(0, limit);
    $("grid").replaceChildren(...shown.map(card));
    $("more").hidden = limit >= sorted.length;
    $("empty").hidden = !!sorted.length;
    $("empty").textContent = loading ? "Loading block…" : "No seeds in this block.";
    const block = currentBlock();
    const group = currentGroup();
    $("summary").textContent = block
      ? `${block.label} · ${block.count} seeds · ${depth}`
      : group ? group.label : "";
    $("info").textContent = index.updatedAt ? "Catalog · " + index.updatedAt : "Catalog";
    $("catalog-controls").hidden = false;
    $("block-groups").hidden = false;
    paintSelection();
    viewer?.sync();
  }

  async function loadBlock(id) {
    const block = (index?.blocks || []).find((row) => row.id === id);
    if (!block) {
      items = [];
      render();
      return;
    }
    const gen = ++revision;
    if (cache.has(id)) {
      items = liveItems(cache.get(id));
      loading = false;
      render();
      return;
    }
    loading = true;
    items = [];
    note("Loading block…");
    render();
    try {
      const url = Blocks.blockFileUrl(media, block.file);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Block unavailable");
      const data = Blocks.normalizeBlockData(await response.json(), block);
      if (gen !== revision) return;
      cache.set(id, data.items);
      items = liveItems(data.items);
      note("");
    } catch {
      if (gen !== revision) return;
      items = [];
      note("Could not load this block. Try again.");
    }
    loading = false;
    render();
  }

  function selectGroup(key) {
    groupKey = key;
    const blocks = Blocks.subBlocks(index.blocks, key);
    blockId = blocks[0]?.id || "";
    limit = Blocks.PAGE_SIZE;
    cardDepths.clear();
    loadBlock(blockId);
  }

  function selectBlock(id) {
    blockId = id;
    limit = Blocks.PAGE_SIZE;
    cardDepths.clear();
    loadBlock(id);
  }

  function renderMeta(box, item, copyFn) {
    const detail = window.RefinedPixDetail;
    const idRow = detail ? detail.renderIdentity(item, copyFn) : node("div", "detail-id");
    if (!detail) {
      const seedBtn = node("button", "seed", item.seed);
      seedBtn.type = "button";
      seedBtn.id = "dlg-seed";
      seedBtn.onclick = async () => { await copyFn(item.seed); };
      idRow.append(seedBtn);
    }
    const vault = window.RefinedPixBulk && window.RefinedPixBulk.vaultMark(item);
    if (vault) idRow.append(vault);
    const facts = node("ul", "facts");
    const iterLi = node("li", "fact-iters catalog-iters" + (Blocks.itemIter(item) > 0 ? "" : " is-zero"));
    iterLi.textContent = `On-chain · ${Blocks.formatIterExact(item)}`;
    facts.append(iterLi);
    const stage = Blocks.resolveDepth(viewer && typeof viewer.iter === "function" ? viewer.iter() : "", depthOf(item));
    const previewLi = node("li", "gold catalog-preview");
    previewLi.textContent = Blocks.previewFactLine(item, stage);
    facts.append(previewLi);
    const links = node("div", "links");
    const ask = node("button", "quiet catalog-ask", "Request listing");
    ask.type = "button";
    ask.onclick = () => requestListing([item]);
    links.append(ask);
    box.replaceChildren(idRow, facts, links);
  }

  function mountViewer() {
    viewer = V.mount({
      list: () => visible,
      key: (item) => item.seed,
      follow: "key",
      copy,
      image: imageOf,
      preferred: () => {
        const current = viewer && viewer.item();
        return current ? depthOf(current) : depth;
      },
      includeChain: false,
      steps: () => (index?.depths || Blocks.DEPTHS).map((stage) => ({ key: stage, label: stage })),
      previewNote: (_item, hero) => hero?.label ? "Preview" : "No preview",
      renderMeta,
    });
  }

  async function loadIndex() {
    hideWalletChrome();
    note("Loading catalog…");
    $("grid").replaceChildren();
    $("empty").hidden = true;
    try {
      const galleryReady = loadGalleryLive();
      const response = await fetch(Blocks.indexUrl(media));
      if (!response.ok) throw new Error("Index unavailable");
      index = Blocks.normalizeIndex(await response.json());
      depth = index.defaultDepth || Blocks.DEFAULT_DEPTH;
      const groups = Blocks.groups100(index.blocks);
      groupKey = groups[0]?.key || "";
      blockId = groups[0]?.blocks[0]?.id || "";
      mountViewer();
      $("catalog-sort").value = sort;
      note("");
      await galleryReady;
      await loadBlock(blockId);
    } catch {
      note("Could not load the block catalog. Try again.");
      $("empty").hidden = false;
      $("empty").textContent = "Catalog unavailable.";
    }
  }

  function bindCatalog() {
    $("more").onclick = () => {
      limit += Blocks.PAGE_SIZE;
      render();
    };
    $("catalog-sort").onchange = () => {
      sort = $("catalog-sort").value;
      render();
    };
    $("catalog-clear").onclick = () => {
      selected.clear();
      saveSelection();
      render();
    };
    $("catalog-copy").onclick = () => flash($("catalog-copy"), Blocks.listingSeeds([...selected]).join("\n"));
    $("catalog-request").onclick = () => requestListing(listingItems([...selected]));
  }

  async function boot() {
    C.onChange((snapshot) => {
      setNavVisible(snapshot.account);
      if (requested && document.body.classList.contains("catalog-page") && !Blocks.isPreviewWallet(snapshot.account)) {
        location.replace(Blocks.walletHref(location));
      }
    });
    setNavVisible(C.getSnapshot().account);

    if (requested) bindCatalog();
    if (!requested) {
      if (!C.getSnapshot().account) {
        try { await C.init(); } catch {}
        setNavVisible(C.getSnapshot().account);
      }
      return;
    }

    try { await C.init(); } catch {}
    const account = C.getSnapshot().account;
    setNavVisible(account);
    if (!Blocks.isPreviewWallet(account)) {
      location.replace(Blocks.walletHref(location));
      return;
    }
    await loadIndex();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
