const test = require("node:test");
const assert = require("node:assert/strict");
const bulk = require("../bulk.js");

const HUP = "0x4bad88a02d8a4926fE50F69A12A3e095E433CEc0";
const PIX = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
const SELLER = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
const OTHER = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc";
const TOKEN2 = "0x00000000000000000000000026c8899b1ddd94a50b1f792283b03cef9a00fb84";

// Golden calldata from ethers v6 AbiCoder for the same arguments.
const AUTH = "0x86a10ddd0000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc00000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000000000";
const LIST = "0x42932a060000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f82000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000008ac7230489e800000000000000000000000000000000000000000000000000000000000000000000";
const LIST125 = "0x42932a060000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f82000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ad78ebc5ac62000000000000000000000000000000000000000000000000000000000000000000fa";
const TB1 = "0x7e87632c00000000000000000000000000000000000000000000000000000000000000a000000000000000000000000000000000000000000000000000000000000000e00000000000000000000000000000000000000000000000000000000000000120000000000000000000000000000000000000000000000000000000000000016000000000000000000000000000000000000000000000000000000000000001a000000000000000000000000000000000000000000000000000000000000000010000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd000000000000000000000000000000000000000000000000000000000000000100000000000000000000000011111111111111111111111111111111111111110000000000000000000000000000000000000000000000000000000000000001000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000";
const TB2 = "0x7e87632c00000000000000000000000000000000000000000000000000000000000000a00000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000016000000000000000000000000000000000000000000000000000000000000001c0000000000000000000000000000000000000000000000000000000000000022000000000000000000000000000000000000000000000000000000000000000020000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000000000000000000000000000000000000000000002000000000000000000000000111111111111111111111111111111111111111100000000000000000000000011111111111111111111111111111111111111110000000000000000000000000000000000000000000000000000000000000002000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc00000000000000000000000026c8899b1ddd94a50b1f792283b03cef9a00fb8400000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000006000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";
const EX = "0x31858452000000000000000000000000000000000000000000000000000000000000008000000000000000000000000000000000000000000000000000000000000000e0000000000000000000000000000000000000000000000000000000000000014000000000000000000000000000000000000000000000000000000000000001a000000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000020000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f820000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000008486a10ddd0000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc0000000000000000000000000000000000000000000000000000000000000060000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010442932a060000000000000000000000007070b7cb8fae99b6c7ddd0eabe831dcb6c3047fd0000000000000000000000003983151e0442906000dab83c8b1cf3f2d2535f82000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000008ac7230489e80000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

const MARK_PROXY = "0x363d3d373d3d3d363d733024d38ea2434ba6635003dc1bdc0dab5882ed4f5af43d82803e903d91602b57fd5bf3";

function item(seed, tokenId, status = "mark") {
  return { seed: String(seed), tokenId, status };
}

test("selectors match the verified LUKSO contracts", () => {
  assert.equal(bulk.SEL.list, "0x42932a06");
  assert.equal(bulk.SEL.executeBatch, "0x31858452");
  assert.equal(bulk.SEL.transferBatch, "0x7e87632c");
  assert.equal(bulk.SEL.authorizeOperator, "0x86a10ddd");
  assert.equal(bulk.SEL.tokenOwnerOf, "0x217b2270");
  assert.equal(bulk.SEL.isOperatorFor, "0x2a3654a4");
});

test("authorizeOperator encodes Hup as operator and empty notification data", () => {
  assert.equal(bulk.encodeAuthorizeOperator(HUP, TOKEN, "0x"), AUTH);
  assert.equal(bulk.encodeTokenOwnerOf(TOKEN), "0x217b2270000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc");
  assert.equal(bulk.encodeIsOperatorFor(HUP, TOKEN), "0x2a3654a40000000000000000000000004bad88a02d8a4926fe50f69a12a3e095e433cec0000000000000000000000000834a35d9bebf43b6fb42187a3d3c9c9b38e691dc");
});

test("HupTrade.list encodes native LYX Burnt Pix arguments", () => {
  const ten = bulk.encodeList({
    seller: SELLER,
    collection: PIX,
    tokenId: TOKEN,
    isLsp8: true,
    token: bulk.ZERO_ADDRESS,
    isTokenLsp7: false,
    price: 10n * 10n ** 18n,
    referralBps: 0,
  });
  assert.equal(ten, LIST);
  assert.equal(ten.slice(0, 10), "0x42932a06");
  const twelve = bulk.encodeList({
    seller: SELLER,
    collection: PIX,
    tokenId: TOKEN,
    price: bulk.lyxToWei("12.5"),
    referralBps: 250,
  });
  assert.equal(twelve, LIST125);
});

test("transferBatch forces every item and uses empty data", () => {
  assert.equal(bulk.encodeTransferBatch({
    from: [SELLER],
    to: [OTHER],
    tokenIds: [TOKEN],
    force: [true],
    data: ["0x"],
  }), TB1);
  assert.equal(bulk.encodeTransferBatch({
    from: [SELLER, SELLER],
    to: [OTHER, OTHER],
    tokenIds: [TOKEN, TOKEN2],
    force: [true, true],
    data: ["0x", "0x"],
  }), TB2);
  assert.throws(() => bulk.encodeTransferBatch({
    from: [SELLER],
    to: [OTHER, OTHER],
    tokenIds: [TOKEN],
    force: [true],
    data: ["0x"],
  }), /length mismatch/);
});

test("executeBatch packs authorizeOperator and list into one CALL batch", () => {
  const data = bulk.encodeExecuteBatch({
    operationsType: [0, 0],
    targets: [PIX, HUP],
    values: [0, 0],
    datas: [AUTH, LIST],
  });
  assert.equal(data, EX);
  assert.equal(data.slice(0, 10), "0x31858452");
  assert.equal(data.includes(AUTH.slice(2)), true);
  assert.equal(data.includes(LIST.slice(2)), true);
});

test("lyx and referral parsing", () => {
  assert.equal(bulk.lyxToWei("10"), 10000000000000000000n);
  assert.equal(bulk.lyxToWei("12.5"), 12500000000000000000n);
  assert.equal(bulk.lyxToWei("10.0"), 10n * 10n ** 18n);
  assert.equal(bulk.lyxToWei(" 0.10 "), 10n ** 17n);
  assert.equal(bulk.formatLyxAmount(bulk.lyxToWei("12.50")), "12.5");
  assert.equal(bulk.formatLyxAmount(bulk.lyxToWei("10")), "10");
  assert.throws(() => bulk.lyxToWei("0"), /above 0/);
  assert.throws(() => bulk.lyxToWei("10."), /price/i);
  assert.throws(() => bulk.lyxToWei("1e2"), /price/i);
  assert.equal(bulk.parseBps(""), 0n);
  assert.equal(bulk.parseBps("0"), 0n);
  assert.equal(bulk.parseBps("5000"), 5000n);
  assert.throws(() => bulk.parseBps("5001"), /5000/);
  assert.throws(() => bulk.parseBps("1.5"), /whole number/);
});

test("recipient validation", () => {
  assert.equal(bulk.parseRecipient(" 0x1111111111111111111111111111111111111111 ", SELLER), "0x1111111111111111111111111111111111111111");
  assert.throws(() => bulk.parseRecipient("0x" + "0".repeat(40), SELLER), /zero address/);
  assert.throws(() => bulk.parseRecipient(SELLER, SELLER), /connected wallet/);
  assert.throws(() => bulk.parseRecipient("0x1234", SELLER), /recipient address/i);
  assert.throws(() => bulk.parseRecipient("111111111111111111111111111111111111111111", SELLER), /recipient address/i);
});

test("summaries use the calm English copy", () => {
  assert.equal(bulk.listSummary(3, "10"), "List 3 Burnt Pix on Hup at 10 LYX each");
  assert.equal(bulk.sendSummary(2, OTHER), "Send 2 Burnt Pix to 0x1111…1111");
});

test("prepareList skips free, unowned, and listed tokens and chunks by 10", () => {
  const owned = TOKEN.toLowerCase();
  const other = TOKEN2.toLowerCase();
  const items = [
    item(1, TOKEN),
    item(2, TOKEN2),
    { seed: "3", status: "free" },
    item(4, "0x" + "ab".repeat(32)),
  ];
  for (let i = 0; i < 9; i++) {
    items.push(item(10 + i, "0x" + (1000 + i).toString(16).padStart(64, "0")));
  }
  const owners = new Map([[owned, SELLER.toLowerCase()], [other, OTHER.toLowerCase()]]);
  const listings = new Map([[owned, { url: "https://hup.social/nfts/42/1" }]]);
  for (const row of items) {
    if (!row.tokenId) continue;
    const key = row.tokenId.toLowerCase();
    if (!owners.has(key)) owners.set(key, SELLER.toLowerCase());
  }
  const operators = new Map([[items[4].tokenId.toLowerCase(), true]]);
  const prepared = bulk.prepareList(items, {
    account: SELLER,
    owners,
    operators,
    listings,
    price: bulk.lyxToWei("10"),
    referralBps: 0,
  });
  assert.equal(prepared.ready.length, 10);
  assert.deepEqual(prepared.skipped.map((row) => row.reason).sort(), ["already listed", "not minted", "not owned"]);
  assert.equal(prepared.batches.length, 1);
  assert.equal(prepared.batches[0].calls[0].kind, "auth");
  assert.equal(prepared.batches[0].calls[0].to.toLowerCase(), PIX.toLowerCase());
  const already = prepared.batches[0].calls.find((call) => call.tokenId === items[4].tokenId);
  assert.equal(already.kind, "list");
  assert.equal(already.to.toLowerCase(), HUP.toLowerCase());
  assert.equal(prepared.steps[0].label, "Listing 1 of 10…");
  assert.match(bulk.skipSummary(prepared.skipped), /already listed/);

  const many = [];
  const manyOwners = new Map();
  for (let i = 0; i < 11; i++) {
    const id = "0x" + (i + 1).toString(16).padStart(64, "0");
    many.push(item(i, id));
    manyOwners.set(id, SELLER.toLowerCase());
  }
  const wide = bulk.prepareList(many, {
    account: SELLER,
    owners: manyOwners,
    operators: new Map(),
    listings: new Map(),
    price: 10n * 10n ** 18n,
    referralBps: 0n,
  });
  assert.deepEqual(wide.batches.map((batch) => batch.items.length), [10, 1]);
  assert.equal(wide.batches[0].calls.length, 20);
  assert.equal(wide.batches[0].data.slice(0, 10), "0x31858452");
  assert.equal(wide.batches[1].calls.length, 2);
});

test("prepareSend chunks 25 and always sets force with empty data", () => {
  const owners = new Map();
  const items = [];
  for (let i = 0; i < 26; i++) {
    const id = "0x" + (i + 1).toString(16).padStart(64, "0");
    items.push(item(i, id));
    owners.set(id, SELLER.toLowerCase());
  }
  items.push({ seed: "free", status: "free" });
  const prepared = bulk.prepareSend(items, {
    account: SELLER,
    recipient: OTHER,
    owners,
  });
  assert.deepEqual(prepared.batches.map((batch) => batch.items.length), [25, 1]);
  assert.equal(prepared.skipped.length, 1);
  assert.equal(prepared.batches[0].data.slice(0, 10), bulk.SEL.transferBatch);
  const again = bulk.encodeTransferBatch({
    from: prepared.batches[0].items.map(() => SELLER),
    to: prepared.batches[0].items.map(() => OTHER),
    tokenIds: prepared.batches[0].items.map((row) => row.tokenId),
    force: prepared.batches[0].items.map(() => true),
    data: prepared.batches[0].items.map(() => "0x"),
  });
  assert.equal(prepared.batches[0].data, again);
  const gentle = bulk.encodeTransferBatch({
    from: [SELLER],
    to: [OTHER],
    tokenIds: [TOKEN],
    force: [false],
    data: ["0x"],
  });
  assert.notEqual(gentle, TB1);
  assert.throws(() => bulk.prepareSend(items, { account: SELLER, recipient: SELLER, owners }), /connected wallet/);
});

test("revert data decodes to the exact custom error", () => {
  assert.equal(bulk.decodeRevert({ data: "0x7c214f04" }), "NotOperator()");
  assert.equal(bulk.decodeRevert({ data: "0xad65f3bb" }), "DuplicateListing()");
  const dup = "0xad65f3bb" + (1724n).toString(16).padStart(64, "0");
  assert.equal(bulk.decodeRevert({ data: dup }), "DuplicateListing(1724)");
  const reason = "Not enough LYX";
  const hex = Buffer.from(reason, "utf8").toString("hex");
  const errorString = "0x08c379a0"
    + (32).toString(16).padStart(64, "0")
    + reason.length.toString(16).padStart(64, "0")
    + hex.padEnd(64, "0");
  assert.equal(bulk.decodeRevert({ data: errorString }), reason);
  assert.deepEqual(bulk.explainTxError({ code: 4001, message: "User rejected the request" }), {
    cancelled: true,
    message: "Cancelled.",
  });
});

test("proxy and empty-code detection", () => {
  assert.equal(bulk.isEmptyCode("0x"), true);
  assert.equal(bulk.isEmptyCode("0x0"), true);
  assert.equal(bulk.isEmptyCode(MARK_PROXY), false);
  assert.equal(bulk.eip1167Implementation(MARK_PROXY), "0x3024d38ea2434ba6635003dc1bdc0dab5882ed4f");
  assert.equal(bulk.codeHasSelector("0xdead31858452beef", bulk.EXECUTE_BATCH_SELECTOR), true);
  assert.equal(bulk.decodeAddress("0x" + SELLER.slice(2).toLowerCase().padStart(64, "0")), SELLER.toLowerCase());
  assert.equal(bulk.decodeAddress("0x" + "0".repeat(64)), null);
  assert.equal(bulk.decodeBool("0x" + "0".repeat(63) + "1"), true);
});
