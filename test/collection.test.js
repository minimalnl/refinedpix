const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");
const gallery = require("../gallery.js");

const TOP = "0x0000000000000000000000000b3379e37ed948f333c7b93282fdebf56959c4b9";
const SECOND = "0x0000000000000000000000006834732a370cd73afb5e9dd16a6e3c457f8056a7";
const CATALOG_ONLY = "0x0000000000000000000000004c93e7c39ae5c55da3791276b236ef6c98dfc342";
const EXTRA = "0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function catalogFixture() {
  return {
    block: "0x898746",
    rows: [
      ["4c93e7c39ae5c55da3791276b236ef6c98dfc342", 0, 66670051, 4989, 0],
      ["0b3379e37ed948f333c7b93282fdebf56959c4b9", 2432064970, 2000000000, 2983, 0],
      ["6834732a370cd73afb5e9dd16a6e3c457f8056a7", 269956811, 1126847150, 2343, 1],
      ["9f4412348c4b7e34c35bacc3de1227d0c965704c", 1641113999, 0, 0, 0],
    ],
  };
}

function indexFixture() {
  return {
    version: 1,
    updatedAt: "2026-12-29T15:09:00Z",
    block: 9077860,
    count: 2,
    minIterations: 4000000,
    maxIterations: 2332577000,
    items: [
      {
        tokenId: TOP.toUpperCase().replace("0X", "0x"),
        number: 2432064970,
        iterations: 2332577000,
        gasUsed: 123456789,
        gasPerIter: 3210,
        owner: "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD",
        listed: false,
      },
      {
        tokenId: SECOND,
        number: 269956811,
        iterations: 1126847150,
        gasUsed: 2640202872450,
        owner: "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f",
        listed: true,
      },
    ],
  };
}

test("All Burnt Pix R2 URLs use the lowercase full token id", () => {
  assert.equal(
    bulk.collectionPreviewUrl("https://media.refinedpix.com", TOP.toUpperCase().replace("0X", "0x")),
    "https://media.refinedpix.com/all/" + TOP + ".webp",
  );
  assert.equal(bulk.collectionPreviewUrl("https://media.refinedpix.com/", TOP).endsWith(".webp"), true);
  assert.equal(bulk.collectionPreviewUrl("https://media.refinedpix.com", "0xabc"), "");
  assert.equal(bulk.collectionIndexUrl("https://media.refinedpix.com"), "https://media.refinedpix.com/all/index.json");
  assert.equal(bulk.collectionIndexUrl("https://media.refinedpix.com/"), "https://media.refinedpix.com/all/index.json");
  assert.equal(gallery.usesCollectionIndex({ mode: "collection" }), true);
  assert.equal(gallery.usesCollectionIndex({ mode: "home" }), false);
  assert.equal(gallery.usesCollectionIndex({ mode: "mine" }), false);
});

test("all/index.json rows keep cached facts and derive missing gas", () => {
  const indexed = gallery.normalizeCollectionIndex(indexFixture());
  assert.equal(indexed.count, 2);
  assert.equal(indexed.block, 9077860);
  assert.equal(indexed.items[0].tokenId, TOP);
  assert.equal(indexed.items[0].seed, "2432064970");
  assert.equal(indexed.items[0].liveIters, 2332577000);
  assert.equal(indexed.items[0].gasPerIter, 3210);
  assert.equal(indexed.items[0].listed, false);
  assert.equal(indexed.items[0].r2, true);
  assert.equal(indexed.items[1].gasPerIter, 2343);
  assert.equal(indexed.items[1].listed, true);
  assert.equal(gallery.normalizeCollectionIndex({ items: [] }), null);
  assert.equal(gallery.normalizeCollectionIndex(null), null);
  assert.equal(gallery.normalizeCollectionIndex({ items: [{ tokenId: "0xnope" }] }), null);
});

test("all/index.json merges with catalog.json without truncating the list", () => {
  const indexed = gallery.normalizeCollectionIndex(indexFixture());
  const merged = gallery.mergeCollectionCatalog(indexed, catalogFixture());
  assert.equal(merged.length, 4);
  assert.deepEqual(merged.map((item) => item.tokenId), [TOP, SECOND, CATALOG_ONLY, "0x0000000000000000000000009f4412348c4b7e34c35bacc3de1227d0c965704c"]);
  assert.equal(merged[0].liveIters, 2332577000);
  assert.equal(merged[0].gasPerIter, 3210);
  assert.equal(merged[0].r2, true);
  assert.equal(merged[1].listed, true);
  assert.equal(merged[1].r2, true);
  assert.equal(merged[2].seed, "0");
  assert.equal(merged[2].liveIters, 66670051);
  assert.equal(merged[2].r2, undefined);
  assert.equal(
    gallery.collectionImageUrl("https://media.refinedpix.com", merged[0]),
    "https://media.refinedpix.com/all/" + TOP + ".webp",
  );
  assert.equal(gallery.collectionImageUrl("https://media.refinedpix.com", merged[2]), "");
});

test("a missing all/index.json falls back to the catalog snapshot", () => {
  const catalog = catalogFixture();
  const fallback = gallery.mergeCollectionCatalog(gallery.normalizeCollectionIndex(null), catalog);
  assert.equal(fallback.length, 4);
  assert.equal(fallback[0].tokenId, CATALOG_ONLY);
  assert.equal(fallback.every((item) => !item.r2), true);
  assert.equal(gallery.collectionImageUrl("https://media.refinedpix.com", fallback[1]), "");
  const appended = gallery.appendCollectionTokens(fallback, [TOP, EXTRA, "0xnope"]);
  assert.equal(appended.length, 5);
  assert.equal(appended[4].tokenId, EXTRA);
  assert.equal(appended[4].seed, "");
});
