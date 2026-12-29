const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const bulk = require("../bulk.js");
const gallery = require("../gallery.js");
const Blocks = require("../blocks.js");

const ROOT = path.join(__dirname, "..");
const VAULT = "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";
const STUDIO = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";

function mockDocument() {
  return {
    createElement(tag) {
      const attrs = {};
      return {
        tagName: String(tag).toUpperCase(),
        className: "",
        textContent: "",
        title: "",
        setAttribute(name, value) { attrs[name] = String(value); },
        getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      };
    },
  };
}

function galleryCardLine(item, doc) {
  const marks = [];
  const vault = bulk.vaultMark(item, doc);
  if (vault) marks.push(vault);
  return marks;
}

function blocksCardLine(item, doc) {
  const normalized = Blocks.normalizeItem(item);
  const marks = [];
  const vault = bulk.vaultMark(normalized, doc);
  if (vault) marks.push(vault);
  return marks;
}

test("Vault detection accepts the Ledger address, ledger wallet and vault flag in any case", () => {
  assert.equal(bulk.VAULT, VAULT);
  assert.equal(bulk.isVaultItem({ wallet: VAULT }), true);
  assert.equal(bulk.isVaultItem({ wallet: VAULT.toLowerCase() }), true);
  assert.equal(bulk.isVaultItem({ wallet: VAULT.toUpperCase().replace("0X", "0x") }), true);
  assert.equal(bulk.isVaultItem({ source: "1F63" }), true);
  assert.equal(bulk.isVaultItem({ source: "1f63" }), true);
  assert.equal(bulk.isVaultItem({ vault: true }), true);
  assert.equal(bulk.isVaultItem({ wallet: "ledger" }), true);
  assert.equal(bulk.isVaultItem({ wallet: "LEDGER" }), true);
  assert.equal(bulk.isVaultItem({ wallet: STUDIO }), false);
  assert.equal(bulk.isVaultItem({ source: "7070" }), false);
  assert.equal(bulk.isVaultItem({ wallet: "studio" }), false);
  assert.equal(bulk.isVaultItem({ wallet: "mint_queue" }), false);
  assert.equal(bulk.isVaultItem({ vault: false, wallet: STUDIO }), false);
  assert.equal(bulk.isVaultItem({ vault: "true" }), false);
  assert.equal(bulk.isVaultItem(null), false);
});

test("Gallery Vault mark renders for Vault pieces and stays off Studio cards", () => {
  const doc = mockDocument();
  const vaultItem = gallery.galleryIndexItem({
    tokenId: "0x000000000000000000000000e1dfd7d5ee10e9786a9cd26730e3618802064349",
    number: 928902,
    iterations: 10000000,
    gasUsed: 28736396637,
    wallet: VAULT,
  });
  const studioItem = gallery.galleryIndexItem({
    tokenId: "0x000000000000000000000000e04860bd3ac5bce0d9156d8ffdf3ee4e4e550887",
    number: 11730923,
    iterations: 7000000,
    gasUsed: 18334261039,
    wallet: STUDIO,
  });
  const liveVault = { seed: "12", source: "1F63", wallet: VAULT.toLowerCase() };
  const vaultMarks = galleryCardLine(vaultItem, doc);
  const studioMarks = galleryCardLine(studioItem, doc);
  const liveMarks = galleryCardLine(liveVault, doc);
  assert.equal(vaultMarks.length, 1);
  assert.equal(vaultMarks[0].className, "vault-mark");
  assert.equal(vaultMarks[0].textContent, "Vault");
  assert.equal(vaultMarks[0].getAttribute("aria-label"), "Vault");
  assert.equal(liveMarks.length, 1);
  assert.equal(liveMarks[0].textContent, "Vault");
  assert.deepEqual(studioMarks, []);
  assert.equal(bulk.vaultMark(studioItem, doc), null);
});

test("Blocks Vault mark renders for vault, ledger and 1F63 items and stays off Studio or mint queue cards", () => {
  const doc = mockDocument();
  const flagged = blocksCardLine({ seed: 10589, vault: true, wallet: "mint_queue" }, doc);
  const ledger = blocksCardLine({ seed: 10590, wallet: "ledger" }, doc);
  const address = blocksCardLine({ seed: 10591, wallet: VAULT.toLowerCase() }, doc);
  const studio = blocksCardLine({ seed: 10592, wallet: STUDIO }, doc);
  const studioName = blocksCardLine({ seed: 10593, wallet: "studio" }, doc);
  const queued = blocksCardLine({ seed: 10594, wallet: "mint_queue" }, doc);
  const plain = blocksCardLine({ seed: 10595, gpi: 2233, tier: "Legendary", cov: 100 }, doc);
  assert.equal(flagged.length, 1);
  assert.equal(flagged[0].className, "vault-mark");
  assert.equal(flagged[0].textContent, "Vault");
  assert.equal(ledger[0].textContent, "Vault");
  assert.equal(address[0].textContent, "Vault");
  assert.deepEqual(studio, []);
  assert.deepEqual(studioName, []);
  assert.deepEqual(queued, []);
  assert.deepEqual(plain, []);
  const kept = Blocks.normalizeItem({ seed: 10589, vault: true, wallet: "ledger", tokenId: "0xabc" });
  assert.equal(kept.vault, true);
  assert.equal(kept.wallet, "ledger");
  const unmarked = Blocks.normalizeItem({ seed: 10595, gpi: 2233, tier: "Legendary", cov: 100 });
  assert.equal(unmarked.vault, undefined);
  assert.equal(unmarked.wallet, undefined);
});

test("Blocks Vault mark follows gallery vaultNumbers even without tokenId or item.vault", () => {
  const doc = mockDocument();
  const lookup = Blocks.normalizeGalleryLookup({
    items: [],
    vaultNumbers: [3582, 10589, 55642645],
  });
  const raw = Blocks.normalizeItem({ seed: 55642645, gpi: 3100, tier: "Epic", cov: 100 });
  assert.equal(raw.tokenId, undefined);
  assert.equal(raw.vault, undefined);
  const live = Blocks.applyGalleryLive(raw, lookup);
  const marks = [];
  const vault = bulk.vaultMark(live, doc);
  if (vault) marks.push(vault);
  assert.equal(live.vault, true);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].className, "vault-mark");
  assert.equal(marks[0].textContent, "Vault");
  assert.equal(Blocks.listingLine(live), "- 55642645 · Vault · 0 iter");
  const missed = Blocks.applyGalleryLive(Blocks.normalizeItem({ seed: 44479060 }), lookup);
  assert.equal(bulk.vaultMark(missed, doc), null);
  const catalog = fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8");
  assert.equal((catalog.match(/vaultMark\(item\)/g) || []).length, 2);
});

test("Gallery and Blocks cards and viewers attach the Vault mark only through vaultMark", () => {
  const wallet = fs.readFileSync(path.join(ROOT, "wallet.js"), "utf8");
  const catalog = fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
  assert.match(wallet, /galleryOnly\) \{\s*const vault=B\.vaultMark\(r\);/);
  assert.match(wallet, /const vault = B\.vaultMark\(row\);/);
  assert.match(catalog, /window\.RefinedPixBulk\.vaultMark\(item\)/);
  assert.equal((catalog.match(/vaultMark\(item\)/g) || []).length, 2);
  assert.match(css, /\.vault-mark \{[\s\S]*border-radius: 0;/);
  assert.match(css, /\.vault-mark \{[\s\S]*color: var\(--gold\);/);
});
