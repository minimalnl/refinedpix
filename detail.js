// Shared pieces of the viewer: the number, then the on-chain iteration count.
// The number copies without a hash mark.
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
    if (seed) {
      let text = seed;
      try { text = BigInt(seed).toString(); } catch {}
      return { text, copy: text };
    }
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
    const iterLi = document.createElement("li");
    iterLi.className = "fact-iters";
    iterLi.append(document.createTextNode("on-chain iterations  "));
    const live = item ? item.liveIters : null;
    try {
      const api = globalThis.RefinedPixBulk;
      const badge = api && typeof api.refinedBadge === "function" ? api.refinedBadge(live) : null;
      if (badge) iterLi.append(badge, document.createTextNode("  "));
    } catch {}
    const iterVal = document.createElement("strong");
    if (live != null && live !== "") iterVal.textContent = en.format(Number(live));
    else iterVal.textContent = "—";
    iterLi.append(iterVal);
    facts.append(iterLi);
    if (item?.gasPerIter) {
      const gas = document.createElement("li");
      gas.textContent = (item.estimated ? "Estimated at 1M · " : "") + en.format(item.gasPerIter) + " gas / iter";
      facts.append(gas);
    }
    return facts;
  }

  return { fractalOf, shortFractal, renderIdentity, renderFacts, formatIters };
});
