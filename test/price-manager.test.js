const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");

const HUP = "0x4bad88a02d8a4926fE50F69A12A3e095E433CEc0";
const PIX = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
const SELLER = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
const TOKEN = "0x000000000000000000000000aef2cc3e51366b2fa864ba6518dcf12f8fa1443f";

// Golden calldata from ethers v6 for HupTrade updateListing, cancelListing,
// list, authorizeOperator, and one executeBatch of all four.
const UPDATE = "0xa95ee876000000000000000000000000000000000000000000000000000000000000072100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004e1003b28d92800000000000000000000000000000000000000000000000000000000000000000002";
const CANCEL = "0x305a67a80000000000000000000000000000000000000000000000000000000000000721";
const LIST = "0x42932a060000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f82000000000000000000000000aef2cc3e51366b2fa864ba6518dcf12f8fa1443f000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002b5e3af16b18800000000000000000000000000000000000000000000000000000000000000000000";
const AUTH = "0x86a10ddd0000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000aef2cc3e51366b2fa864ba6518dcf12f8fa1443f00000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000000000";
const BATCH = "0x318584520000000000000000000000000000000000000000000000000000000000000080000000000000000000000000000000000000000000000000000000000000012000000000000000000000000000000000000000000000000000000000000001c000000000000000000000000000000000000000000000000000000000000002600000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000040000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec00000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f820000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec00000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000008000000000000000000000000000000000000000000000000000000000000001600000000000000000000000000000000000000000000000000000000000000220000000000000000000000000000000000000000000000000000000000000036000000000000000000000000000000000000000000000000000000000000000a4a95ee876000000000000000000000000000000000000000000000000000000000000072100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004e1003b28d9280000000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000008486a10ddd0000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000aef2cc3e51366b2fa864ba6518dcf12f8fa1443f0000000000000000000000000000000000000000000000000000000000000060000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010442932a060000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f82000000000000000000000000aef2cc3e51366b2fa864ba6518dcf12f8fa1443f000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002b5e3af16b18800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000024305a67a8000000000000000000000000000000000000000000000000000000000000072100000000000000000000000000000000000000000000000000000000";

function id(n) {
  return "0x" + n.toString(16).padStart(64, "0");
}

test("price selectors match the verified HupTrade and Burnt Pix contracts", () => {
  assert.equal(bulk.SEL.updateListing, "0xa95ee876");
  assert.equal(bulk.SEL.cancelListing, "0x305a67a8");
  assert.equal(bulk.SEL.getListing, "0x107a274a");
  assert.equal(bulk.SEL.tokenIdsOf, "0xa3b261f2");
  assert.equal(bulk.SEL.image, "0xf3ccaac0");
  assert.equal(bulk.LISTING_ACTIVE, 1);
  assert.equal(bulk.PRICE_OPS, 12);
});

test("updateListing preserves referral bps and prices in native LYX", () => {
  assert.equal(bulk.encodeUpdateListing({
    listingId: 1825,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price: 90n * 10n ** 18n,
    referralBps: 2n,
  }), UPDATE);
  assert.equal(UPDATE.slice(0, 10), "0xa95ee876");
  assert.throws(() => bulk.encodeUpdateListing({
    listingId: 1,
    price: 0n,
    referralBps: 0n,
  }), /above 0/);
});

test("cancelListing encodes the listing id", () => {
  assert.equal(bulk.encodeCancelListing(1825), CANCEL);
  assert.equal(CANCEL.slice(0, 10), "0x305a67a8");
});

test("mixed batch encodes updateListing, authorizeOperator, list, and cancelListing", () => {
  const prepared = bulk.preparePriceChanges([
    { kind: "update", tokenId: TOKEN, listingId: 1825, wei: 90n * 10n ** 18n, referralBps: 2n, seed: "1" },
    { kind: "list", tokenId: TOKEN, wei: 50n * 10n ** 18n, referralBps: 0n, seed: "1" },
    { kind: "cancel", tokenId: TOKEN, listingId: 1825, seed: "1" },
  ], { account: SELLER, operators: new Map() });
  assert.equal(prepared.batches.length, 1);
  assert.deepEqual(prepared.batches[0].calls.map((call) => call.kind), ["update", "auth", "list", "cancel"]);
  assert.equal(prepared.batches[0].calls[0].data, UPDATE);
  assert.equal(prepared.batches[0].calls[1].data, AUTH);
  assert.equal(prepared.batches[0].calls[1].to.toLowerCase(), PIX.toLowerCase());
  assert.equal(prepared.batches[0].calls[2].data, LIST);
  assert.equal(prepared.batches[0].calls[2].to.toLowerCase(), HUP.toLowerCase());
  assert.equal(prepared.batches[0].calls[3].data, CANCEL);
  assert.equal(prepared.batches[0].data, BATCH);
  assert.equal(prepared.batches[0].data.slice(0, 10), "0x31858452");
  assert.equal(prepared.steps.filter((step) => step.completes).length, 3);
  assert.equal(prepared.steps[1].completes, false);
});

test("price batches stay within 12 operations and never split an operator grant from its list", () => {
  const lists = [];
  for (let n = 1; n <= 7; n++) lists.push({ kind: "list", tokenId: id(n), wei: 10n * 10n ** 18n });
  const prepared = bulk.preparePriceChanges(lists, { account: SELLER, operators: new Map() });
  assert.deepEqual(prepared.batches.map((batch) => batch.calls.length), [12, 2]);
  for (const batch of prepared.batches) {
    const kinds = batch.calls.map((call) => call.kind);
    for (let i = 0; i < kinds.length; i++) {
      if (kinds[i] === "auth") assert.equal(kinds[i + 1], "list");
    }
    assert.equal(batch.data.slice(0, 10), bulk.SEL.executeBatch);
  }
  const known = new Map([[bulk.tokenKey(id(1)), true]]);
  const one = bulk.preparePriceChanges(
    [{ kind: "list", tokenId: id(1), wei: 10n ** 18n }],
    { account: SELLER, operators: known },
  );
  assert.deepEqual(one.batches[0].calls.map((call) => call.kind), ["list"]);
  const updates = [];
  for (let n = 1; n <= 13; n++) {
    updates.push({ kind: "update", tokenId: id(n), listingId: n, wei: 10n ** 18n, referralBps: 0n });
  }
  const wide = bulk.preparePriceChanges(updates, { account: SELLER, operators: new Map() });
  assert.deepEqual(wide.batches.map((batch) => batch.calls.length), [12, 1]);
});

test("inline drafts describe price updates, new listings, and delists", () => {
  const token = id(9);
  const listed = { tokenId: token, seed: "9", listing: { listingId: 1825, price: 75n * 10n ** 18n, referralBps: 2n } };
  const open = { tokenId: token, seed: "9" };
  assert.equal(bulk.draftChange(listed, { text: "90" }).label, "75 → 90 LYX");
  assert.equal(bulk.draftChange(listed, { text: "90" }).kind, "update");
  assert.equal(bulk.draftChange(listed, { text: "90" }).referralBps, 2n);
  assert.equal(bulk.draftChange(listed, { text: "75" }), null);
  assert.equal(bulk.draftChange(listed, { text: "" }).label, "Delist");
  assert.equal(bulk.draftChange(listed, { delist: true }).kind, "cancel");
  assert.equal(bulk.draftChange(open, { text: "50" }).label, "New · 50 LYX");
  assert.equal(bulk.draftChange(open, { text: "" }), null);
  assert.equal(bulk.draftChange(open, { text: "0" }).kind, "invalid");
  assert.equal(bulk.describePending([
    { kind: "update" },
    { kind: "update" },
    { kind: "list" },
  ]).text, "3 changes pending: 2 price updates, 1 new listing");
  assert.equal(bulk.describePending([{ kind: "cancel" }]).text, "1 change pending: 1 delist");
});

test("referral percent converts to basis points inside 0–50%", () => {
  assert.equal(bulk.MAX_REFERRAL_BPS, 5000);
  assert.equal(bulk.percentToBps(""), 0n);
  assert.equal(bulk.percentToBps("0"), 0n);
  assert.equal(bulk.percentToBps("3"), 300n);
  assert.equal(bulk.percentToBps("5"), 500n);
  assert.equal(bulk.percentToBps("3.5"), 350n);
  assert.equal(bulk.percentToBps("0.02"), 2n);
  assert.equal(bulk.percentToBps("  3% "), 300n);
  assert.equal(bulk.percentToBps("50"), 5000n);
  assert.equal(bulk.formatRefPercent(0n), "0");
  assert.equal(bulk.formatRefPercent(300n), "3");
  assert.equal(bulk.formatRefPercent(350n), "3.5");
  assert.equal(bulk.formatRefPercent(2n), "0.02");
  assert.equal(bulk.formatRefPercent(5000n), "50");
  for (const sample of ["0", "0.01", "0.02", "1.15", "2.5", "3", "5", "10", "33.33", "49.99", "50"]) {
    assert.equal(bulk.percentToBps(sample), BigInt(Math.round(Number(sample) * 100)));
  }
  for (const bad of ["-1", "50.01", "51", "100", "3.555", "abc", "5.", "1e2"]) {
    assert.throws(() => bulk.percentToBps(bad), /0 to 50/);
  }
  assert.throws(() => bulk.encodeUpdateListing({
    listingId: 1,
    price: 10n ** 18n,
    referralBps: 5001n,
  }), /5000/);
});

test("changing only the referral stages updateListing at the same price", () => {
  const token = id(9);
  const listed = {
    tokenId: token,
    seed: "9",
    listing: { listingId: 1825, price: 75n * 10n ** 18n, referralBps: 300n },
  };
  assert.equal(bulk.draftChange(listed, { text: "75", ref: "3", refTouched: true }), null);
  const change = bulk.draftChange(listed, { text: "75", ref: "5", refTouched: true });
  assert.equal(change.kind, "update");
  assert.equal(change.priceChanged, false);
  assert.equal(change.referralChanged, true);
  assert.equal(change.wei, 75n * 10n ** 18n);
  assert.equal(change.referralBps, 500n);
  assert.equal(change.label, "ref 3% → 5%");
  const fromZero = {
    tokenId: token,
    seed: "9",
    listing: { listingId: 1825, price: 75n * 10n ** 18n, referralBps: 0n },
  };
  assert.equal(bulk.draftChange(fromZero, { text: "75", ref: "5", refTouched: true }).label, "75 LYX · 5% ref");
  const both = bulk.draftChange(listed, { text: "90", ref: "5", refTouched: true });
  assert.equal(both.label, "75 → 90 LYX · ref 3% → 5%");
  assert.equal(both.priceChanged, true);
  assert.equal(both.referralBps, 500n);
  assert.equal(bulk.draftChange(listed, { text: "90" }).referralBps, 300n);
  assert.equal(bulk.draftChange(listed, { text: "90" }).label, "75 → 90 LYX");
  const cleared = bulk.draftChange(listed, { text: "75", ref: "0", refTouched: true });
  assert.equal(cleared.label, "ref 3% → 0%");
  assert.equal(cleared.referralBps, 0n);
  const bad = bulk.draftChange(listed, { text: "75", ref: "80", refTouched: true });
  assert.equal(bad.kind, "invalid");
  assert.equal(bad.invalidField, "ref");
  assert.equal(bulk.draftChange(listed, { text: "75", ref: "50", refTouched: true }).referralBps, 5000n);
  const prepared = bulk.preparePriceChanges([change], { account: SELLER, operators: new Map() });
  const data = prepared.batches[0].calls[0].data;
  assert.equal(prepared.batches[0].calls[0].kind, "update");
  assert.equal(data, bulk.encodeUpdateListing({
    listingId: 1825,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price: 75n * 10n ** 18n,
    referralBps: 500n,
  }));
  assert.equal(data.slice(-64), (500n).toString(16).padStart(64, "0"));
  assert.equal(bulk.describePending([change]).text, "1 change pending: 1 referral update");
});

test("a new listing uses a custom referral once a price is entered", () => {
  const open = { tokenId: TOKEN, seed: "9" };
  assert.equal(bulk.draftChange(open, { text: "", ref: "5", refTouched: true }), null);
  assert.equal(bulk.draftChange(open, { text: "", ref: "80", refTouched: true }).kind, "invalid");
  const change = bulk.draftChange(open, { text: "50", ref: "3" });
  assert.equal(change.kind, "list");
  assert.equal(change.wei, 50n * 10n ** 18n);
  assert.equal(change.referralBps, 300n);
  assert.equal(change.label, "New · 50 LYX · 3% ref");
  assert.equal(bulk.draftChange(open, { text: "50", ref: "0" }).label, "New · 50 LYX");
  assert.equal(bulk.draftChange(open, { text: "50", ref: "0" }).referralBps, 0n);
  assert.equal(bulk.draftChange(open, { text: "50", ref: "51" }).kind, "invalid");
  assert.equal(bulk.draftChange(open, { text: "50", ref: "-1" }).invalidField, "ref");
  assert.equal(bulk.draftChange(open, { text: "0", ref: "5" }).kind, "invalid");
  const prepared = bulk.preparePriceChanges([change], {
    account: SELLER,
    operators: new Map([[bulk.tokenKey(TOKEN), true]]),
  });
  assert.deepEqual(prepared.batches[0].calls.map((call) => call.kind), ["list"]);
  const data = prepared.batches[0].calls[0].data;
  assert.equal(data, bulk.encodeList({
    seller: SELLER,
    collection: PIX,
    tokenId: TOKEN,
    isLsp8: true,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price: 50n * 10n ** 18n,
    referralBps: 300n,
  }));
  assert.equal(data.slice(-64), (300n).toString(16).padStart(64, "0"));
  assert.equal(data.slice(0, 10), bulk.SEL.list);
});

test("wallet sort orders 10M through 1M, then iterations", () => {
  const items = [
    { tokenId: id(1), liveIters: 1_000_000 },
    { tokenId: id(2), liveIters: 0 },
    { tokenId: id(3), liveIters: 7_000_000 },
    { tokenId: id(4), liveIters: 4_000_000 },
    { tokenId: id(5), liveIters: null },
    { tokenId: id(6), liveIters: 2_000_000 },
    { tokenId: id(10), liveIters: 10_000_000 },
    { tokenId: id(11), liveIters: 3_000_000 },
    { tokenId: id(12), liveIters: 400_000 },
  ];
  assert.deepEqual(bulk.sortWalletPix(items).map((item) => item.liveIters), [
    10_000_000, 7_000_000, 4_000_000, 3_000_000, 2_000_000, 1_000_000, 400_000, 0, null,
  ]);
  assert.deepEqual(bulk.filterWalletPix(items, "refined").map((item) => item.tokenId), [
    id(1), id(3), id(4), id(6), id(10), id(11), id(12),
  ]);
  assert.deepEqual(bulk.filterWalletPix(items, "untouched").map((item) => item.tokenId), [id(2)]);
  const hinted = { tokenId: id(7), liveIters: null, currentIterations: 2_000_000, seed: "42" };
  const indexedZero = { tokenId: id(8), currentIterations: 0, seed: "7" };
  assert.equal(bulk.refinementOf(hinted).kind, "refined");
  assert.deepEqual(bulk.filterWalletPix([hinted, indexedZero, items[1]], "refined").map((item) => item.tokenId), []);
  assert.deepEqual(
    bulk.filterWalletPix([hinted, indexedZero, { tokenId: id(9), liveIters: 0, currentIterations: 4_000_000 }], "untouched")
      .map((item) => item.tokenId),
    [id(9)],
  );
  const enabled = new Set(["7M", "1M"]);
  assert.equal(bulk.passesRefinedLevel(items[2], enabled), true);
  assert.equal(bulk.passesRefinedLevel(items[3], enabled), false);
  assert.equal(bulk.passesRefinedLevel(items[8], enabled), true);
  assert.deepEqual(bulk.previewKeysFor(7_000_000)[0], "10m");
  assert.deepEqual(bulk.previewKeysFor(4_000_000)[0], "5m");
  assert.deepEqual(bulk.previewKeysFor(2_000_000)[0], "2m");
  assert.deepEqual(bulk.previewKeysFor(1_000_000)[0], "1m");
});

test("My Pix sorts by the real number and shows gas per iteration", () => {
  const rows = [
    { tokenId: id(1), seed: "1500000", fractal: "0x1111111111111111111111111111111111111111", gasPerIter: 4000 },
    { tokenId: id(2), seed: "311614", fractal: "0x2222222222222222222222222222222222222222", gasPerIter: 2795 },
    { tokenId: id(3), seed: "900001", fractal: "0x3333333333333333333333333333333333333333", gasPerIter: 3100 },
    { tokenId: id(4), seed: "", fractal: "0x4444444444444444444444444444444444444444", gasPerIter: 1000 },
  ];
  assert.deepEqual(bulk.sortWalletPix(rows, "num-asc").map((item) => item.seed), ["311614", "900001", "1500000", ""]);
  assert.deepEqual(bulk.sortWalletPix(rows, "num-desc").map((item) => item.seed), ["1500000", "900001", "311614", ""]);
  assert.deepEqual(bulk.sortWalletPix(rows, "gas").map((item) => item.tokenId), [id(4), id(2), id(3), id(1)]);
  assert.equal(bulk.formatHuntLine(rows[1]), "2,795 gas/iter");
  assert.equal(bulk.formatHuntLine({ seed: "1" }), "—");
  assert.equal(bulk.formatHuntLine({ coverage: 99.95, tier: "Epic" }), "—");
  assert.equal(bulk.pixCaption(rows[1]).text, "#311614");
  assert.equal(bulk.pixCaption(rows[1]).copy, "311614");
  assert.equal(bulk.pixCaption(rows[3]).text, "0x4444…4444");
  assert.equal(bulk.gasPerIterFromEstimates(4346088, 358978, 1000), 3991);
  assert.equal(bulk.gasPerIterFromEstimates(100, 100, 1000), null);
});

test("Ref % is plain percent in the draft and basis points only in calldata", () => {
  const price = 75n * 10n ** 18n;
  const listed = {
    tokenId: TOKEN,
    seed: "9",
    listing: { listingId: 1825, price, referralBps: 200n },
  };
  assert.equal(bulk.formatRefPercent(200n), "2");
  assert.equal(bulk.formatRefPercent(250n), "2.5");
  assert.equal(bulk.percentToBps("2"), 200n);
  assert.equal(bulk.percentToBps("2.5"), 250n);
  assert.equal(bulk.draftChange(listed, { text: "75", ref: "2", refTouched: true }), null);
  const same = bulk.draftChange(listed, { text: "75", ref: "2.0", refTouched: true });
  assert.equal(same, null);
  const change = bulk.draftChange(listed, { text: "75", ref: "2.5", refTouched: true });
  assert.equal(change.kind, "update");
  assert.equal(change.priceChanged, false);
  assert.equal(change.referralChanged, true);
  assert.equal(change.referralBps, 250n);
  assert.equal(change.label, "ref 2% → 2.5%");
  const data = bulk.encodeUpdateListing({
    listingId: 1825,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price,
    referralBps: change.referralBps,
  });
  assert.equal(data.slice(-64), (250n).toString(16).padStart(64, "0"));
  assert.notEqual(data.slice(-64), (25000n).toString(16).padStart(64, "0"));
  const created = bulk.draftChange({ tokenId: TOKEN, seed: "9" }, { text: "50", ref: "2.5", refTouched: true });
  assert.equal(created.referralBps, 250n);
  assert.equal(created.label, "New · 50 LYX · 2.5% ref");
  const listedData = bulk.encodeList({
    seller: SELLER,
    collection: PIX,
    tokenId: TOKEN,
    isLsp8: true,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price: created.wei,
    referralBps: created.referralBps,
  });
  assert.equal(listedData.slice(-64), (250n).toString(16).padStart(64, "0"));
});

test("tokenIdsOf and getListing decode the ABI words", () => {
  const word = (value) => BigInt(value).toString(16).padStart(64, "0");
  const rawIds = "0x" + word(32) + word(2) + TOKEN.slice(2) + id(4).slice(2);
  assert.deepEqual(bulk.decodeBytes32Array(rawIds), [TOKEN, id(4)]);
  assert.equal(bulk.encodeTokenIdsOf(SELLER).slice(0, 10), "0x" + "a3b261f2");
  const listing = "0x" + [
    word(SELLER),
    word(PIX),
    TOKEN.slice(2),
    word(1),
    word(0),
    word(0),
    word(10n * 10n ** 18n),
    word(2),
    word(1700000000),
    word(1),
  ].join("");
  const decoded = bulk.decodeListing(listing);
  assert.equal(decoded.seller, SELLER.toLowerCase());
  assert.equal(decoded.collection, PIX.toLowerCase());
  assert.equal(decoded.tokenId, TOKEN);
  assert.equal(decoded.isLsp8, true);
  assert.equal(decoded.price, 10n * 10n ** 18n);
  assert.equal(decoded.referralBps, 2n);
  assert.equal(decoded.status, bulk.LISTING_ACTIVE);
  assert.equal(bulk.decodeAbiString("0x" + word(32) + word(2) + Buffer.from("hi").toString("hex").padEnd(64, "0")), "hi");
});
