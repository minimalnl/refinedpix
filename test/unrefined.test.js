const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");

function minted(seed, extra) {
  return {
    seed: String(seed),
    status: "mark",
    tokenId: "0x" + String(seed).padStart(64, "0"),
    ...extra,
  };
}

function seeds(result) {
  return result.picked.map((item) => item.seed);
}

test("refined tiers match the badge thresholds", () => {
  assert.equal(bulk.refinedTier(0), null);
  assert.equal(bulk.refinedTier(999_999), null);
  assert.equal(bulk.refinedTier(1_000_000), "1M");
  assert.equal(bulk.refinedTier(1_999_999), "1M");
  assert.equal(bulk.refinedTier(2_000_000), "2M");
  assert.equal(bulk.refinedTier(2_999_999), "2M");
  assert.equal(bulk.refinedTier(3_000_000), "3M");
  assert.equal(bulk.refinedTier(3_999_999), "3M");
  assert.equal(bulk.refinedTier(4_000_000), "4M");
  assert.equal(bulk.refinedTier(6_999_999), "4M");
  assert.equal(bulk.refinedTier(7_000_000), "7M");
  assert.equal(bulk.refinedTier(9_999_999), "7M");
  assert.equal(bulk.refinedTier(10_000_000), "10M");
  assert.equal(bulk.refinedTier(19_999_999), "10M");
  assert.equal(bulk.refinedTier(20_000_000), "20M");
  assert.equal(bulk.refinedTier(41_999_999), "20M");
  assert.equal(bulk.refinedTier(42_000_000), "42M");
  assert.equal(bulk.refinedTier(99_999_999), "42M");
  assert.equal(bulk.refinedTier(100_000_000), "100M");
  assert.equal(bulk.refinedTier(249_999_999), "100M");
  assert.equal(bulk.refinedTier(250_000_000), "250M");
  assert.equal(bulk.refinedTier(499_999_999), "250M");
  assert.equal(bulk.refinedTier(500_000_000), "500M");
  assert.equal(bulk.refinedTier(999_999_999), "500M");
  assert.equal(bulk.refinedTier(1_000_000_000), "1B");
  assert.equal(bulk.refinedTier(2_332_577_000), "1B");
  assert.equal(bulk.refinedTier(null), null);
  assert.equal(bulk.refinedTier("nope"), null);
  assert.equal(bulk.refinedMark(400_000), null);
  assert.equal(bulk.refinedMark(40_000), null);
  assert.equal(bulk.refinedMark(950_000), null);
  assert.equal(bulk.refinedMark(1_000_000).label, "1M");
  assert.equal(bulk.refinedMark(20_000_000).label, "20M");
  assert.equal(bulk.refinedMark(42_000_000).label, "42M");
  assert.equal(bulk.refinedMark(100_000_000).label, "100M");
  assert.equal(bulk.refinedMark(250_000_000).label, "250M");
  assert.equal(bulk.refinedMark(500_000_000).label, "500M");
  assert.equal(bulk.refinedMark(1_000_000_000).label, "1B");
  assert.equal(bulk.refinedMark(0), null);
  assert.equal(bulk.refinedLevel(950_000), "Other");
  assert.equal(bulk.refinedLevel(1_000_000), "1M");
  assert.equal(bulk.refinedLevel(20_000_000), "20M");
  assert.equal(bulk.refinedLevel(42_000_000), "42M");
  assert.equal(bulk.refinedLevel(0), null);
});

test("confirmed zero is unrefined, a badge count is refined, and a gap is partial", () => {
  assert.deepEqual(bulk.refinementOf(minted(1, { liveIters: 0 })), { kind: "unrefined", iterations: 0 });
  assert.deepEqual(bulk.refinementOf(minted(2, { liveIters: 1_000_000 })), { kind: "refined", iterations: 1_000_000 });
  assert.deepEqual(bulk.refinementOf(minted(3, { liveIters: 2_000_000 })), { kind: "refined", iterations: 2_000_000 });
  assert.deepEqual(bulk.refinementOf(minted(4, { liveIters: 7_500_000 })), { kind: "refined", iterations: 7_500_000 });
  assert.deepEqual(bulk.refinementOf(minted(5, { liveIters: 500_000 })), { kind: "partial", iterations: 500_000 });
  assert.deepEqual(bulk.refinementOf(minted(6, { liveIters: "0" })), { kind: "unrefined", iterations: 0 });
});

test("a missing on-chain count is unknown, even when the card has not loaded yet", () => {
  assert.deepEqual(bulk.refinementOf(minted(1)), { kind: "unknown", iterations: null });
  assert.deepEqual(bulk.refinementOf(minted(2, { liveIters: null })), { kind: "unknown", iterations: null });
  assert.deepEqual(bulk.refinementOf(minted(3, { liveIters: undefined })), { kind: "unknown", iterations: null });
  assert.deepEqual(bulk.refinementOf({ seed: "9", status: "mark", tokenId: "0x01" }), {
    kind: "unknown",
    iterations: null,
  });
});

test("index iteration fields count, and on-chain liveIters wins", () => {
  assert.equal(bulk.refinementOf(minted(1, { iterations: 0 })).kind, "unrefined");
  assert.equal(bulk.refinementOf(minted(2, { iters: 0 })).kind, "unrefined");
  assert.equal(bulk.refinementOf(minted(3, { currentIterations: 0 })).kind, "unrefined");
  assert.equal(bulk.refinementOf(minted(4, { currentIterations: 1_000_000 })).kind, "refined");
  assert.equal(bulk.refinementOf(minted(5, { iterations: 2_000_000 })).kind, "refined");
  assert.equal(bulk.refinementOf(minted(6, { refined: true })).kind, "refined");
  assert.equal(bulk.refinementOf(minted(7, { refined: "1M" })).kind, "refined");
  assert.equal(bulk.refinementOf(minted(8, { refined: "7M" })).kind, "refined");
  assert.equal(bulk.refinementOf(minted(9, { refined: 0 })).kind, "unrefined");
  assert.equal(bulk.refinementOf(minted(10, { refined: false })).kind, "unknown");
  assert.equal(bulk.refinementOf(minted(11, { refined: "false" })).kind, "unknown");
  assert.deepEqual(
    bulk.refinementOf(minted(12, { liveIters: 0, currentIterations: 2_000_000 })),
    { kind: "unrefined", iterations: 0 },
  );
  assert.deepEqual(
    bulk.refinementOf(minted(13, { liveIters: 1_000_000, iterations: 0, currentIterations: 0 })),
    { kind: "refined", iterations: 1_000_000 },
  );
  assert.equal(bulk.refinementOf(minted(14, { liveIters: 250_000, currentIterations: 0 })).kind, "partial");
});

test("pickUnrefined keeps minted, unlisted, confirmed-zero items only", () => {
  const listed = minted("listed", { liveIters: 0 });
  const items = [
    { seed: "free", status: "free", currentIterations: 0 },
    minted("zero", { liveIters: 0 }),
    minted("badge", { liveIters: 4_000_000 }),
    minted("partial", { liveIters: 12 }),
    minted("unknown"),
    minted("index-zero", { currentIterations: 0 }),
    minted("index-refined", { iters: 2_000_000 }),
    minted("stale-index", { liveIters: 1_000_000, currentIterations: 0 }),
    listed,
    minted("minted-status", { status: "minted", liveIters: 0 }),
  ];
  const result = bulk.pickUnrefined(items, {
    isListed: (item) => item === listed,
  });
  assert.deepEqual(seeds(result), ["zero", "index-zero", "minted-status"]);
  assert.deepEqual(result.skipped, {
    unminted: 1,
    listed: 1,
    refined: 3,
    partial: 1,
    unknown: 1,
  });
});
