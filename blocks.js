// BurntPix two-tier block catalog helpers. Pure functions for grouping,
// sorting, preview gating, media URLs and listing-request mail.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixBlocks = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const PREVIEW_WALLET = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
  const PREVIEW_WALLETS = [
    PREVIEW_WALLET,
    "0x202700009240383bfCF1B6f21379d9Da2E0a5f9b",
  ];
  const DEFAULT_MEDIA = "https://media.refinedpix.com";
  const DEPTHS = ["2M", "4M", "7M", "10M", "20M"];
  const DEFAULT_DEPTH = "10M";
  const PAGE_SIZE = 120;
  const LISTING_MAIL = "mark.minimalnl@gmail.com";
  const LISTING_SUBJECT = "RefinedPix listing request";
  const BLOCK_ID = /^\d{4}M-\d{4}M$/;
  const BLOCK_FILE = /^blokken\/\d{4}M-\d{4}M\/index\.json$/;

  function isPreviewWallet(account) {
    if (typeof account !== "string") return false;
    const key = account.toLowerCase();
    return PREVIEW_WALLETS.some((wallet) => wallet.toLowerCase() === key);
  }

  function wantsCatalog(search, hash) {
    const params = new URLSearchParams(search || "");
    const fragment = String(hash || "").replace(/^#/, "").toLowerCase();
    return params.get("view") === "blocks" || fragment === "blocks";
  }

  function catalogVisible(account) {
    return isPreviewWallet(account);
  }

  function resolveView(requested, account) {
    if (requested === "blocks") return isPreviewWallet(account) ? "blocks" : "home";
    return requested || "home";
  }

  function walletHref(locationLike) {
    const href = locationLike && locationLike.href ? locationLike.href : "https://refinedpix.com/";
    try {
      const url = new URL(href);
      url.searchParams.delete("view");
      if (String(url.hash || "").replace(/^#/, "").toLowerCase() === "blocks") url.hash = "";
      return url.pathname + url.search + url.hash;
    } catch {
      return "./";
    }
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

  function resolveDepth(override, fallback) {
    if (DEPTHS.includes(override)) return override;
    if (DEPTHS.includes(fallback)) return fallback;
    return DEFAULT_DEPTH;
  }

  function previewUrl(base, blockId, seed, depth) {
    const id = String(blockId || "");
    const n = String(seed == null ? "" : seed).trim();
    const stage = String(depth || "");
    if (!BLOCK_ID.test(id) || !/^\d+$/.test(n) || !DEPTHS.includes(stage)) return "";
    const root = String(base || DEFAULT_MEDIA).replace(/\/$/, "");
    return `${root}/blokken/${id}/${n}/${stage}.webp`;
  }

  function blockFileUrl(base, file) {
    const path = String(file || "").replace(/^\/+/, "");
    if (!BLOCK_FILE.test(path)) return "";
    return String(base || DEFAULT_MEDIA).replace(/\/$/, "") + "/" + path;
  }

  function indexUrl(base) {
    return String(base || DEFAULT_MEDIA).replace(/\/$/, "") + "/blokken/manifest.json";
  }

  function asInt(value) {
    const n = Number(value);
    return Number.isInteger(n) ? n : null;
  }

  function rangeLabel(startM, endM) {
    return `${startM}–${endM}M`;
  }

  function groupKey(startM, endM) {
    return `${startM}-${endM}M`;
  }

  function normalizeBlock(row) {
    if (!row || typeof row !== "object") return null;
    const startM = asInt(row.startM);
    const endM = asInt(row.endM);
    const count = asInt(row.count);
    if (startM == null || endM == null || startM < 0 || endM <= startM) return null;
    if (count == null || count < 0) return null;
    const id = String(row.id || "");
    const file = String(row.file || (id ? `blokken/${id}/index.json` : ""));
    if (!BLOCK_ID.test(id) || !BLOCK_FILE.test(file)) return null;
    const groupStartM = asInt(row.groupStartM) ?? Math.floor(startM / 100) * 100;
    const groupEndM = asInt(row.groupEndM) ?? groupStartM + 100;
    const group100M = String(row.group100M || groupKey(groupStartM, groupEndM));
    return {
      id,
      startM,
      endM,
      group100M,
      groupStartM,
      groupEndM,
      count,
      file,
      label: rangeLabel(startM, endM),
    };
  }

  function normalizeIndex(data) {
    const depths = Array.isArray(data && data.depths)
      ? data.depths.filter((depth) => DEPTHS.includes(depth))
      : DEPTHS.slice();
    const defaultDepth = DEPTHS.includes(data && data.defaultDepth) ? data.defaultDepth : DEFAULT_DEPTH;
    const blocks = [];
    for (const row of (data && data.blocks) || []) {
      const block = normalizeBlock(row);
      if (block && block.count > 0) blocks.push(block);
    }
    blocks.sort((a, b) => a.startM - b.startM || a.endM - b.endM);
    return {
      version: asInt(data && data.version) || 1,
      updatedAt: data && data.updatedAt ? String(data.updatedAt) : "",
      depths: depths.length ? depths : DEPTHS.slice(),
      defaultDepth,
      blocks,
    };
  }

  function groups100(blocks) {
    const groups = [];
    const byKey = new Map();
    for (const block of blocks || []) {
      if (!block || !(block.count > 0)) continue;
      const key = block.group100M || groupKey(block.groupStartM, block.groupEndM);
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          startM: block.groupStartM,
          endM: block.groupEndM,
          label: rangeLabel(block.groupStartM, block.groupEndM),
          count: 0,
          blocks: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.count += block.count;
      group.blocks.push(block);
    }
    groups.sort((a, b) => a.startM - b.startM);
    for (const group of groups) group.blocks.sort((a, b) => a.startM - b.startM);
    return groups;
  }

  function subBlocks(blocks, group100M) {
    return (blocks || [])
      .filter((block) => block && block.count > 0 && block.group100M === group100M)
      .sort((a, b) => a.startM - b.startM);
  }

  function seedValue(item) {
    const raw = item && item.seed;
    if (raw == null || raw === "") return null;
    try {
      return BigInt(String(raw).trim());
    } catch {
      return null;
    }
  }

  function seedText(item) {
    const value = seedValue(item);
    return value == null ? "" : value.toString();
  }

  function blockForSeed(blocks, seed) {
    const text = seedText({ seed });
    if (!text) return null;
    let value;
    try { value = BigInt(text); } catch { return null; }
    for (const block of blocks || []) {
      if (!block || block.startM == null || block.endM == null) continue;
      const start = BigInt(block.startM) * 1_000_000n;
      const end = BigInt(block.endM) * 1_000_000n;
      if (value >= start && value < end) return block;
    }
    return null;
  }

  function seedListed(data, seed) {
    const text = seedText({ seed });
    if (!text) return false;
    const items = Array.isArray(data) ? data : (data && data.items) || [];
    return items.some((item) => seedText(item) === text);
  }

  function galleryPreviewHit(block, seed, depths) {
    const id = block && block.id;
    const text = seedText({ seed });
    if (!BLOCK_ID.test(String(id || "")) || !text) return null;
    const stages = (Array.isArray(depths) && depths.length ? depths : DEPTHS).filter((depth) => DEPTHS.includes(depth));
    if (!stages.length) return null;
    return { blockId: id, seed: text, depths: stages };
  }

  function depthStats(item, depth) {
    const stage = DEPTHS.includes(depth) ? depth : DEFAULT_DEPTH;
    const point = item && item.cp && item.cp[stage];
    const gpi = point && Number.isFinite(Number(point.gpi)) ? Number(point.gpi)
      : item && Number.isFinite(Number(item.gpi)) ? Number(item.gpi)
      : null;
    const tier = (point && point.tier) || (item && item.tier) || "";
    const cov = point && point.cov != null ? point.cov : item && item.cov;
    return { gpi, tier: String(tier || ""), cov };
  }

  function formatEfficiency(gpi) {
    if (!Number.isFinite(Number(gpi))) return "";
    return `${Math.round(Number(gpi))} g/i`;
  }

  function coverageValue(cov) {
    const n = Number(cov);
    return Number.isFinite(n) ? n : null;
  }

  function formatCoverage(cov) {
    const n = coverageValue(cov);
    if (n == null) return "";
    const rounded = Math.round(n * 10) / 10;
    return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)}%`;
  }

  function formatMetrics(item, depth) {
    const stats = depthStats(item, depth);
    return [formatEfficiency(stats.gpi), stats.tier, formatCoverage(stats.cov)].filter(Boolean).join(" · ");
  }

  const TIER_RANK = {
    mythic: 9,
    cosmic: 8,
    legendary: 7,
    epic: 6,
    exotic: 5,
    average: 4,
    inefficient: 3,
    "very inefficient": 2,
    brutal: 1,
  };

  function tierRank(tier) {
    const key = String(tier || "").trim().toLowerCase();
    return key && TIER_RANK[key] ? TIER_RANK[key] : 0;
  }

  function compareSeed(a, b, descending) {
    const sa = seedValue(a);
    const sb = seedValue(b);
    if (sa == null && sb == null) return 0;
    if (sa == null) return 1;
    if (sb == null) return -1;
    if (sa === sb) return 0;
    const order = sa < sb ? -1 : 1;
    return descending ? -order : order;
  }

  function compareMissingLast(a, b, better) {
    const aMissing = a == null;
    const bMissing = b == null;
    if (aMissing !== bMissing) return aMissing ? 1 : -1;
    if (aMissing) return 0;
    return better(a, b);
  }

  function sortItems(items, mode, depth) {
    const rows = Array.isArray(items) ? items.slice() : [];
    const stage = DEPTHS.includes(depth) ? depth : DEFAULT_DEPTH;
    rows.sort((a, b) => {
      const left = depthStats(a, stage);
      const right = depthStats(b, stage);
      if (mode === "gas") {
        const byGas = compareMissingLast(left.gpi, right.gpi, (x, y) => x - y);
        if (byGas) return byGas;
      } else if (mode === "cov") {
        const byCov = compareMissingLast(coverageValue(left.cov), coverageValue(right.cov), (x, y) => y - x);
        if (byCov) return byCov;
      } else if (mode === "tier") {
        const rankA = tierRank(left.tier);
        const rankB = tierRank(right.tier);
        if (rankA !== rankB) return rankB - rankA;
        const byGas = compareMissingLast(left.gpi, right.gpi, (x, y) => x - y);
        if (byGas) return byGas;
      }
      return compareSeed(a, b, mode === "num-desc");
    });
    return rows;
  }

  function listingSeeds(seeds) {
    const unique = new Set();
    for (const seed of seeds || []) {
      const text = seedText({ seed });
      if (text) unique.add(text);
    }
    return [...unique].sort((a, b) => {
      const left = BigInt(a);
      const right = BigInt(b);
      return left < right ? -1 : left > right ? 1 : 0;
    });
  }

  function listingBody(seeds) {
    const list = listingSeeds(seeds);
    if (!list.length) return "";
    return `Seeds:\n${list.join("\n")}\n\nOffer (optional — per seed or total):\n`;
  }

  function listingMailto(seeds) {
    const body = listingBody(seeds);
    if (!body) return "";
    return `mailto:${LISTING_MAIL}?subject=${encodeURIComponent(LISTING_SUBJECT)}&body=${encodeURIComponent(body)}`;
  }

  function normalizeItem(row) {
    if (!row || typeof row !== "object") return null;
    const seed = seedText(row);
    if (!seed) return null;
    const item = {
      seed,
      gpi: Number.isFinite(Number(row.gpi)) ? Number(row.gpi) : null,
      tier: row.tier ? String(row.tier) : "",
      cov: row.cov,
      cp: row.cp && typeof row.cp === "object" ? row.cp : {},
    };
    if (row.tokenId) item.tokenId = String(row.tokenId);
    if (row.vault === true) item.vault = true;
    if (typeof row.wallet === "string" && row.wallet.trim()) item.wallet = row.wallet.trim();
    return item;
  }

  function normalizeBlockData(data, fallback) {
    const items = [];
    for (const row of (data && data.items) || []) {
      const item = normalizeItem(row);
      if (item) items.push(item);
    }
    const startM = asInt(data && data.startM) ?? (fallback && fallback.startM) ?? 0;
    const endM = asInt(data && data.endM) ?? (fallback && fallback.endM) ?? 0;
    return {
      id: String((data && data.id) || (fallback && fallback.id) || ""),
      startM,
      endM,
      count: items.length,
      depths: Array.isArray(data && data.depths) ? data.depths.filter((depth) => DEPTHS.includes(depth)) : DEPTHS.slice(),
      items,
    };
  }

  return {
    PREVIEW_WALLET,
    PREVIEW_WALLETS,
    DEFAULT_MEDIA,
    DEPTHS,
    DEFAULT_DEPTH,
    PAGE_SIZE,
    LISTING_MAIL,
    LISTING_SUBJECT,
    isPreviewWallet,
    wantsCatalog,
    catalogVisible,
    resolveView,
    walletHref,
    mediaBase,
    resolveDepth,
    previewUrl,
    blockFileUrl,
    indexUrl,
    rangeLabel,
    groupKey,
    normalizeBlock,
    normalizeIndex,
    groups100,
    subBlocks,
    seedText,
    blockForSeed,
    seedListed,
    galleryPreviewHit,
    depthStats,
    formatEfficiency,
    formatCoverage,
    formatMetrics,
    tierRank,
    sortItems,
    listingSeeds,
    listingBody,
    listingMailto,
    normalizeItem,
    normalizeBlockData,
  };
});
