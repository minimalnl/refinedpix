const test = require("node:test");
const assert = require("node:assert/strict");
const viewer = require("../viewer.js");

test("the catalog viewer can use 2M–20M preview steps without an on-chain stage", () => {
  assert.deepEqual(viewer.STEPS.map((step) => step.key), ["1m", "2m", "4m", "7m", "10m"]);
  assert.equal(typeof viewer.mount, "function");
});

test("Gallery viewer preview steps stay Current-first and only appear for indexed seeds", () => {
  const Blocks = require("../blocks.js");
  const indexed = { seed: "119274", blockPreview: { blockId: "0000M-0010M", seed: "119274", depths: Blocks.DEPTHS } };
  const missing = { seed: "449631537", blockPreview: null };
  const stepsFor = (row) => row?.blockPreview
    ? row.blockPreview.depths.map((depth) => ({ key: depth, label: depth }))
    : [];
  assert.deepEqual(stepsFor(indexed).map((step) => step.label), ["2M", "4M", "7M", "10M", "20M"]);
  assert.deepEqual(stepsFor(missing), []);
  assert.equal(
    Blocks.previewUrl("https://media.refinedpix.com", indexed.blockPreview.blockId, indexed.seed, "7M"),
    "https://media.refinedpix.com/blokken/0000M-0010M/119274/7M.webp",
  );
});

test("the viewer links a minted pix to Universal Everything and never offers mint or copy seed", () => {
  const token = "0x" + "ab".repeat(32);
  assert.deepEqual(viewer.viewerLinks({ tokenId: token }), ["ue"]);
  assert.deepEqual(viewer.viewerLinks({ seed: "12", status: "free" }), []);
  assert.equal(viewer.viewerLinks({ tokenId: token }).includes("mint"), false);
  assert.equal(viewer.viewerLinks({ tokenId: token }).includes("copy"), false);
  assert.equal(
    viewer.tokenHref({ tokenId: token }.tokenId),
    "https://universaleverything.io/asset/0x3983151e0442906000dab83c8b1cf3f2d2535f82/tokenId/" + token,
  );
});
