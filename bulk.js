// Pure calldata helpers for owner bulk actions.
// Listing, price updates, delists, and transfers are encoded here so tests can
// check them without a wallet. The page sends the bytes only through the
// connected provider.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixBulk = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const BURNT_PIX = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  const HUP_TRADE = "0x4bad88a02d8a4926fe50f69a12a3e095e433cec0";
  const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
  const LIST_CHUNK = 10;
  const SEND_CHUNK = 25;
  // Operations inside one Universal Profile executeBatch, not listings.
  // authorizeOperator + list stay in the same batch, so a pair is never split.
  const PRICE_OPS = 12;
  // IHupTrade.ListingStatus. Active is 1: live listing 1825 returns 1, an empty id returns 0.
  const LISTING_ACTIVE = 1;
  // HupTrade.MAX_REFERRAL_BPS. 100 bps = 1%, so 5000 is 50%.
  const MAX_REFERRAL_BPS = 5000;
  const SEL = {
    tokenOwnerOf: "0x217b2270",
    tokenIdsOf: "0xa3b261f2",
    isOperatorFor: "0x2a3654a4",
    authorizeOperator: "0x86a10ddd",
    transferBatch: "0x7e87632c",
    list: "0x42932a06",
    updateListing: "0xa95ee876",
    cancelListing: "0x305a67a8",
    getListing: "0x107a274a",
    image: "0xf3ccaac0",
    executeBatch: "0x31858452",
    supportsInterface: "0x01ffc9a7",
  };
  const EXECUTE_BATCH_SELECTOR = "31858452";
  const LSP0_INTERFACE_IDS = ["3e89ad98", "24871b3d"];
  const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
  const ERRORS = {
    "0x7c214f04": "NotOperator()",
    "0x59dc379f": "NotTokenOwner()",
    "0xe9682279": "InvalidReferralBps()",
    "0x233067ae": "InvalidReferral()",
    "0x5b271ea2": "LSP8NotTokenOwner()",
    "0x08c379a0": "Error",
    "0x4e487b71": "Panic",
    "0xf292052a": "NoPermissionsSet",
    "0xad65f3bb": "DuplicateListing",
  };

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

  function encodeTokenIdsOf(owner) {
    return withSelector(SEL.tokenIdsOf, addrWord(owner));
  }

  function encodeIsOperatorFor(operator, tokenId) {
    return withSelector(SEL.isOperatorFor, addrWord(operator) + bytes32Word(tokenId));
  }

  function encodeAuthorizeOperator(operator, tokenId, data) {
    const tail = encodeBytes(data == null ? "0x" : data);
    const head = addrWord(operator) + bytes32Word(tokenId) + word(96);
    return withSelector(SEL.authorizeOperator, head + tail);
  }

  function encodeUpdateListing(opts) {
    const price = BigInt(opts.price);
    const bps = BigInt(opts.referralBps || 0);
    if (price <= 0n) throw new Error("Enter a price above 0.");
    if (bps < 0n || bps > 5000n) throw new Error("Referral bps cannot exceed 5000.");
    return withSelector(SEL.updateListing, [
      word(opts.listingId),
      addrWord(opts.token == null ? ZERO_ADDRESS : opts.token),
      word(opts.isTokenLsp7 ? 1 : 0),
      word(price),
      word(bps),
    ].join(""));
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
    if (price < 0n) throw new Error("Enter a price above 0.");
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
    return SEL.supportsInterface + hex.padStart(64, "0");
  }

  function decodeAddress(raw) {
    if (!raw || raw === "0x") return null;
    const hex = String(raw).replace(/^0x/i, "");
    if (hex.length < 40) return null;
    const address = "0x" + hex.slice(-40).toLowerCase();
    if (!isAddr(address) || BigInt(address) === 0n) return null;
    return address;
  }

  function decodeBool(raw) {
    try { return BigInt(raw || "0x0") !== 0n; } catch { return false; }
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

  function parseLyxInput(input) {
    const text = String(input == null ? "" : input).trim();
    if (text === "") return { empty: true };
    try {
      return { wei: lyxToWei(text) };
    } catch (error) {
      return { error: error.message || "Enter a price in LYX." };
    }
  }

  // Percent the seller types (0–50, up to 2 decimal places) → basis points.
  // Two decimal places convert as Math.round(pct * 100), done in integers so
  // 1.15% is 115 and 3.55% is 355, then capped at MAX_REFERRAL_BPS.
  function parseRefPercent(input) {
    const text = String(input == null ? "" : input).trim().replace(/%$/, "").trim();
    if (text === "") return { bps: 0n };
    if (!/^(?:\d+\.\d{1,2}|\d+|\.\d{1,2})$/.test(text)) {
      return { error: "Enter a referral from 0 to 50%." };
    }
    const [wholeRaw, frac = ""] = text.split(".");
    const whole = wholeRaw === "" ? "0" : wholeRaw;
    if (whole.length > 4) return { error: "Enter a referral from 0 to 50%." };
    const pct = Number(`${Number(whole)}.${frac}`);
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
      return { error: "Enter a referral from 0 to 50%." };
    }
    const padded = (frac + "00").slice(0, 2);
    let bps = BigInt(whole) * 100n + BigInt(padded || "0");
    if (bps > BigInt(MAX_REFERRAL_BPS)) bps = BigInt(MAX_REFERRAL_BPS);
    if (bps < 0n) bps = 0n;
    return { bps };
  }

  function percentToBps(input) {
    const parsed = parseRefPercent(input);
    if (parsed.error) throw new Error(parsed.error);
    return parsed.bps;
  }

  function formatRefPercent(bps) {
    const n = BigInt(bps);
    if (n < 0n || n > BigInt(MAX_REFERRAL_BPS)) throw new Error("Enter a referral from 0 to 50%.");
    const whole = n / 100n;
    const frac = (n % 100n).toString().padStart(2, "0").replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac}` : whole.toString();
  }

  function listingReferralBps(item) {
    if (!item || !item.listing || item.listing.referralBps == null || item.listing.referralBps === "") return null;
    try { return BigInt(item.listing.referralBps); } catch { return null; }
  }

  function priceReferralLabel(info) {
    const pricePart = !info.listed
      ? `New · ${info.toText} LYX`
      : info.priceChanged
        ? `${info.fromText} → ${info.toText} LYX`
        : `${info.toText} LYX`;
    if (!info.referralChanged) return pricePart;
    const to = formatRefPercent(info.toBps);
    if (info.fromBps != null && info.fromBps !== 0n) {
      const refPart = `ref ${formatRefPercent(info.fromBps)}% → ${to}%`;
      if (info.listed && !info.priceChanged) return refPart;
      return `${pricePart} · ${refPart}`;
    }
    if (info.listed && !info.priceChanged) return `${info.toText} LYX · ${to}% ref`;
    return `${pricePart} · ${to}% ref`;
  }

  function draftChange(item, edit) {
    if (!item || !edit || !item.tokenId) return null;
    const id = tokenKey(item.tokenId);
    const base = { id, tokenId: item.tokenId, seed: item.seed };
    if (edit.delist || (edit.text != null && String(edit.text).trim() === "" && item.listing)) {
      if (!item.listing) return null;
      return { ...base, kind: "cancel", listingId: item.listing.listingId, label: "Delist" };
    }
    const parsed = parseLyxInput(edit.text);
    const touched = !!edit.refTouched;
    const ref = edit.ref == null ? null : parseRefPercent(edit.ref);
    const refError = ref && ref.error ? ref.error : "";
    if (parsed.empty) {
      if (touched && refError) return { ...base, kind: "invalid", label: refError, invalidField: "ref" };
      return null;
    }
    if (parsed.error && refError) return { ...base, kind: "invalid", label: parsed.error, invalidField: "both" };
    if (parsed.error) return { ...base, kind: "invalid", label: parsed.error, invalidField: "price" };
    if (refError && (touched || !item.listing)) {
      return { ...base, kind: "invalid", label: refError, invalidField: "ref" };
    }
    if (item.listing) {
      const current = BigInt(item.listing.price);
      const currentBps = listingReferralBps(item);
      let nextBps = currentBps == null ? 0n : currentBps;
      let referralChanged = false;
      if (touched && ref) {
        nextBps = ref.bps;
        referralChanged = currentBps == null || nextBps !== currentBps;
      }
      const priceChanged = parsed.wei !== current;
      if (!priceChanged && !referralChanged) return null;
      const fromText = formatLyxAmount(current);
      const toText = formatLyxAmount(parsed.wei);
      return {
        ...base,
        kind: "update",
        listingId: item.listing.listingId,
        wei: parsed.wei,
        referralBps: nextBps,
        referralChanged,
        priceChanged,
        label: priceReferralLabel({
          listed: true,
          priceChanged,
          fromText,
          toText,
          fromBps: currentBps,
          toBps: nextBps,
          referralChanged,
        }),
      };
    }
    const nextBps = ref ? ref.bps : 0n;
    const referralChanged = nextBps !== 0n;
    return {
      ...base,
      kind: "list",
      wei: parsed.wei,
      referralBps: nextBps,
      referralChanged,
      priceChanged: true,
      label: priceReferralLabel({
        listed: false,
        priceChanged: true,
        fromText: "",
        toText: formatLyxAmount(parsed.wei),
        fromBps: 0n,
        toBps: nextBps,
        referralChanged,
      }),
    };
  }

  function isReferralOnly(row) {
    return !!(row && row.kind === "update" && row.referralChanged && row.priceChanged === false);
  }

  function describePending(changes) {
    const rows = changes || [];
    const real = rows.filter((row) => row && (row.kind === "update" || row.kind === "list" || row.kind === "cancel"));
    const invalid = rows.filter((row) => row && row.kind === "invalid").length;
    const referrals = real.filter(isReferralOnly).length;
    const updates = real.filter((row) => row.kind === "update" && !isReferralOnly(row)).length;
    const lists = real.filter((row) => row.kind === "list").length;
    const cancels = real.filter((row) => row.kind === "cancel").length;
    const parts = [];
    if (updates) parts.push(`${updates} price update${updates === 1 ? "" : "s"}`);
    if (referrals) parts.push(`${referrals} referral update${referrals === 1 ? "" : "s"}`);
    if (lists) parts.push(`${lists} new listing${lists === 1 ? "" : "s"}`);
    if (cancels) parts.push(`${cancels} delist${cancels === 1 ? "" : "s"}`);
    const count = real.length;
    const text = count ? `${count} ${count === 1 ? "change" : "changes"} pending: ${parts.join(", ")}` : "";
    return { count, invalid, updates, referrals, lists, cancels, text };
  }

  const REFINED_LEVELS = ["1M", "2M", "3M", "4M", "7M", "10M"];
  const TIER_RANK = { "1M": 1, "2M": 2, "3M": 3, "4M": 4, "7M": 5, "10M": 6 };

  function tierRank(n) {
    if (n == null) return -1;
    const tier = refinedTier(n);
    if (tier && TIER_RANK[tier]) return TIER_RANK[tier];
    const v = Number(n);
    if (Number.isFinite(v) && v > 0) return 0;
    return -1;
  }

  function tokenTie(a, b) {
    return tokenKey(a && a.tokenId).localeCompare(tokenKey(b && b.tokenId));
  }

  // View membership uses the chain read only. An index hint is not a count.
  function liveCount(item) {
    if (!item || item.liveIters == null || item.liveIters === "") return null;
    return readCount(item.liveIters);
  }

  function pixNumber(item) {
    const seed = item && item.seed != null ? String(item.seed).trim() : "";
    if (!/^\d+$/.test(seed)) return null;
    try { return BigInt(seed); } catch { return null; }
  }

  function formatHuntLine(item) {
    const gas = readCount(item && item.gasPerIter);
    if (gas == null) return "—";
    return `${new Intl.NumberFormat("en-US").format(Math.round(gas))} gas/iter`;
  }

  function gasPerIterFromEstimates(high, low, steps) {
    try {
      const hi = BigInt(high);
      const lo = BigInt(low);
      const n = BigInt(steps == null ? 1000 : steps);
      if (n <= 1n || hi <= lo) return null;
      const per = (hi - lo) / (n - 1n);
      if (per <= 0n || per > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      return Number(per);
    } catch {
      return null;
    }
  }

  function pixCaption(item) {
    const n = pixNumber(item);
    const addr = String((item && (item.fractal || item.tokenId)) || "");
    if (n != null) return { text: n.toString(), copy: n.toString(), title: addr };
    if (item && item.seedPending) return { text: "…", copy: "", title: addr };
    return { text: shortAddress(addr), copy: addr, title: addr };
  }

  function sortWalletPix(items, mode) {
    const copy = (items || []).slice();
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
    if (mode === "gas") {
      copy.sort((a, b) => {
        const x = readCount(a && a.gasPerIter);
        const y = readCount(b && b.gasPerIter);
        if (x == null && y == null) return tokenTie(a, b);
        if (x == null) return 1;
        if (y == null) return -1;
        if (x !== y) return x < y ? -1 : 1;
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

  function passesRefinedLevel(item, enabled) {
    const n = liveCount(item);
    if (n == null || n <= 0) return false;
    const tier = refinedTier(n);
    if (!tier) return true;
    if (!enabled) return true;
    if (typeof enabled.has === "function") return enabled.has(tier);
    return !!enabled[tier];
  }

  function filterWalletPix(items, mode) {
    const list = items || [];
    if (mode === "refined") return list.filter((item) => {
      const n = liveCount(item);
      return n != null && n > 0;
    });
    if (mode === "untouched") return list.filter((item) => liveCount(item) === 0);
    if (mode === "listed") return list.filter((item) => !!(item && item.listing));
    if (mode === "unlisted") return list.filter((item) => !(item && item.listing));
    return list.slice();
  }

  // Untouched has no refined ordering. A stored "Refined first" falls back to Number ↑.
  function walletSortForView(view, sort) {
    const untouched = view === "untouched";
    if (sort === "num-asc" || sort === "num-desc" || sort === "gas") return sort;
    if (!untouched && sort === "refined") return "refined";
    return untouched ? "num-asc" : "refined";
  }

  function previewKeysFor(iters) {
    const n = Number(iters) || 0;
    if (n >= 7_000_000) return ["10m", "5m", "2m", "1m"];
    if (n >= 4_000_000) return ["5m", "10m", "2m", "1m"];
    if (n >= 2_000_000) return ["2m", "5m", "1m", "10m"];
    return ["1m", "2m", "5m", "10m"];
  }

  // The viewer opens on 10M, then the next archive file that exists.
  function bestPreviewKey(images) {
    if (!images || typeof images !== "object") return "";
    for (const key of ["10m", "5m", "2m", "1m"]) {
      const rel = images[key];
      if (typeof rel !== "string" || !rel || rel.includes("..") || rel.startsWith("/") || !/^[\w./-]+$/.test(rel)) continue;
      return key;
    }
    return "";
  }

  function priceStepLabel(kind, index, total) {
    const noun = kind === "update" ? "Updating price" : kind === "cancel" ? "Delisting" : "Listing";
    return `${noun} ${index} of ${total}…`;
  }

  function isEmptyCode(code) {
    const hex = String(code || "").toLowerCase();
    return hex === "" || hex === "0x" || /^0x0+$/.test(hex);
  }

  function eip1167Implementation(code) {
    const hex = String(code || "").replace(/^0x/i, "").toLowerCase();
    if (hex.length !== 90) return null;
    if (!hex.startsWith("363d3d373d3d3d363d73")) return null;
    if (!hex.endsWith("5af43d82803e903d91602b57fd5bf3")) return null;
    return "0x" + hex.slice(20, 60);
  }

  function codeHasSelector(code, selector) {
    const needle = String(selector || "").replace(/^0x/i, "").toLowerCase();
    return String(code || "").toLowerCase().includes(needle);
  }

  function lyxToWei(input) {
    const text = String(input == null ? "" : input).trim();
    if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Enter a price in LYX.");
    const [whole, frac = ""] = text.split(".");
    if (frac.length > 18) throw new Error("Price supports up to 18 decimals.");
    const wei = BigInt(whole) * (10n ** 18n) + BigInt((frac || "0").padEnd(18, "0"));
    if (wei <= 0n) throw new Error("Enter a price above 0.");
    return wei;
  }

  function formatLyxAmount(wei) {
    const scale = 10n ** 18n;
    const raw = BigInt(wei);
    const whole = raw / scale;
    const frac = (raw % scale).toString().padStart(18, "0").replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac}` : whole.toString();
  }

  function parseBps(input) {
    const text = String(input == null ? "" : input).trim();
    if (text === "") return 0n;
    if (!/^\d+$/.test(text)) throw new Error("Referral bps must be a whole number.");
    const n = BigInt(text);
    if (n > 5000n) throw new Error("Referral bps cannot exceed 5000.");
    return n;
  }

  function parseRecipient(value, sender) {
    const text = String(value == null ? "" : value).trim();
    if (!ADDR_RE.test(text)) throw new Error("Enter a recipient address (0x…).");
    if (BigInt(text) === 0n) throw new Error("Recipient cannot be the zero address.");
    if (sender && isAddr(sender) && text.toLowerCase() === sender.toLowerCase()) {
      throw new Error("Recipient is the connected wallet.");
    }
    return text;
  }

  function shortAddress(address) {
    const text = String(address || "");
    if (text.length < 10) return text;
    return `${text.slice(0, 6)}…${text.slice(-4)}`;
  }

  function listSummary(count, priceText) {
    return `List ${count} Burnt Pix on Hup at ${priceText} LYX each`;
  }

  function sendSummary(count, address) {
    return `Send ${count} Burnt Pix to ${shortAddress(address)}`;
  }

  function chunk(list, size) {
    const step = Math.max(1, Number(size) || 1);
    const out = [];
    for (let i = 0; i < list.length; i += step) out.push(list.slice(i, i + step));
    return out;
  }

  function tokenKey(id) {
    return String(id || "").toLowerCase();
  }

  // Decimal seed, without leading zeros. "000311614" and 311614 are one pix.
  function canonSeed(value) {
    const text = String(value == null ? "" : value).trim();
    if (!/^\d+$/.test(text)) return "";
    try { return BigInt(text).toString(); } catch { return ""; }
  }

  // Token ids are bytes32. An address-shaped id is the same token, padded.
  function canonTokenId(value) {
    const hex = String(value || "").trim().replace(/^0x/i, "").toLowerCase();
    if (!hex || !/^[0-9a-f]+$/.test(hex) || hex.length > 64 || /^0+$/.test(hex)) return "";
    return "0x" + hex.padStart(64, "0");
  }

  function safeBlockId(value) {
    const id = String(value || "");
    if (!id || !/^[\w.-]+$/.test(id)) return "";
    return id;
  }

  // One archive row, as the Schatkamer stores it. gasPerIter is copied, not recomputed.
  function archiveRecord(row, blockId) {
    const images = row && row.images && typeof row.images === "object" ? row.images : null;
    const gas = row && row.gasPerIter != null && row.gasPerIter !== "" ? row.gasPerIter : null;
    return {
      seed: canonSeed(row && row.seed),
      tokenId: canonTokenId(row && row.tokenId),
      blockId: safeBlockId(blockId),
      images,
      gasPerIter: gas,
      tier: row && row.tier ? String(row.tier) : "",
      coverage: row && row.coverage != null && row.coverage !== "" ? row.coverage : null,
      fullAt: row && row.fullAt ? String(row.fullAt) : "",
    };
  }

  function buildArchive(indexes) {
    const byToken = new Map();
    const bySeed = new Map();
    for (const index of indexes || []) {
      if (!index || !Array.isArray(index.items)) continue;
      const blockId = safeBlockId(index.id);
      for (const row of index.items) {
        const rec = archiveRecord(row, blockId);
        if (rec.tokenId && !byToken.has(rec.tokenId)) byToken.set(rec.tokenId, rec);
        if (rec.seed && !bySeed.has(rec.seed)) bySeed.set(rec.seed, rec);
      }
    }
    return { byToken, bySeed };
  }

  // The Schatkamer card for this token, or the card for this seed when the
  // token is not in a block index. Gas is that card's gasPerIter.
  function archiveMatch(archive, item) {
    if (!archive) return null;
    const tokenId = canonTokenId(item && item.tokenId);
    const seed = canonSeed(item && item.seed);
    const tokenRow = tokenId && archive.byToken ? archive.byToken.get(tokenId) : null;
    const seedRow = seed && archive.bySeed ? archive.bySeed.get(seed) : null;
    const row = tokenRow || seedRow;
    if (!row) return null;
    const imageRow = (tokenRow && tokenRow.images && tokenRow.blockId) ? tokenRow
      : ((seedRow && seedRow.images && seedRow.blockId) ? seedRow : row);
    return {
      seed: row.seed || (seedRow && seedRow.seed) || "",
      tokenId: row.tokenId || "",
      blockId: imageRow.blockId || "",
      images: imageRow.images || null,
      gasPerIter: row.gasPerIter,
      tier: row.tier || "",
      coverage: row.coverage,
      fullAt: row.fullAt || "",
    };
  }

  function isMintedItem(item) {
    return !!(item && item.tokenId && item.status !== "free");
  }

  // Highest threshold reached. Below 1M is not a tier; refinedMark labels it.
  function refinedTier(n) {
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

  function refinedMark(n) {
    const v = readCount(n);
    if (v == null || v <= 0) return null;
    const tier = refinedTier(v);
    if (tier) return { label: tier, rank: tier.toLowerCase(), quiet: false };
    let tenths = Math.round(v / 100_000);
    if (tenths >= 10) tenths = 9;
    if (tenths >= 1) return { label: `${(tenths / 10).toFixed(1)}M`, rank: "sub", quiet: true };
    return { label: "<1M", rank: "sub", quiet: true };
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

  function readCount(value) {
    if (typeof value === "boolean" || value == null || value === "") return null;
    if (typeof value === "bigint") {
      if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      return Number(value);
    }
    if (typeof value === "number") {
      return Number.isFinite(value) && value >= 0 ? value : null;
    }
    if (typeof value === "string") {
      const text = value.trim();
      if (!/^\d+(\.\d+)?$/.test(text)) return null;
      const n = Number(text);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }
    return null;
  }

  function tierCount(label) {
    const key = String(label || "").trim().toLowerCase();
    if (key === "1m") return 1_000_000;
    if (key === "2m") return 2_000_000;
    if (key === "3m") return 3_000_000;
    if (key === "4m") return 4_000_000;
    if (key === "7m") return 7_000_000;
    if (key === "10m") return 10_000_000;
    return null;
  }

  function kindFromCount(n) {
    if (n === 0) return { kind: "unrefined", iterations: 0 };
    if (refinedTier(n)) return { kind: "refined", iterations: n };
    return { kind: "partial", iterations: n };
  }

  // Explicit index fields. currentIterations is what blok indexes store today.
  // A boolean `refined: false` is not a confirmed count of 0.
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

  // On-chain liveIters wins, because that is the value the badge paints.
  // A missing count stays unknown: an in-flight iterations() call is not 0.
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

  function revertDataOf(error) {
    if (!error) return "";
    const candidates = [
      error.data,
      error.data && error.data.data,
      error.data && error.data.originalError && error.data.originalError.data,
      error.error && error.error.data,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && /^0x[0-9a-fA-F]*$/.test(candidate)) return candidate;
    }
    const message = String(error.message || "");
    const found = message.match(/0x[0-9a-fA-F]{8,}/);
    return found ? found[0] : "";
  }

  function decodeRevert(error) {
    if (!error) return "Transaction failed.";
    if (error.code === 4001) return "Cancelled.";
    const data = revertDataOf(error);
    const body = data.toLowerCase();
    const sel = body.slice(0, 10);
    if (sel === "0x08c379a0" && body.length >= 138) {
      try {
        const len = parseInt(body.slice(74, 138), 16);
        const hex = body.slice(138, 138 + len * 2);
        const bytes = new Uint8Array((hex.match(/../g) || []).map((pair) => parseInt(pair, 16)));
        const text = new TextDecoder().decode(bytes).trim();
        if (text) return text;
      } catch {}
    }
    if (sel === "0xad65f3bb") {
      if (body.length >= 74) {
        try { return `DuplicateListing(${BigInt("0x" + body.slice(10, 74)).toString()})`; } catch {}
      }
      return "DuplicateListing()";
    }
    if (sel === "0x4e487b71") {
      if (body.length >= 74) {
        try { return `Panic(${BigInt("0x" + body.slice(10, 74)).toString()})`; } catch {}
      }
      return "Panic()";
    }
    if (sel === "0xf292052a") {
      if (body.length >= 74) return `NoPermissionsSet(0x${body.slice(34, 74)})`;
      return "NoPermissionsSet()";
    }
    if (ERRORS[sel]) return ERRORS[sel];
    const message = String(error.message || "").trim();
    if (message) return message.length > 280 ? `${message.slice(0, 280)}…` : message;
    if (sel && sel.length === 10) return `Reverted (${sel})`;
    return "Transaction failed.";
  }

  function explainTxError(error) {
    const message = String(error?.message || "");
    const cancelled = error?.code === 4001 || /reject|denied|cancel/i.test(message);
    if (cancelled) return { cancelled: true, message: "Cancelled." };
    return { cancelled: false, message: decodeRevert(error) };
  }

  function callsForItem(item) {
    const calls = [];
    if (item.needsAuth) {
      calls.push({
        kind: "auth",
        to: BURNT_PIX,
        data: item.authData,
        seed: item.seed,
        tokenId: item.tokenId,
      });
    }
    calls.push({
      kind: "list",
      to: HUP_TRADE,
      data: item.listData,
      seed: item.seed,
      tokenId: item.tokenId,
    });
    return calls;
  }

  function prepareList(items, opts) {
    const account = String(opts.account || "");
    if (!isAddr(account)) throw new Error("Connect a wallet first.");
    const price = BigInt(opts.price);
    const referralBps = BigInt(opts.referralBps || 0);
    if (price <= 0n) throw new Error("Enter a price above 0.");
    if (referralBps < 0n || referralBps > 5000n) throw new Error("Referral bps cannot exceed 5000.");
    const me = account.toLowerCase();
    const owners = opts.owners || new Map();
    const operators = opts.operators || new Map();
    const listings = opts.listings || new Map();
    const ready = [];
    const skipped = [];
    for (const item of items || []) {
      if (!isMintedItem(item)) {
        skipped.push({ seed: item && item.seed, reason: "not minted" });
        continue;
      }
      const key = tokenKey(item.tokenId);
      const owner = owners.get(key);
      if (!owner || owner !== me) {
        skipped.push({ seed: item.seed, reason: "not owned" });
        continue;
      }
      if (listings.get(key)) {
        skipped.push({ seed: item.seed, reason: "already listed" });
        continue;
      }
      const needsAuth = operators.get(key) !== true;
      const row = {
        seed: item.seed,
        tokenId: item.tokenId,
        needsAuth,
        authData: needsAuth ? encodeAuthorizeOperator(HUP_TRADE, item.tokenId, "0x") : null,
        listData: encodeList({
          seller: account,
          collection: BURNT_PIX,
          tokenId: item.tokenId,
          isLsp8: true,
          token: ZERO_ADDRESS,
          isTokenLsp7: false,
          price,
          referralBps,
        }),
      };
      ready.push(row);
    }
    const batches = chunk(ready, LIST_CHUNK).map((group, index) => {
      const calls = group.flatMap((item) => callsForItem(item));
      return {
        index,
        items: group,
        calls,
        data: encodeExecuteBatch({
          operationsType: calls.map(() => 0),
          targets: calls.map((call) => call.to),
          values: calls.map(() => 0),
          datas: calls.map((call) => call.data),
        }),
      };
    });
    const steps = ready.flatMap((item, index) => {
      const label = `Listing ${index + 1} of ${ready.length}…`;
      return callsForItem(item).map((call) => ({ ...call, label, completes: call.kind === "list" }));
    });
    return { ready, skipped, batches, steps };
  }

  function prepareSend(items, opts) {
    const account = String(opts.account || "");
    if (!isAddr(account)) throw new Error("Connect a wallet first.");
    const recipient = parseRecipient(opts.recipient, account);
    const me = account.toLowerCase();
    const owners = opts.owners || new Map();
    const ready = [];
    const skipped = [];
    for (const item of items || []) {
      if (!isMintedItem(item)) {
        skipped.push({ seed: item && item.seed, reason: "not minted" });
        continue;
      }
      const key = tokenKey(item.tokenId);
      const owner = owners.get(key);
      if (!owner || owner !== me) {
        skipped.push({ seed: item.seed, reason: "not owned" });
        continue;
      }
      ready.push({ seed: item.seed, tokenId: item.tokenId });
    }
    const batches = chunk(ready, SEND_CHUNK).map((group) => ({
      items: group,
      data: encodeTransferBatch({
        from: group.map(() => account),
        to: group.map(() => recipient),
        tokenIds: group.map((item) => item.tokenId),
        force: group.map(() => true),
        data: group.map(() => "0x"),
      }),
    }));
    return { ready, skipped, batches, recipient };
  }

  function callsForPrice(row) {
    return row.calls || [];
  }

  function preparePriceChanges(changes, opts) {
    const account = String(opts.account || "");
    if (!isAddr(account)) throw new Error("Connect a wallet first.");
    const operators = opts.operators || new Map();
    const ready = [];
    for (const change of changes || []) {
      if (!change || !change.tokenId) continue;
      if (change.kind === "update") {
        const referralBps = change.referralBps == null ? 0n : BigInt(change.referralBps);
        ready.push({
          id: change.id || tokenKey(change.tokenId),
          tokenId: change.tokenId,
          seed: change.seed,
          kind: "update",
          calls: [{
            kind: "update",
            to: HUP_TRADE,
            data: encodeUpdateListing({
              listingId: change.listingId,
              token: ZERO_ADDRESS,
              isTokenLsp7: false,
              price: change.wei,
              referralBps,
            }),
            tokenId: change.tokenId,
          }],
        });
      } else if (change.kind === "cancel") {
        ready.push({
          id: change.id || tokenKey(change.tokenId),
          tokenId: change.tokenId,
          seed: change.seed,
          kind: "cancel",
          calls: [{
            kind: "cancel",
            to: HUP_TRADE,
            data: encodeCancelListing(change.listingId),
            tokenId: change.tokenId,
          }],
        });
      } else if (change.kind === "list") {
        const needsAuth = operators.get(tokenKey(change.tokenId)) !== true;
        const calls = [];
        if (needsAuth) {
          calls.push({
            kind: "auth",
            to: BURNT_PIX,
            data: encodeAuthorizeOperator(HUP_TRADE, change.tokenId, "0x"),
            tokenId: change.tokenId,
          });
        }
        calls.push({
          kind: "list",
          to: HUP_TRADE,
          data: encodeList({
            seller: account,
            collection: BURNT_PIX,
            tokenId: change.tokenId,
            isLsp8: true,
            token: ZERO_ADDRESS,
            isTokenLsp7: false,
            price: change.wei,
            referralBps: change.referralBps || 0,
          }),
          tokenId: change.tokenId,
        });
        ready.push({
          id: change.id || tokenKey(change.tokenId),
          tokenId: change.tokenId,
          seed: change.seed,
          kind: "list",
          needsAuth,
          calls,
        });
      }
    }
    const batches = [];
    let group = [];
    let calls = [];
    const flush = () => {
      if (!group.length) return;
      batches.push({
        index: batches.length,
        items: group,
        calls,
        data: encodeExecuteBatch({
          operationsType: calls.map(() => 0),
          targets: calls.map((call) => call.to),
          values: calls.map(() => 0),
          datas: calls.map((call) => call.data),
        }),
      });
      group = [];
      calls = [];
    };
    for (const row of ready) {
      const next = callsForPrice(row);
      if (calls.length && calls.length + next.length > PRICE_OPS) flush();
      group.push(row);
      calls.push(...next);
    }
    flush();
    const steps = ready.flatMap((row, index) => {
      const label = priceStepLabel(row.kind, index + 1, ready.length);
      return callsForPrice(row).map((call) => ({
        ...call,
        label,
        completes: call.kind !== "auth",
      }));
    });
    return { ready, batches, steps };
  }

  function skipSummary(skipped) {
    const counts = new Map();
    for (const row of skipped || []) counts.set(row.reason, (counts.get(row.reason) || 0) + 1);
    const labels = {
      "not owned": "not owned by this wallet",
      "already listed": "already listed",
      "not minted": "not minted",
    };
    const parts = [];
    for (const [reason, count] of counts) parts.push(`${count} ${labels[reason] || reason}`);
    return parts.join(", ");
  }

  return {
    BURNT_PIX,
    HUP_TRADE,
    ZERO_ADDRESS,
    LIST_CHUNK,
    SEND_CHUNK,
    PRICE_OPS,
    LISTING_ACTIVE,
    MAX_REFERRAL_BPS,
    SEL,
    EXECUTE_BATCH_SELECTOR,
    LSP0_INTERFACE_IDS,
    ADDR_RE,
    isAddr,
    encodeTokenOwnerOf,
    encodeTokenIdsOf,
    encodeIsOperatorFor,
    encodeAuthorizeOperator,
    encodeList,
    encodeUpdateListing,
    encodeCancelListing,
    encodeGetListing,
    encodeTransferBatch,
    encodeExecuteBatch,
    encodeSupportsInterface,
    decodeAddress,
    decodeBool,
    decodeBytes32Array,
    decodeAbiString,
    decodeListing,
    parseLyxInput,
    draftChange,
    describePending,
    REFINED_LEVELS,
    sortWalletPix,
    filterWalletPix,
    walletSortForView,
    passesRefinedLevel,
    pixNumber,
    pixCaption,
    liveCount,
    formatHuntLine,
    gasPerIterFromEstimates,
    previewKeysFor,
    bestPreviewKey,
    isEmptyCode,
    eip1167Implementation,
    codeHasSelector,
    lyxToWei,
    formatLyxAmount,
    parseRefPercent,
    percentToBps,
    formatRefPercent,
    parseBps,
    parseRecipient,
    shortAddress,
    listSummary,
    sendSummary,
    chunk,
    tokenKey,
    canonSeed,
    canonTokenId,
    buildArchive,
    archiveMatch,
    isMintedItem,
    refinedTier,
    refinedMark,
    refinedBadge,
    refinementOf,
    pickUnrefined,
    decodeRevert,
    explainTxError,
    prepareList,
    prepareSend,
    preparePriceChanges,
    skipSummary,
  };
});
