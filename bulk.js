// Pure wallet, display and contract encoding helpers.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixBulk = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const BURNT_PIX = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  const HUP_TRADE = "0x4bad88a02d8a4926fe50f69a12a3e095e433cec0";
  const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
  const SEL = {
    tokenOwnerOf: "0x217b2270",
    tokenIdsOf: "0xa3b261f2",
    isOperatorFor: "0x2a3654a4",
    authorizeOperator: "0x86a10ddd",
    transferBatch: "0x7e87632c",
    list: "0x42932a06",
    cancelListing: "0x305a67a8",
    getListing: "0x107a274a",
    executeBatch: "0x31858452",
    supportsInterface: "0x01ffc9a7",
    image: "0xf3ccaac0",
  };
  const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
  const REFINED_LEVELS = ["1M", "2M", "3M", "4M", "7M", "10M", "20M", "42M", "100M", "250M", "500M", "1B", "Other"];
  const TIER_RANK = { "1M": 1, "2M": 2, "3M": 3, "4M": 4, "7M": 5, "10M": 6, "20M": 7, "42M": 8, "100M": 9, "250M": 10, "500M": 11, "1B": 12 };
  const BLOCKED = ["media.refinedpix.com", "hup.refinedpix.com"];
  const DEFAULT_MEDIA = "https://media.refinedpix.com";
  const TOKEN_ID = /^0x[0-9a-f]{64}$/;
  const VAULT = "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";

  const isAddr = (value) => typeof value === "string" && ADDR_RE.test(value);

  function word(value) {
    const n = BigInt(value);
    if (n < 0n) throw new Error("Negative value");
    const hex = n.toString(16);
    if (hex.length > 64) throw new Error("Value does not fit in a word");
    return hex.padStart(64, "0");
  }

  function addrWord(address) {
    const hex = String(address || "").replace(/^0x/i, "").toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(hex)) throw new Error("Invalid address");
    return hex.padStart(64, "0");
  }

  function encodeTokenIdsOf(owner) {
    return SEL.tokenIdsOf + addrWord(owner);
  }

  function bytes32Word(value) {
    const hex = String(value || "").replace(/^0x/i, "").toLowerCase();
    if (!/^[0-9a-f]{1,64}$/.test(hex)) throw new Error("Invalid token id");
    return hex.padStart(64, "0");
  }

  function cleanBytes(data) {
    const hex = String(data == null ? "0x" : data).replace(/^0x/i, "").toLowerCase();
    if (hex.length % 2 || !/^[0-9a-f]*$/.test(hex)) throw new Error("Invalid bytes");
    return hex;
  }

  function encodeBytes(data) {
    const hex = cleanBytes(data);
    const len = hex.length / 2;
    const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");
    return word(len) + padded;
  }

  function encodeWordArray(words) {
    return word(words.length) + words.join("");
  }

  function encodeBytesArray(datas) {
    const bodies = datas.map((data) => encodeBytes(data));
    let cursor = datas.length * 32;
    let head = "";
    let tail = "";
    for (const body of bodies) {
      head += word(cursor);
      tail += body;
      cursor += body.length / 2;
    }
    return word(datas.length) + head + tail;
  }

  function encodeDynamicTuple(parts) {
    let cursor = parts.length * 32;
    let head = "";
    let tail = "";
    for (const part of parts) {
      head += word(cursor);
      tail += part;
      cursor += part.length / 2;
    }
    return head + tail;
  }

  function withSelector(selector, body) {
    return selector + body;
  }

  function encodeTokenOwnerOf(tokenId) {
    return withSelector(SEL.tokenOwnerOf, bytes32Word(tokenId));
  }

  function encodeIsOperatorFor(operator, tokenId) {
    return withSelector(SEL.isOperatorFor, addrWord(operator) + bytes32Word(tokenId));
  }

  function encodeAuthorizeOperator(operator, tokenId, data) {
    const tail = encodeBytes(data == null ? "0x" : data);
    const head = addrWord(operator) + bytes32Word(tokenId) + word(96);
    return withSelector(SEL.authorizeOperator, head + tail);
  }

  function encodeCancelListing(listingId) {
    return withSelector(SEL.cancelListing, word(listingId));
  }

  function encodeGetListing(listingId) {
    return withSelector(SEL.getListing, word(listingId));
  }

  function encodeList(opts) {
    const price = BigInt(opts.price);
    const bps = BigInt(opts.referralBps || 0);
    if (price <= 0n) throw new Error("Enter a price above 0.");
    if (bps < 0n || bps > 5000n) throw new Error("Referral bps cannot exceed 5000.");
    return withSelector(SEL.list, [
      addrWord(opts.seller),
      addrWord(opts.collection || BURNT_PIX),
      bytes32Word(opts.tokenId),
      word(opts.isLsp8 === false ? 0 : 1),
      addrWord(opts.token == null ? ZERO_ADDRESS : opts.token),
      word(opts.isTokenLsp7 ? 1 : 0),
      word(price),
      word(bps),
    ].join(""));
  }

  function encodeTransferBatch(opts) {
    const from = opts.from || [];
    const to = opts.to || [];
    const tokenIds = opts.tokenIds || [];
    const force = opts.force || [];
    const data = opts.data || [];
    const n = tokenIds.length;
    if (from.length !== n || to.length !== n || force.length !== n || data.length !== n) {
      throw new Error("Batch length mismatch");
    }
    if (!n) throw new Error("Nothing to send.");
    const parts = [
      encodeWordArray(from.map(addrWord)),
      encodeWordArray(to.map(addrWord)),
      encodeWordArray(tokenIds.map(bytes32Word)),
      encodeWordArray(force.map((flag) => word(flag ? 1 : 0))),
      encodeBytesArray(data),
    ];
    return withSelector(SEL.transferBatch, encodeDynamicTuple(parts));
  }

  function encodeExecuteBatch(opts) {
    const operationsType = opts.operationsType || [];
    const targets = opts.targets || [];
    const values = opts.values || [];
    const datas = opts.datas || [];
    const n = datas.length;
    if (operationsType.length !== n || targets.length !== n || values.length !== n) {
      throw new Error("Batch length mismatch");
    }
    if (!n) throw new Error("Nothing to send.");
    const parts = [
      encodeWordArray(operationsType.map((op) => word(op))),
      encodeWordArray(targets.map(addrWord)),
      encodeWordArray(values.map((value) => word(value))),
      encodeBytesArray(datas),
    ];
    return withSelector(SEL.executeBatch, encodeDynamicTuple(parts));
  }

  function encodeSupportsInterface(interfaceId) {
    const hex = String(interfaceId || "").replace(/^0x/i, "").toLowerCase();
    if (!/^[0-9a-f]{8}$/.test(hex)) throw new Error("Invalid interface id");
    return SEL.supportsInterface + hex.padEnd(64, "0");
  }

  function decodeListing(raw) {
    const words = hexWords(raw);
    if (words.length < 10) return null;
    const addr = (value) => {
      const address = "0x" + value.slice(24);
      return BigInt(address) === 0n ? ZERO_ADDRESS : address;
    };
    try {
      return {
        seller: addr(words[0]),
        collection: addr(words[1]),
        tokenId: "0x" + words[2],
        isLsp8: BigInt("0x" + words[3]) !== 0n,
        token: addr(words[4]),
        isTokenLsp7: BigInt("0x" + words[5]) !== 0n,
        price: BigInt("0x" + words[6]),
        referralBps: BigInt("0x" + words[7]),
        listedAt: BigInt("0x" + words[8]),
        status: Number(BigInt("0x" + words[9])),
      };
    } catch {
      return null;
    }
  }

  function hexWords(raw) {
    const hex = String(raw || "").replace(/^0x/i, "").toLowerCase();
    const out = [];
    for (let i = 0; i + 64 <= hex.length; i += 64) out.push(hex.slice(i, i + 64));
    return out;
  }

  function decodeBytes32Array(raw) {
    const words = hexWords(raw);
    if (!words.length) return [];
    let offset = 0;
    try { offset = Number(BigInt("0x" + words[0]) / 32n); } catch { return []; }
    if (!Number.isFinite(offset) || offset < 0 || offset >= words.length) return [];
    let len = 0;
    try { len = Number(BigInt("0x" + words[offset])); } catch { return []; }
    const ids = [];
    for (let i = 0; i < len; i++) {
      const wordHex = words[offset + 1 + i];
      if (!wordHex) break;
      ids.push("0x" + wordHex);
    }
    return ids;
  }

  function decodeAbiString(raw) {
    const hex = String(raw || "").replace(/^0x/i, "");
    if (hex.length < 128) return "";
    const len = parseInt(hex.slice(64, 128), 16) || 0;
    if (!Number.isFinite(len) || len < 0) return "";
    const body = hex.slice(128, 128 + len * 2);
    const bytes = Uint8Array.from((body.match(/../g) || []), (pair) => parseInt(pair, 16));
    return new TextDecoder().decode(bytes);
  }

  function blockedHost(hostname) {
    const host = String(hostname || "").toLowerCase().replace(/\.+$/, "");
    return BLOCKED.some((name) => host === name || host.endsWith("." + name));
  }

  function isLocalHost(hostname) {
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
  }

  function mediaBase(search) {
    const raw = new URLSearchParams(search || "").get("media");
    if (raw == null || raw === "") return DEFAULT_MEDIA;
    try {
      const url = new URL(raw, "https://refinedpix.com/");
      if (url.username || url.password || url.search || url.hash) return DEFAULT_MEDIA;
      if (url.protocol === "https:" && (url.hostname === "media.refinedpix.com" || isLocalHost(url.hostname))) {
        return url.href.replace(/\/$/, "");
      }
      if (url.protocol === "http:" && isLocalHost(url.hostname)) return url.href.replace(/\/$/, "");
      return DEFAULT_MEDIA;
    } catch {
      return DEFAULT_MEDIA;
    }
  }

  function galleryPreviewUrl(base, tokenId) {
    const id = String(tokenId || "").toLowerCase();
    if (!TOKEN_ID.test(id)) return "";
    const root = String(base || DEFAULT_MEDIA).replace(/\/$/, "");
    return `${root}/gallery/${id}.webp`;
  }

  function galleryIndexUrl(base) {
    return String(base || DEFAULT_MEDIA).replace(/\/$/, "") + "/gallery/index.json";
  }

  function collectionPreviewUrl(base, tokenId) {
    const id = String(tokenId || "").toLowerCase();
    if (!TOKEN_ID.test(id)) return "";
    const root = String(base || DEFAULT_MEDIA).replace(/\/$/, "");
    return `${root}/all/${id}.webp`;
  }

  function collectionIndexUrl(base) {
    return String(base || DEFAULT_MEDIA).replace(/\/$/, "") + "/all/index.json";
  }

  // Chain image() text, or an IPFS / https URL that is not the removed archive.
  // An SVG is returned as-is so the page can turn it into a local preview.
  function safePreview(text) {
    const value = String(text || "").trim();
    if (!value) return "";
    if (/media\.refinedpix\.com|hup\.refinedpix\.com/i.test(value)) return "";
    if (/^data:image\/(?:png|jpeg|gif|webp|bmp|svg\+xml)[;,]/i.test(value)) {
      return /[\u0000\r\n]/.test(value) ? "" : value;
    }
    if (/^ipfs:\/\//i.test(value)) {
      let path = value.slice("ipfs://".length);
      if (/^ipfs\//i.test(path)) path = path.slice(5);
      path = path.replace(/^\/+/, "");
      if (!path || path.includes("..") || /[\s#<>"'\\]/.test(path)) return "";
      return "https://ipfs.io/ipfs/" + path;
    }
    if (/^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value);
        if (url.username || url.password) return "";
        if (blockedHost(url.hostname)) return "";
        if (url.protocol !== "https:" && url.protocol !== "http:") return "";
        return url.href;
      } catch {
        return "";
      }
    }
    if (value.startsWith("<svg") || value.startsWith("<?xml")) return value;
    return "";
  }

  function tokenKey(id) {
    return String(id || "").toLowerCase();
  }

  function tokenTie(a, b) {
    return tokenKey(a && a.tokenId).localeCompare(tokenKey(b && b.tokenId));
  }

  function readCount(value) {
    if (typeof value === "boolean" || value == null || value === "") return null;
    if (typeof value === "bigint") {
      if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      return Number(value);
    }
    if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
    if (typeof value === "string") {
      const text = value.trim();
      if (!/^\d+(\.\d+)?$/.test(text)) return null;
      const n = Number(text);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }
    return null;
  }

  function liveCount(item) {
    if (!item || item.liveIters == null || item.liveIters === "") return null;
    return readCount(item.liveIters);
  }

  function pixNumber(item) {
    const seed = item && item.seed != null ? String(item.seed).trim() : "";
    if (!/^\d+$/.test(seed)) return null;
    try { return BigInt(seed); } catch { return null; }
  }

  function shortAddress(address) {
    const text = String(address || "");
    if (text.length < 10) return text;
    return `${text.slice(0, 6)}…${text.slice(-4)}`;
  }

  // The visible number is the seed, with no hash mark. Copy uses the same text.
  function pixCaption(item) {
    const n = pixNumber(item);
    const addr = String((item && (item.fractal || item.tokenId)) || "");
    if (n != null) return { text: n.toString(), copy: n.toString(), title: addr };
    if (item && item.seedPending) return { text: "…", copy: "", title: addr };
    return { text: shortAddress(addr), copy: addr, title: addr };
  }

  function tierRank(n) {
    if (n == null) return -1;
    const tier = refinedTier(n);
    if (tier && TIER_RANK[tier]) return TIER_RANK[tier];
    const v = Number(n);
    if (Number.isFinite(v) && v > 0) return 0;
    return -1;
  }

  function sortWalletPix(items, mode) {
    const copy = (items || []).slice();
    if (mode === "gas") return copy.sort((a,b) => (a.gasPerIter || Infinity) - (b.gasPerIter || Infinity) || Number(a.seed) - Number(b.seed));
    if (mode === "num-asc" || mode === "num-desc") {
      const dir = mode === "num-desc" ? -1 : 1;
      copy.sort((a, b) => {
        const x = pixNumber(a);
        const y = pixNumber(b);
        if (x == null && y == null) return tokenTie(a, b);
        if (x == null) return 1;
        if (y == null) return -1;
        if (x !== y) return x < y ? -dir : dir;
        return tokenTie(a, b);
      });
      return copy;
    }
    copy.sort((a, b) => {
      const ia = liveCount(a);
      const ib = liveCount(b);
      if (ia == null && ib == null) return tokenTie(a, b);
      if (ia == null) return 1;
      if (ib == null) return -1;
      const rank = tierRank(ib) - tierRank(ia);
      if (rank) return rank;
      if (ib !== ia) return ib > ia ? 1 : -1;
      return tokenTie(a, b);
    });
    return copy;
  }

  function refinedLevel(n) {
    const v = readCount(n);
    if (v == null || v <= 0) return null;
    return refinedTier(v) || "Other";
  }

  function passesRefinedLevel(item, enabled) {
    const n = liveCount(item);
    if (n == null || n <= 0) return false;
    const level = refinedLevel(n);
    if (!level) return false;
    if (!enabled) return true;
    if (typeof enabled.has === "function") return enabled.has(level);
    return !!enabled[level];
  }

  function refinedLevelsAllOn(enabled) {
    if (!enabled) return true;
    if (typeof enabled.has === "function") return REFINED_LEVELS.every((level) => enabled.has(level));
    return REFINED_LEVELS.every((level) => !!enabled[level]);
  }

  function nextAllRefinedLevels(enabled) {
    return refinedLevelsAllOn(enabled) ? [] : REFINED_LEVELS.slice();
  }

  function isRefinedPix(item) {
    const n = liveCount(item);
    return n != null && n > 0;
  }

  function filterWalletPix(items, mode) {
    const list = items || [];
    if (mode === "refined") return list.filter(isRefinedPix);
    if (mode === "untouched") return list.filter((item) => liveCount(item) === 0);
    return list.slice();
  }

  // Untouched has no refined ordering. A stored "Refined first" falls back to Number ↑.
  function walletSortForView(view, sort) {
    const untouched = view === "untouched";
    if (sort === "gas" || sort === "num-asc" || sort === "num-desc") return sort;
    if (!untouched && sort === "refined") return "refined";
    return untouched ? "num-asc" : "refined";
  }

  function refinedTier(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    if (v >= 1_000_000_000) return "1B";
    if (v >= 500_000_000) return "500M";
    if (v >= 250_000_000) return "250M";
    if (v >= 100_000_000) return "100M";
    if (v >= 42_000_000) return "42M";
    if (v >= 20_000_000) return "20M";
    if (v >= 10_000_000) return "10M";
    if (v >= 7_000_000) return "7M";
    if (v >= 4_000_000) return "4M";
    if (v >= 3_000_000) return "3M";
    if (v >= 2_000_000) return "2M";
    if (v >= 1_000_000) return "1M";
    return null;
  }

  function refinedMark(n) {
    const v = readCount(n);
    if (v == null || v <= 0) return null;
    const tier = refinedTier(v);
    if (tier) return { label: tier, rank: tier.toLowerCase(), quiet: false };
    return null;
  }

  function refinedBadge(iters) {
    const mark = refinedMark(iters);
    if (!mark || typeof document === "undefined" || !document.createElement) return null;
    const el = document.createElement("span");
    el.className = `refined refined-${mark.rank}${mark.quiet ? " is-quiet" : ""}`;
    const count = readCount(iters);
    el.title = `${new Intl.NumberFormat("en-US").format(count == null ? 0 : count)} iterations`;
    const swatch = document.createElement("i");
    swatch.className = "refined-swatch";
    swatch.setAttribute("aria-hidden", "true");
    el.append(swatch, document.createTextNode(mark.label));
    return el;
  }

  function vaultKey(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function isVaultItem(item) {
    if (!item || typeof item !== "object") return false;
    if (item.vault === true) return true;
    const wallet = vaultKey(item.wallet);
    if (wallet === VAULT.toLowerCase() || wallet === "ledger") return true;
    const source = vaultKey(item.source);
    return source === "1f63" || source === "vault" || source === "ledger";
  }

  function vaultMark(item, doc) {
    if (!isVaultItem(item)) return null;
    const documentLike = doc || (typeof document !== "undefined" ? document : null);
    if (!documentLike || typeof documentLike.createElement !== "function") return null;
    const el = documentLike.createElement("span");
    el.className = "vault-mark";
    el.textContent = "Vault";
    el.title = "In the Vault";
    if (typeof el.setAttribute === "function") el.setAttribute("aria-label", "Vault");
    return el;
  }

  function tierCount(label) {
    const key = String(label || "").trim().toLowerCase();
    if (key === "1m") return 1_000_000;
    if (key === "2m") return 2_000_000;
    if (key === "3m") return 3_000_000;
    if (key === "4m") return 4_000_000;
    if (key === "7m") return 7_000_000;
    if (key === "10m") return 10_000_000;
    if (key === "20m") return 20_000_000;
    if (key === "42m") return 42_000_000;
    if (key === "100m") return 100_000_000;
    if (key === "250m") return 250_000_000;
    if (key === "500m") return 500_000_000;
    if (key === "1b") return 1_000_000_000;
    return null;
  }

  function kindFromCount(n) {
    if (n === 0) return { kind: "unrefined", iterations: 0 };
    if (refinedTier(n)) return { kind: "refined", iterations: n };
    return { kind: "partial", iterations: n };
  }

  function indexIteration(item) {
    for (const key of ["iters", "iterations", "currentIterations"]) {
      if (item[key] == null || item[key] === "") continue;
      const n = readCount(item[key]);
      return n == null ? null : { iterations: n };
    }
    const refined = item.refined;
    if (refined == null || refined === "" || refined === false) return null;
    if (refined === true) return { refined: true };
    if (typeof refined === "string" && /^true$/i.test(refined.trim())) return { refined: true };
    if (typeof refined === "string" && /^false$/i.test(refined.trim())) return null;
    const fromTier = tierCount(refined);
    if (fromTier != null) return { iterations: fromTier };
    const n = readCount(refined);
    return n == null ? null : { iterations: n };
  }

  function refinementOf(item) {
    if (!item || typeof item !== "object") return { kind: "unknown", iterations: null };
    if (item.liveIters != null && item.liveIters !== "") {
      const n = readCount(item.liveIters);
      return n == null ? { kind: "unknown", iterations: null } : kindFromCount(n);
    }
    const hint = indexIteration(item);
    if (!hint) return { kind: "unknown", iterations: null };
    if (hint.iterations == null) {
      return hint.refined ? { kind: "refined", iterations: null } : { kind: "unknown", iterations: null };
    }
    return kindFromCount(hint.iterations);
  }

  function isMintedItem(item) {
    return !!(item && item.tokenId && item.status !== "free");
  }

  function pickUnrefined(items, opts) {
    const isMinted = (opts && opts.isMinted) || isMintedItem;
    const isListed = (opts && opts.isListed) || (() => false);
    const picked = [];
    const skipped = { unminted: 0, listed: 0, refined: 0, partial: 0, unknown: 0 };
    for (const item of items || []) {
      if (!isMinted(item)) {
        skipped.unminted += 1;
        continue;
      }
      if (isListed(item)) {
        skipped.listed += 1;
        continue;
      }
      const info = refinementOf(item);
      if (info.kind === "unrefined") picked.push(item);
      else if (info.kind === "refined") skipped.refined += 1;
      else if (info.kind === "partial") skipped.partial += 1;
      else skipped.unknown += 1;
    }
    return { picked, skipped };
  }

  return {
    BURNT_PIX, VAULT, HUP_TRADE, ZERO_ADDRESS, encodeList, encodeExecuteBatch, encodeTransferBatch,
    encodeGetListing, encodeCancelListing, encodeIsOperatorFor, encodeAuthorizeOperator,
    encodeTokenOwnerOf, encodeSupportsInterface, decodeListing,
    SEL,
    ADDR_RE,
    REFINED_LEVELS,
    isAddr,
    word,
    encodeTokenIdsOf,
    decodeBytes32Array,
    decodeAbiString,
    safePreview,
    blockedHost,
    mediaBase,
    galleryPreviewUrl,
    galleryIndexUrl,
    collectionPreviewUrl,
    collectionIndexUrl,
    tokenKey,
    readCount,
    liveCount,
    pixNumber,
    pixCaption,
    sortWalletPix,
    refinedLevel,
    passesRefinedLevel,
    refinedLevelsAllOn,
    nextAllRefinedLevels,
    isRefinedPix,
    filterWalletPix,
    walletSortForView,
    refinedTier,
    refinedMark,
    refinedBadge,
    isVaultItem,
    vaultMark,
    refinementOf,
    pickUnrefined,
  };
});
