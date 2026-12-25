const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");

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
});

test("Gallery refined levels still follow the badge tiers", () => {
  const items = [pix(1, 1_500_000), pix(2, 4_200_000), pix(3, 250_000), pix(4, 0)];
  const refined = bulk.filterWalletPix(items, "refined");
  const enabled = new Set(["1M", "4M"]);
  assert.deepEqual(
    refined.filter((item) => bulk.passesRefinedLevel(item, enabled)).map((item) => item.seed),
    ["1", "2", "3"],
  );
  assert.equal(bulk.passesRefinedLevel(items[3], enabled), false);
});
