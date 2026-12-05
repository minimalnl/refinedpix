const test = require("node:test");
const assert = require("node:assert/strict");
require("../bulk.js");
const viewer = require("../viewer.js");

test("the viewer opens on the best preview, and 10M when there is none", () => {
  assert.equal(viewer.preferredIter({ images: { "1m": "a.webp", "10m": "b.webp" } }), "10m");
  assert.equal(viewer.preferredIter({ images: { "2m": "a.webp" } }), "2m");
  assert.equal(viewer.preferredIter({ images: null }), "10m");
  assert.equal(viewer.preferredIter(null), "10m");
});

test("the viewer chooses the same sale control and links as the Schatkamer", () => {
  const token = "0x" + "ab".repeat(32);
  const listing = { price: "1000000000000000000", decimals: 18, symbol: "LYX", url: "https://hup.social/nfts/42/1" };
  assert.deepEqual(viewer.decidePanel({ status: "mark", tokenId: token }, listing, true), {
    sale: "price",
    links: ["ue", "hup", "email"],
  });
  assert.deepEqual(viewer.decidePanel({ status: "mark", tokenId: token }, null, true), {
    sale: "for-sale",
    links: ["ue", "hup", "list"],
  });
  assert.deepEqual(viewer.decidePanel({ status: "mark", tokenId: token }, null, false), {
    sale: "for-sale",
    links: ["ue", "hup"],
  });
  assert.deepEqual(viewer.decidePanel({ status: "minted", tokenId: token }, null, false), {
    sale: "minted",
    links: ["ue"],
  });
  assert.deepEqual(viewer.decidePanel({ status: "free", seed: "12" }, null, false), {
    sale: "",
    links: ["copy", "mint"],
  });
});

test("List on Hup uses the collection token page", () => {
  const token = "0x" + "CD".repeat(32);
  assert.equal(
    viewer.hupListHref({ tokenId: token }),
    "https://hup.social/nfts/42/collection/0x3983151e0442906000dab83c8b1cf3f2d2535f82/" + token.toLowerCase(),
  );
});
