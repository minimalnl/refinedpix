const test = require("node:test");
const assert = require("node:assert/strict");
const Blocks = require("../blocks.js");

const PREVIEW = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
const PREVIEW_TWO = "0x202700009240383bfCF1B6f21379d9Da2E0a5f9b";
const OTHER = "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";

const INDEX = {
  version: 1,
  updatedAt: "2026-12-25T10:00:00Z",
  depths: ["2M", "4M", "7M", "10M", "20M"],
  defaultDepth: "10M",
  blocks: [
    {
      id: "0000M-0010M",
      startM: 0,
      endM: 10,
      group100M: "0-100M",
      groupStartM: 0,
      groupEndM: 100,
      count: 2014,
      file: "blokken/0000M-0010M/index.json",
    },
    {
      id: "0010M-0020M",
      startM: 10,
      endM: 20,
      group100M: "0-100M",
      groupStartM: 0,
      groupEndM: 100,
      count: 18,
      file: "blokken/0010M-0020M/index.json",
    },
    {
      id: "0020M-0030M",
      startM: 20,
      endM: 30,
      group100M: "0-100M",
      groupStartM: 0,
      groupEndM: 100,
      count: 0,
      file: "blokken/0020M-0030M/index.json",
    },
    {
      id: "0100M-0110M",
      startM: 100,
      endM: 110,
      group100M: "100-200M",
      groupStartM: 100,
      groupEndM: 200,
      count: 4,
      file: "blokken/0100M-0110M/index.json",
    },
    {
      id: "0200M-0210M",
      startM: 200,
      endM: 210,
      group100M: "200-300M",
      groupStartM: 200,
      groupEndM: 300,
      count: 0,
      file: "blokken/0200M-0210M/index.json",
    },
    {
      id: "4280M-4290M",
      startM: 4280,
      endM: 4290,
      group100M: "4200-4300M",
      groupStartM: 4200,
      groupEndM: 4300,
      count: 2,
      file: "blokken/4280M-4290M/index.json",
    },
  ],
};

test("preview gating accepts both allowlisted wallets in any case and hides every other wallet", () => {
  assert.equal(Blocks.isPreviewWallet(PREVIEW), true);
  assert.equal(Blocks.isPreviewWallet(PREVIEW.toLowerCase()), true);
  assert.equal(Blocks.isPreviewWallet(PREVIEW_TWO), true);
  assert.equal(Blocks.isPreviewWallet(PREVIEW_TWO.toLowerCase()), true);
  assert.equal(Blocks.isPreviewWallet(PREVIEW_TWO.toUpperCase().replace("0X", "0x")), true);
  assert.equal(Blocks.isPreviewWallet(OTHER), false);
  assert.equal(Blocks.isPreviewWallet(""), false);
  assert.equal(Blocks.isPreviewWallet(null), false);
  assert.equal(Blocks.catalogVisible(PREVIEW), true);
  assert.equal(Blocks.catalogVisible(PREVIEW_TWO), true);
  assert.equal(Blocks.catalogVisible(OTHER), false);
  assert.equal(Blocks.resolveView("blocks", PREVIEW), "blocks");
  assert.equal(Blocks.resolveView("blocks", PREVIEW_TWO), "blocks");
  assert.equal(Blocks.resolveView("blocks", PREVIEW_TWO.toLowerCase()), "blocks");
  assert.equal(Blocks.resolveView("blocks", OTHER), "home");
  assert.equal(Blocks.resolveView("blocks", null), "home");
  assert.equal(Blocks.resolveView("mine", PREVIEW), "mine");
  assert.equal(Blocks.resolveView("mine", PREVIEW_TWO), "mine");
  assert.equal(Blocks.wantsCatalog("?view=blocks", ""), true);
  assert.equal(Blocks.wantsCatalog("", "#blocks"), true);
  assert.equal(Blocks.wantsCatalog("?view=mine", ""), false);
  assert.equal(Blocks.walletHref({ href: "https://refinedpix.com/?view=blocks&theme=wit" }), "/?theme=wit");
  assert.equal(Blocks.walletHref({ href: "https://refinedpix.com/?view=blocks#blocks" }), "/");
});

test("100M groups and 10M sub-blocks omit empty ranges and stay ordered", () => {
  const index = Blocks.normalizeIndex(INDEX);
  assert.deepEqual(index.blocks.map((block) => block.id), [
    "0000M-0010M",
    "0010M-0020M",
    "0100M-0110M",
    "4280M-4290M",
  ]);
  const groups = Blocks.groups100(index.blocks);
  assert.deepEqual(groups.map((group) => group.label), ["0–100M", "100–200M", "4200–4300M"]);
  assert.equal(groups[0].count, 2032);
  assert.deepEqual(Blocks.subBlocks(index.blocks, "0-100M").map((block) => block.label), ["0–10M", "10–20M"]);
  assert.deepEqual(Blocks.subBlocks(index.blocks, "200-300M"), []);
  assert.equal(groups.some((group) => group.key === "200-300M"), false);
});

test("sorting orders seeds, efficiency, coverage and tier", () => {
  const items = [
    { seed: 30, gpi: 2100, cp: { "10M": { gpi: 2200, tier: "Exotic", cov: 98.2 }, "2M": { gpi: 2400, cov: 97 } } },
    { seed: 8, gpi: 1900, cp: { "10M": { gpi: 2058, tier: "Legendary", cov: 99.8 }, "2M": { gpi: 2300, cov: 100 } } },
    { seed: 12, gpi: 2500, cp: { "10M": { gpi: 2058, tier: "Epic", cov: 100 } } },
    { seed: 4, cp: {} },
    { seed: 18, cp: { "10M": { gpi: 1990, tier: "Legendary", cov: 99.1 } } },
  ];
  assert.deepEqual(Blocks.sortItems(items, "num-asc", "10M").map((item) => item.seed), [4, 8, 12, 18, 30]);
  assert.deepEqual(Blocks.sortItems(items, "num-desc", "10M").map((item) => item.seed), [30, 18, 12, 8, 4]);
  assert.deepEqual(Blocks.sortItems(items, "gas", "10M").map((item) => item.seed), [18, 8, 12, 30, 4]);
  assert.deepEqual(Blocks.sortItems(items, "gas", "2M").map((item) => item.seed), [8, 30, 12, 4, 18]);
  assert.deepEqual(Blocks.sortItems(items, "cov", "10M").map((item) => item.seed), [12, 8, 18, 30, 4]);
  assert.deepEqual(Blocks.sortItems(items, "tier", "10M").map((item) => item.seed), [18, 8, 12, 30, 4]);
  assert.equal(Blocks.formatEfficiency(2058), "2058 g/i");
  assert.equal(Blocks.formatCoverage(99.8), "99.8%");
  assert.equal(Blocks.formatCoverage(100), "100%");
  assert.equal(Blocks.formatMetrics(items[1], "10M"), "2058 g/i · Legendary · 99.8%");
  assert.equal(Blocks.depthStats(items[1], "10M").gpi, 2058);
});

test("tier sort follows the official Burnt Pix order from Mythic to Brutal", () => {
  const items = [
    { seed: 9, cp: { "10M": { gpi: 21000, tier: "Brutal" } } },
    { seed: 8, cp: { "10M": { gpi: 16000, tier: "Very Inefficient" } } },
    { seed: 7, cp: { "10M": { gpi: 12000, tier: "Inefficient" } } },
    { seed: 6, cp: { "10M": { gpi: 8000, tier: "Average" } } },
    { seed: 5, cp: { "10M": { gpi: 5000, tier: "Exotic" } } },
    { seed: 4, cp: { "10M": { gpi: 3500, tier: "Epic" } } },
    { seed: 3, cp: { "10M": { gpi: 2500, tier: "Legendary" } } },
    { seed: 2, cp: { "10M": { gpi: 2000, tier: "Cosmic" } } },
    { seed: 1, cp: { "10M": { gpi: 1600, tier: "Mythic" } } },
    { seed: 10, cp: { "10M": { gpi: 1900, tier: "cosmic" } } },
  ];
  assert.equal(Blocks.tierRank("Mythic"), 9);
  assert.equal(Blocks.tierRank("Cosmic"), 8);
  assert.equal(Blocks.tierRank("Legendary"), 7);
  assert.equal(Blocks.tierRank("Very Inefficient"), 2);
  assert.equal(Blocks.tierRank("Brutal"), 1);
  assert.equal(Blocks.tierRank("Rare"), 0);
  assert.ok(Blocks.tierRank("Mythic") > Blocks.tierRank("Cosmic"));
  assert.ok(Blocks.tierRank("Cosmic") > Blocks.tierRank("Legendary"));
  assert.deepEqual(
    Blocks.sortItems(items, "tier", "10M").map((item) => item.seed),
    [1, 10, 2, 3, 4, 5, 6, 7, 8, 9],
  );
});

test("a card depth override wins until the global depth is restored", () => {
  assert.equal(Blocks.resolveDepth("2M", "10M"), "2M");
  assert.equal(Blocks.resolveDepth("", "10M"), "10M");
  assert.equal(Blocks.resolveDepth("1M", "7M"), "7M");
  assert.equal(Blocks.resolveDepth(null, "nope"), "10M");
  const item = { seed: 8, gpi: 1900, cp: { "10M": { gpi: 2058, tier: "Legendary", cov: 99.8 }, "2M": { gpi: 2300, cov: 100 } } };
  const cardDepth = Blocks.resolveDepth("2M", "10M");
  assert.equal(Blocks.formatMetrics(item, cardDepth), "2300 g/i · 100%");
  assert.equal(
    Blocks.previewUrl("https://media.refinedpix.com", "0000M-0010M", item.seed, cardDepth),
    "https://media.refinedpix.com/blokken/0000M-0010M/8/2M.webp",
  );
  const reset = Blocks.resolveDepth("", "4M");
  assert.equal(reset, "4M");
  assert.equal(
    Blocks.previewUrl("https://media.refinedpix.com", "0000M-0010M", item.seed, reset),
    "https://media.refinedpix.com/blokken/0000M-0010M/8/4M.webp",
  );
});

test("listing mailto uses sorted seed lines and preview URLs stay depth-specific", () => {
  assert.equal(Blocks.LISTING_MAIL, "mark.minimalnl@gmail.com");
  assert.equal(
    Blocks.listingBody([30, "8", 12, "8", "nope"]),
    "Seeds:\n- 8 · 0 iter\n- 12 · 0 iter\n- 30 · 0 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(
    Blocks.listingBody(["12"]),
    "Seeds:\n- 12 · 0 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(Blocks.listingBody([]), "");
  assert.equal(
    Blocks.listingMailto(["12", 8]),
    "mailto:mark.minimalnl@gmail.com?subject=RefinedPix%20listing%20request&body=" +
      encodeURIComponent("Seeds:\n- 8 · 0 iter\n- 12 · 0 iter\n\nOffer (optional — per seed or total):\n"),
  );
  assert.equal(Blocks.listingMailto([]), "");
  assert.equal(
    Blocks.previewUrl("https://media.refinedpix.com", "0000M-0010M", 10589, "10M"),
    "https://media.refinedpix.com/blokken/0000M-0010M/10589/10M.webp",
  );
  assert.equal(Blocks.previewUrl("https://media.refinedpix.com", "0000M-0010M", 10589, "1M"), "");
  assert.equal(Blocks.indexUrl("https://media.refinedpix.com"), "https://media.refinedpix.com/blokken/manifest.json");
  assert.equal(
    Blocks.blockFileUrl("https://media.refinedpix.com", "blokken/0000M-0010M/index.json"),
    "https://media.refinedpix.com/blokken/0000M-0010M/index.json",
  );
  assert.equal(Blocks.blockFileUrl("https://media.refinedpix.com", "blocks/0000M-0010M.json"), "");
  assert.equal(Blocks.mediaBase(""), "https://media.refinedpix.com");
  assert.equal(Blocks.mediaBase("?media=http://127.0.0.1:4390"), "http://127.0.0.1:4390");
  assert.equal(Blocks.mediaBase("?media=https://evil.example/path"), "https://media.refinedpix.com");
  assert.equal(Blocks.mediaBase("?media=javascript:alert(1)"), "https://media.refinedpix.com");
  const queued = Blocks.normalizeItem({ seed: 10589, gpi: 2233, tier: "Legendary", cov: 100 });
  assert.equal(queued.tokenId, undefined);
  assert.equal(queued.seed, "10589");
  assert.equal(queued.vault, undefined);
  assert.equal(queued.wallet, undefined);
  const vaulted = Blocks.normalizeItem({ seed: 10589, vault: true, wallet: "ledger" });
  assert.equal(vaulted.vault, true);
  assert.equal(vaulted.wallet, "ledger");
  assert.equal(Blocks.normalizeItem({ seed: 10589, iter: 4007000 }).iter, 4007000);
  assert.equal(Blocks.galleryIndexUrl("https://media.refinedpix.com"), "https://media.refinedpix.com/gallery/index.json");
});

test("Gallery preview lookup finds the 10M block and requires the seed in that index", () => {
  const index = Blocks.normalizeIndex(INDEX);
  assert.equal(Blocks.blockForSeed(index.blocks, 10589).id, "0000M-0010M");
  assert.equal(Blocks.blockForSeed(index.blocks, "11994753").id, "0010M-0020M");
  assert.equal(Blocks.blockForSeed(index.blocks, 10_000_000).id, "0010M-0020M");
  assert.equal(Blocks.blockForSeed(index.blocks, 9_999_999).id, "0000M-0010M");
  assert.equal(Blocks.blockForSeed(index.blocks, 25_000_000), null);
  assert.equal(Blocks.blockForSeed(index.blocks, 449631537), null);
  assert.equal(Blocks.blockForSeed(index.blocks, ""), null);
  const data = Blocks.normalizeBlockData({
    id: "0000M-0010M",
    depths: ["2M", "4M", "7M", "10M", "20M"],
    items: [{ seed: 3582 }, { seed: "119274" }],
  }, index.blocks[0]);
  assert.equal(Blocks.seedListed(data, 3582), true);
  assert.equal(Blocks.seedListed(data, "119274"), true);
  assert.equal(Blocks.seedListed(data, 110274), false);
  const hit = Blocks.galleryPreviewHit(index.blocks[0], 3582, data.depths);
  assert.deepEqual(hit, { blockId: "0000M-0010M", seed: "3582", depths: ["2M", "4M", "7M", "10M", "20M"] });
  assert.equal(
    Blocks.previewUrl("https://media.refinedpix.com", hit.blockId, hit.seed, "20M"),
    "https://media.refinedpix.com/blokken/0000M-0010M/3582/20M.webp",
  );
  assert.equal(Blocks.galleryPreviewHit(null, 3582, data.depths), null);
});
