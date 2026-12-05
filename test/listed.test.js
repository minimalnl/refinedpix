const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");
const listed = require("../listed.js");

const MARK = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
const OTHER = "0x47dfc64582f7a5c30413cb428436d77c1a69ddf0";
const TOKEN_75 = "0x00000000000000000000000026c8899b1ddd94a50b1f792283b03cef9a00fb84";
const TOKEN_CHEAP = "0x000000000000000000000000d0f052ff10f34b42a0084b1faf42fac3b1894b7f";
const TOKEN_NEW = "0x0000000000000000000000000302edcf57b5617020b0b7f526ee27738ef144e2";

function row(listingId, price, seller, extra) {
  return {
    listingId,
    price,
    decimals: 18,
    symbol: "LYX",
    seller,
    url: `https://hup.social/nfts/42/${listingId}`,
    ...extra,
  };
}

function feed() {
  return {
    updatedAt: "2026-11-30T09:34:34.668Z",
    count: 3,
    listings: {
      [TOKEN_75]: row(1724, "75000000000000000000", MARK),
      [TOKEN_CHEAP]: row(1326, "1000000000000000000", OTHER),
      [TOKEN_NEW]: row(1842, "25000000000000000000", MARK, { referralBps: 250 }),
      nope: row(1, "1000000000000000000", MARK),
      [TOKEN_75.slice(0, -1) + "0"]: { listingId: 9, seller: MARK },
      ["0x" + "ab".repeat(32)]: row(0, "1000000000000000000", MARK),
      ["0x" + "cd".repeat(32)]: row(8, "1000000000000000000", MARK, { status: 0 }),
    },
  };
}

test("live listing fields become cards with a Hup buy link", () => {
  const items = listed.parseListings(feed());
  assert.equal(items.length, 3);
  const mark = items.find((item) => item.tokenId === TOKEN_75);
  assert.equal(mark.listingId, "1724");
  assert.equal(mark.price, "75000000000000000000");
  assert.equal(mark.decimals, 18);
  assert.equal(mark.symbol, "LYX");
  assert.equal(mark.seller, MARK.toLowerCase());
  assert.equal(mark.referralBps, null);
  assert.equal(mark.fractal, "0x26c8899b1ddd94a50b1f792283b03cef9a00fb84");
  assert.equal(mark.url, "https://hup.social/nfts/42/1724");
  assert.equal(listed.priceLabel(mark), "75 LYX");
  assert.equal(listed.buyHref(mark.listingId), mark.url);
  const withBps = items.find((item) => item.listingId === "1842");
  assert.equal(withBps.referralBps, 250);
  assert.equal(listed.priceLabel(withBps), "25 LYX");
});

test("price text matches the shared LYX formatter", () => {
  for (const wei of ["1000000000000000000", "4200000000000000000", "75000000000000000000", "125000000000000000000"]) {
    assert.equal(listed.formatAmount(wei, 18), bulk.formatLyxAmount(wei));
  }
  assert.equal(listed.priceLabel({ price: "4200000000000000000", decimals: 18, symbol: "LYX" }), "4.2 LYX");
});

test("Mark, Mine, and price sorts use seller, wei, and listing id", () => {
  const items = listed.parseListings(feed());
  assert.deepEqual(listed.filterListings(items, "mark").map((item) => item.listingId), ["1724", "1842"]);
  assert.deepEqual(
    listed.filterListings(items, "mine", OTHER).map((item) => item.listingId),
    ["1326"],
  );
  assert.deepEqual(listed.filterListings(items, "mine", "").map((item) => item.listingId), []);
  assert.deepEqual(
    listed.sortListings(items, "price-asc").map((item) => item.listingId),
    ["1326", "1842", "1724"],
  );
  assert.deepEqual(
    listed.sortListings(items, "price-desc").map((item) => item.listingId),
    ["1724", "1842", "1326"],
  );
  assert.deepEqual(
    listed.sortListings(items, "newest").map((item) => item.listingId),
    ["1842", "1724", "1326"],
  );
  const tied = listed.parseListings({
    listings: {
      ["0x" + "11".repeat(32)]: row(10, "5000000000000000000", OTHER),
      ["0x" + "22".repeat(32)]: row(40, "5000000000000000000", OTHER),
    },
  });
  assert.deepEqual(listed.sortListings(tied, "price-asc").map((item) => item.listingId), ["40", "10"]);
});

test("archive WebP paths follow the refinement preview and reject unsafe names", () => {
  const [item] = listed.parseListings({
    listings: { [TOKEN_75]: row(1724, "75000000000000000000", MARK) },
  });
  const map = listed.indexArchive([{
    id: "blok01",
    items: [{
      tokenId: TOKEN_75.toUpperCase(),
      seed: 207875068,
      images: {
        "1m": "img/207875068_1m.webp",
        "5m": "img/207875068_5m.webp",
        "10m": "../secret.webp",
      },
    }],
  }]);
  assert.equal(listed.applyArchive([item], map), 1);
  assert.equal(item.seed, "207875068");
  assert.equal(listed.labelFor(item), "207875068");
  assert.equal(
    listed.mediaSrc(item, "https://media.refinedpix.com"),
    "https://media.refinedpix.com/blocks/blok01/img/207875068_1m.webp",
  );
  item.liveIters = 4_000_000;
  assert.equal(listed.previewKeys(4_000_000)[0], bulk.previewKeysFor(4_000_000)[0]);
  assert.equal(
    listed.mediaSrc(item, "https://media.refinedpix.com/"),
    "https://media.refinedpix.com/blocks/blok01/img/207875068_5m.webp",
  );
  item.images = { "10m": "../secret.webp", "1m": "/etc/passwd" };
  item.liveIters = 0;
  assert.equal(listed.mediaSrc(item, "https://media.refinedpix.com/"), "");
  item.blockId = "../blok";
  item.images = { "1m": "img/ok.webp" };
  assert.equal(listed.mediaSrc(item, "https://media.refinedpix.com/"), "");
});

test("All listings stay paged until Load more", () => {
  const many = [];
  for (let i = 0; i < 30; i++) many.push({ listingId: String(i + 1) });
  assert.equal(listed.pageSlice(many, 24, 24).length, 24);
  assert.equal(listed.pageSlice(many, 24, 48).length, 30);
  assert.equal(listed.pageSlice(many, 24, 0).length, 24);
  assert.equal(listed.pageSlice(listed.parseListings(feed()), 24, 24).length, 3);
});

test("gas/iter is copied from the Schatkamer row for that token, else that seed", () => {
  const token = "0x" + "ab".repeat(32);
  const [item] = listed.parseListings({
    listings: { [token]: row(9, "1000000000000000000", MARK) },
  });
  const archive = listed.indexArchive([
    {
      id: "eerste_1m_01",
      items: [{ seed: "2980557054", gasPerIter: 1111, tier: "Common" }],
    },
    {
      id: "blok06",
      items: [{
        seed: "0002980557054",
        tokenId: token.toUpperCase(),
        gasPerIter: 2637,
        tier: "Legendary",
        images: { "1m": "img/2980557054_1m.webp" },
      }],
    },
  ]);
  assert.equal(listed.applyArchive([item], archive), 1);
  assert.equal(item.seed, "2980557054");
  assert.equal(item.gasPerIter, 2637);
  assert.equal(item.tier, "Legendary");
  assert.equal(listed.labelFor(item), "2980557054");
  assert.equal(String(item.gasPerIter).includes("#"), false);

  const seedOnly = { tokenId: "0x" + "cd".repeat(32), seed: "311614" };
  const eerste = listed.indexArchive([{
    id: "eerste_1m_01",
    items: [{ seed: 311614, gasPerIter: 2795, tier: "Legendary", images: { "10m": "img/311614_10m.webp" } }],
  }]);
  assert.equal(listed.applyArchive([seedOnly], eerste), 1);
  assert.equal(seedOnly.gasPerIter, 2795);
  assert.equal(seedOnly.blockId, "eerste_1m_01");
  assert.equal(bulk.archiveMatch(eerste, { tokenId: "0x" + "cd".repeat(20), seed: "0311614" }).gasPerIter, 2795);
});

test("a missing seed falls back to a short fractal hex", () => {
  const [item] = listed.parseListings({
    listings: { [TOKEN_75]: row(1724, "75000000000000000000", MARK) },
  });
  assert.equal(listed.labelFor(item), "0x26c8…fb84");
});
