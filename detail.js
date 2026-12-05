// Shared pieces of the refinement viewer: the number, then gas, tier, and
// on-chain iterations. Schatkamer adds the sale button and links around this.
// My Pix and Listed use the same block. Gas is the archive row's gasPerIter.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixDetail = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const en = new Intl.NumberFormat("en-US");

  function fractalOf(item) {
    const given = String(item && item.fractal || "").trim();
    if (/^0x[0-9a-fA-F]{40}$/i.test(given)) return "0x" + given.slice(2).toLowerCase();
    const hex = String(item && item.tokenId || "").replace(/^0x/i, "");
    if (!/^[0-9a-fA-F]{40,64}$/.test(hex)) return "";
    return "0x" + hex.slice(-40).toLowerCase();
  }

  // 0x834a35d9…38e691dc → 0x834a…e691dc
  function shortFractal(address) {
    const fractal = fractalOf({ fractal: address });
    if (!fractal) return "";
    const hex = fractal.slice(2);
    return `0x${hex.slice(0, 4)}…${hex.slice(-6)}`;
  }

  function flash(btn, label, restore, quiet) {
    btn.textContent = label;
    btn.classList.toggle("is-copied", !!quiet);
    btn.classList.toggle("done", !quiet);
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = restore;
      btn.classList.remove("is-copied", "done");
    }, 1500);
  }

  function caption(item) {
    try {
      const api = globalThis.RefinedPixBulk;
      if (api && typeof api.pixCaption === "function") return api.pixCaption(item);
    } catch {}
    const seed = item && item.seed != null && /^\d+$/.test(String(item.seed).trim()) ? String(item.seed).trim() : "";
    if (seed) return { text: seed, copy: seed };
    return { text: "—", copy: "" };
  }

  function renderIdentity(item, copy) {
    const row = document.createElement("div");
    row.className = "detail-id";
    const seedBtn = document.createElement("button");
    seedBtn.type = "button";
    seedBtn.className = "seed";
    seedBtn.id = "dlg-seed";
    const cap = caption(item);
    seedBtn.textContent = cap.text || "—";
    seedBtn.setAttribute("aria-label", cap.copy && cap.text !== "…" ? "Copy number" : "Number");
    if (cap.copy) {
      seedBtn.addEventListener("click", async () => {
        if (await copy(cap.copy)) flash(seedBtn, "Copied", cap.text, false);
      });
    }
    row.append(seedBtn);
    return row;
  }

  function addFact(list, label, value) {
    const li = document.createElement("li");
    li.append(document.createTextNode(`${label}  `));
    const strong = document.createElement("strong");
    strong.textContent = value;
    li.append(strong);
    list.append(li);
  }

  function formatIters(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v === 0) return "0";
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(2)}K`;
    return en.format(v);
  }

  function renderFacts(item) {
    const facts = document.createElement("ul");
    facts.className = "facts";
    const gas = item && item.gasPerIter != null && item.gasPerIter !== "" ? Number(item.gasPerIter) : null;
    addFact(facts, "gas / iter", gas == null || !Number.isFinite(gas) ? "—" : en.format(gas));
    addFact(facts, "tier", (item && item.tier) || "—");

    const iterLi = document.createElement("li");
    iterLi.className = "fact-iters";
    iterLi.append(document.createTextNode("on-chain iterations  "));
    const live = item ? item.liveIters : null;
    const badge = rootBadge(live);
    if (badge) iterLi.append(badge, document.createTextNode("  "));
    const iterVal = document.createElement("strong");
    if (live != null && live !== "") iterVal.textContent = en.format(Number(live));
    else if (item && item.currentIterations != null && item.currentIterations !== "") iterVal.textContent = formatIters(item.currentIterations);
    else iterVal.textContent = "—";
    iterLi.append(iterVal);
    facts.append(iterLi);
    return facts;
  }

  function rootBadge(live) {
    try {
      const api = globalThis.RefinedPixBulk;
      if (api && typeof api.refinedBadge === "function") return api.refinedBadge(live);
    } catch {}
    return null;
  }

  return { fractalOf, shortFractal, renderIdentity, renderFacts };
});
