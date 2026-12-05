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
  assert.equal(bulk.walletSortForView("untouched", "gas"), "gas");
  assert.equal(bulk.walletSortForView("untouched", "num-desc"), "num-desc");
  assert.equal(bulk.walletSortForView("refined", "refined"), "refined");
  assert.equal(bulk.walletSortForView("all", "num-asc"), "num-asc");
  assert.equal(bulk.walletSortForView("all", "nope"), "refined");
});

test("the viewer opens on 10M and falls back to the highest file", () => {
  assert.equal(bulk.bestPreviewKey({ "1m": "img/a_1m.webp", "10m": "img/a_10m.webp" }), "10m");
  assert.equal(bulk.bestPreviewKey({ "2m": "img/a_2m.webp", "5m": "img/a_5m.webp", "10m": "../secret.webp" }), "5m");
  assert.equal(bulk.bestPreviewKey({ "1m": "/etc/passwd" }), "");
  assert.equal(bulk.bestPreviewKey(null), "");
});
