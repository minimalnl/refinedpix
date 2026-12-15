const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");
const detail = require("../detail.js");

const FRACTAL = "0x834a35d9bebf43b6fb42187a3d3c9c9b38e691dc";
const TOKEN = "0x" + "0".repeat(24) + FRACTAL.slice(2);

test("the viewer shortens the fractal address and keeps the full token id", () => {
  assert.equal(detail.shortFractal(FRACTAL), "0x834a…e691dc");
  assert.equal(detail.fractalOf({ tokenId: TOKEN }), FRACTAL.toLowerCase());
  assert.equal(detail.fractalOf({ fractal: FRACTAL.toUpperCase() }), FRACTAL.toLowerCase());
  assert.equal(detail.shortFractal("0x1234"), "");
});

test("Untouched drops Refined first and falls back to Number ↑", () => {
  assert.equal(bulk.walletSortForView("untouched", "refined"), "num-asc");
  assert.equal(bulk.walletSortForView("untouched", "gas"), "num-asc");
  assert.equal(bulk.walletSortForView("untouched", "num-desc"), "num-desc");
  assert.equal(bulk.walletSortForView("refined", "refined"), "refined");
  assert.equal(bulk.walletSortForView("all", "num-asc"), "num-asc");
  assert.equal(bulk.walletSortForView("all", "nope"), "refined");
});

test("the number copies without a hash mark", () => {
  const cap = bulk.pixCaption({ seed: "0311614", tokenId: TOKEN });
  assert.equal(cap.text, "311614");
  assert.equal(cap.copy, "311614");
  assert.equal(cap.text.includes("#"), false);
  assert.equal(cap.copy.includes("#"), false);
});

test("number sort orders the seed and leaves gaps last", () => {
  const id = (n) => "0x" + n.toString(16).padStart(64, "0");
  const rows = [
    { tokenId: id(1), seed: "1500000" },
    { tokenId: id(2), seed: "311614" },
    { tokenId: id(3), seed: "900001" },
    { tokenId: id(4), seed: "" },
  ];
  assert.deepEqual(bulk.sortWalletPix(rows, "num-asc").map((item) => item.seed), ["311614", "900001", "1500000", ""]);
  assert.deepEqual(bulk.sortWalletPix(rows, "num-desc").map((item) => item.seed), ["1500000", "900001", "311614", ""]);
});

test("previews accept chain SVG and IPFS, and refuse the removed hosts", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';
  assert.equal(bulk.safePreview(svg), svg);
  assert.equal(bulk.safePreview("ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"), "https://ipfs.io/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi");
  assert.equal(bulk.safePreview("https://ipfs.io/ipfs/bafy"), "https://ipfs.io/ipfs/bafy");
  assert.equal(bulk.safePreview("https://media.refinedpix.com/blocks/blok01/img/a.webp"), "");
  assert.equal(bulk.safePreview("https://hup.refinedpix.com/"), "");
  assert.equal(bulk.safePreview("https://cdn.media.refinedpix.com/a.webp"), "");
  assert.equal(bulk.safePreview(""), "");
});
