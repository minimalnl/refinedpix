const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");
const gallery = require("../gallery.js");

function pix(seed, liveIters) {
  return {
    seed: String(seed),
    tokenId: "0x" + String(seed).padStart(64, "0"),
    liveIters,
  };
}

test("Gallery keeps only Burnt Pix with an iteration count above zero", () => {
  const items = [
    pix(1, 0),
    pix(2, 1),
    pix(3, 400_000),
    pix(4, 1_000_000),
    pix(5, 10_000_000),
    pix(6, null),
    pix(7, undefined),
    { seed: "8", tokenId: "0x08" },
  ];
  assert.equal(bulk.isRefinedPix(items[0]), false);
  assert.equal(bulk.isRefinedPix(items[1]), true);
  assert.equal(bulk.isRefinedPix(items[2]), true);
  assert.equal(bulk.isRefinedPix(items[5]), false);
  assert.equal(bulk.isRefinedPix(items[6]), false);
  assert.equal(bulk.isRefinedPix(items[7]), false);
  assert.deepEqual(
    bulk.filterWalletPix(items, "refined").map((item) => item.seed),
    ["2", "3", "4", "5"],
  );
});

test("My Pix and All Burnt Pix can still separate unrefined holdings", () => {
  const items = [pix(1, 0), pix(2, 2_000_000), pix(3, 0), pix(4, 12)];
  assert.deepEqual(bulk.filterWalletPix(items, "all").map((item) => item.seed), ["1", "2", "3", "4"]);
  assert.deepEqual(bulk.filterWalletPix(items, "untouched").map((item) => item.seed), ["1", "3"]);
  assert.deepEqual(bulk.filterWalletPix(items, "refined").map((item) => item.seed), ["2", "4"]);
});

test("Gallery R2 preview URLs use the lowercase full token id", () => {
  const token = "0x000000000000000000000000A344AF84E879B77A37EDEFA41966DC27E6B122C9";
  assert.equal(
    bulk.galleryPreviewUrl("https://media.refinedpix.com", token),
    "https://media.refinedpix.com/gallery/0x000000000000000000000000a344af84e879b77a37edefa41966dc27e6b122c9.webp",
  );
  assert.equal(bulk.galleryPreviewUrl("https://media.refinedpix.com/", token.toLowerCase()).endsWith(".webp"), true);
  assert.equal(bulk.galleryPreviewUrl("https://media.refinedpix.com", "0xabc"), "");
  assert.equal(bulk.galleryPreviewUrl("https://media.refinedpix.com", "449631537"), "");
  assert.equal(bulk.mediaBase(""), "https://media.refinedpix.com");
  assert.equal(bulk.mediaBase("?media=http://127.0.0.1:4390"), "http://127.0.0.1:4390");
  assert.equal(bulk.mediaBase("?media=https://evil.example/path"), "https://media.refinedpix.com");
  assert.equal(bulk.galleryIndexUrl("https://media.refinedpix.com"), "https://media.refinedpix.com/gallery/index.json");
  assert.equal(bulk.galleryIndexUrl("https://media.refinedpix.com/"), "https://media.refinedpix.com/gallery/index.json");
});

test("Gallery index.json rows keep numeric seeds, null numbers and derived gas", () => {
  const home = gallery.HOME;
  const second = gallery.SECOND;
  const indexed = gallery.normalizeGalleryIndex({
    version: 1,
    updatedAt: "2026-12-25T12:26:00Z",
    wallets: [home, second],
    count: 3,
    items: [
      {
        tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
        number: 119274,
        iterations: 900000,
        gasUsed: 3646800000,
        gasPerIter: 4052,
        wallet: home,
      },
      {
        tokenId: "0x000000000000000000000000A344AF84E879B77A37EDEFA41966DC27E6B122C9",
        number: null,
        iterations: 2000000,
        gasUsed: 8038000000,
        wallet: second,
      },
      {
        tokenId: "0xnot-a-token",
        number: 1,
        iterations: 1,
        wallet: home,
      },
    ],
  });
  assert.equal(indexed.count, 2);
  assert.equal(indexed.items[0].seed, "119274");
  assert.equal(indexed.items[0].liveIters, 900000);
  assert.equal(indexed.items[0].gasPerIter, 4052);
  assert.equal(indexed.items[0].source, "7070");
  assert.equal(indexed.items[1].seed, "");
  assert.equal(indexed.items[1].gasPerIter, 4019);
  assert.equal(indexed.items[1].source, "1F63");
  assert.equal(gallery.normalizeGalleryIndex({ items: [] }), null);
  assert.equal(gallery.normalizeGalleryIndex(null), null);
  assert.deepEqual(gallery.galleryIndexRows(indexed, home).map((item) => item.seed), ["119274"]);
  assert.deepEqual(gallery.galleryIndexRows(indexed, second).map((item) => item.tokenId), [
    "0x000000000000000000000000a344af84e879b77a37edefa41966dc27e6b122c9",
  ]);
});

test("only the default minimalnl Gallery uses the R2 index fast path", () => {
  assert.equal(gallery.usesGalleryIndex({ mode: "home" }), true);
  assert.equal(gallery.usesGalleryIndex({ mode: "home", wallet: gallery.HOME }), true);
  assert.equal(gallery.usesGalleryIndex({ mode: "home", wallet: gallery.SECOND.toLowerCase() }), true);
  assert.equal(gallery.usesGalleryIndex({ mode: "home", wallet: "0x" + "11".repeat(20) }), false);
  assert.equal(gallery.usesGalleryIndex({ mode: "mine" }), false);
  assert.equal(gallery.usesGalleryIndex({ mode: "collection" }), false);
  assert.equal(gallery.defaultGalleryWallet(""), true);
});

test("Gallery refined levels still follow the badge tiers", () => {
  const items = [pix(1, 1_500_000), pix(2, 4_200_000), pix(3, 250_000), pix(4, 0)];
  const refined = bulk.filterWalletPix(items, "refined");
  const enabled = new Set(["1M", "4M"]);
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, enabled)).map((item) => item.seed),
    ["1", "2"],
  );
  assert.equal(bulk.passesRefinedLevel(items[2], enabled), false);
  assert.equal(bulk.passesRefinedLevel(items[3], enabled), false);
});

test("Gallery maps 1F63 to Vault and 7070 to Studio in any case", () => {
  assert.equal(gallery.galleryWalletLabel(gallery.SECOND), "Vault");
  assert.equal(gallery.galleryWalletLabel(gallery.SECOND.toLowerCase()), "Vault");
  assert.equal(gallery.galleryWalletLabel("1F63"), "Vault");
  assert.equal(gallery.galleryWalletLabel(gallery.HOME), "Studio");
  assert.equal(gallery.galleryWalletLabel(gallery.HOME.toLowerCase()), "Studio");
  assert.equal(gallery.galleryWalletLabel("7070"), "Studio");
  assert.equal(gallery.galleryWalletLabel("0x" + "11".repeat(20)), "");
  assert.equal(gallery.galleryWalletKey({ wallet: gallery.SECOND.toUpperCase().replace("0X", "0x") }), "vault");
  assert.equal(gallery.galleryWalletKey({ source: "7070" }), "studio");
});

test("Gallery wallet filter keeps All, Vault and Studio apart", () => {
  const items = [
    { seed: "1", liveIters: 1_200_000, wallet: gallery.HOME },
    { seed: "2", liveIters: 800_000, wallet: gallery.SECOND },
    { seed: "3", liveIters: 2_000_000, source: "1F63" },
    { seed: "4", liveIters: 0, wallet: gallery.HOME },
  ];
  assert.deepEqual(gallery.galleryWalletCounts(items), { all: 3, vault: 2, studio: 1 });
  assert.deepEqual(items.filter((item) => gallery.passesGalleryWallet(item, "all")).map((item) => item.seed), ["1", "2", "3", "4"]);
  assert.deepEqual(items.filter((item) => gallery.passesGalleryWallet(item, "vault")).map((item) => item.seed), ["2", "3"]);
  assert.deepEqual(items.filter((item) => gallery.passesGalleryWallet(item, "studio")).map((item) => item.seed), ["1", "4"]);
  assert.equal(gallery.passesGalleryWallet(items[0], "Vault"), false);
});

test("Gallery Other holds every refined piece outside the named milestone pills", () => {
  const items = [pix(1, 1_500_000), pix(2, 4_200_000), pix(3, 250_000), pix(4, 950_000), pix(5, 0)];
  const refined = bulk.filterWalletPix(items, "refined");
  assert.deepEqual(bulk.REFINED_LEVELS, ["1M", "2M", "3M", "4M", "7M", "10M", "20M", "42M", "100M", "250M", "500M", "1B", "Other"]);
  assert.equal(bulk.refinedLevel(250_000), "Other");
  assert.equal(bulk.refinedLevel(950_000), "Other");
  const onlyOther = new Set(["Other"]);
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, onlyOther)).map((item) => item.seed),
    ["3", "4"],
  );
  const milestones = new Set(["1M", "2M", "3M", "4M", "7M", "10M", "20M", "42M", "100M", "250M", "500M", "1B"]);
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, milestones)).map((item) => item.seed),
    ["1", "2"],
  );
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, new Set())).map((item) => item.seed),
    [],
  );
  const all = new Set(bulk.REFINED_LEVELS);
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, all)).map((item) => item.seed),
    ["1", "2", "3", "4"],
  );
});

test("higher iteration milestones filter and sort above 10M", () => {
  const items = [
    pix(1, 10_000_000),
    pix(2, 20_000_000),
    pix(3, 42_000_000),
    pix(4, 100_000_000),
    pix(5, 250_000_000),
    pix(6, 500_000_000),
    pix(7, 1_000_000_000),
    pix(8, 2_332_577_000),
  ];
  assert.equal(bulk.refinedLevel(10_000_000), "10M");
  assert.equal(bulk.refinedLevel(19_999_999), "10M");
  assert.equal(bulk.refinedLevel(20_000_000), "20M");
  assert.equal(bulk.refinedLevel(41_999_999), "20M");
  assert.equal(bulk.refinedLevel(42_000_000), "42M");
  assert.equal(bulk.refinedLevel(99_999_999), "42M");
  assert.equal(bulk.refinedLevel(100_000_000), "100M");
  assert.equal(bulk.refinedLevel(249_999_999), "100M");
  assert.equal(bulk.refinedLevel(250_000_000), "250M");
  assert.equal(bulk.refinedLevel(499_999_999), "250M");
  assert.equal(bulk.refinedLevel(500_000_000), "500M");
  assert.equal(bulk.refinedLevel(999_999_999), "500M");
  assert.equal(bulk.refinedLevel(1_000_000_000), "1B");
  assert.deepEqual(
    items.filter((item) => bulk.passesRefinedLevel(item, new Set(["20M"]))).map((item) => item.seed),
    ["2"],
  );
  assert.deepEqual(
    items.filter((item) => bulk.passesRefinedLevel(item, new Set(["42M", "1B"]))).map((item) => item.seed),
    ["3", "7", "8"],
  );
  assert.deepEqual(
    bulk.sortWalletPix(items, "refined").map((item) => item.seed),
    ["8", "7", "6", "5", "4", "3", "2", "1"],
  );
});

test("Gallery All toggles every iteration pill on or off together", () => {
  const full = new Set(bulk.REFINED_LEVELS);
  assert.equal(bulk.refinedLevelsAllOn(full), true);
  assert.deepEqual(bulk.nextAllRefinedLevels(full), []);
  const none = new Set();
  assert.equal(bulk.refinedLevelsAllOn(none), false);
  assert.deepEqual(bulk.nextAllRefinedLevels(none), bulk.REFINED_LEVELS);
  const withoutOther = new Set(["1M", "2M", "3M", "4M", "7M", "10M", "20M", "42M", "100M", "250M", "500M", "1B"]);
  assert.equal(bulk.refinedLevelsAllOn(withoutOther), false);
  assert.deepEqual(bulk.nextAllRefinedLevels(withoutOther), bulk.REFINED_LEVELS);
  const withoutHigh = new Set(["1M", "2M", "3M", "4M", "7M", "10M", "Other"]);
  assert.equal(bulk.refinedLevelsAllOn(withoutHigh), false);
  assert.deepEqual(bulk.nextAllRefinedLevels(withoutHigh), bulk.REFINED_LEVELS);
  const restored = new Set(bulk.nextAllRefinedLevels(withoutOther));
  const items = [pix(1, 1_500_000), pix(2, 4_200_000), pix(3, 250_000), pix(4, 42_000_000), pix(5, 1_000_000_000)];
  assert.deepEqual(
    items.filter((item) => bulk.passesRefinedLevel(item, restored)).map((item) => item.seed),
    ["1", "2", "3", "4", "5"],
  );
  assert.deepEqual(
    items.filter((item) => bulk.passesRefinedLevel(item, new Set(bulk.nextAllRefinedLevels(full)))).map((item) => item.seed),
    [],
  );
  const wallet = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "wallet.js"), "utf8");
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "style.css"), "utf8");
  assert.match(wallet, /B\.REFINED_LEVELS\.filter\(k=>counts\[k\]>0\)/);
  assert.match(wallet, /Hide all/);
  assert.match(wallet, /Show all/);
  assert.match(css, /\.refined-20m \{/);
  assert.match(css, /\.refined-42m \{/);
  assert.match(css, /\.refined-100m \{/);
  assert.match(css, /\.refined-250m \{/);
  assert.match(css, /\.refined-500m \{/);
  assert.match(css, /\.refined-1b \{/);
  assert.match(css, /--ref-20m:/);
  assert.match(css, /--ref-42m:/);
  assert.match(css, /--ref-1b:/);
});
