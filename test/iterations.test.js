const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Blocks = require("../blocks.js");

const ROOT = path.join(__dirname, "..");
const VAULT = "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";
const STUDIO = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";

const GALLERY = {
  items: [
    {
      tokenId: "0x000000000000000000000000fcfaa51d20e24fc24ba05dbbca0ab7849b94ef9d",
      number: 451338,
      iterations: 4007000,
      wallet: VAULT,
    },
    {
      tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
      number: 119274,
      iterations: 900000,
      wallet: STUDIO,
    },
    {
      tokenId: "0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      number: 2000000,
      iterations: 2000000,
      wallet: STUDIO.toLowerCase(),
    },
  ],
};

function live(row, lookup) {
  return Blocks.applyGalleryLive(Blocks.normalizeItem(row), lookup);
}

test("gallery lookup matches tokenId first, then seed number, and ignores a failed index", () => {
  const lookup = Blocks.normalizeGalleryLookup(GALLERY);
  const byToken = Blocks.galleryMatch(lookup, {
    seed: "1",
    tokenId: "0x000000000000000000000000FCFAA51D20E24FC24BA05DBBCA0AB7849B94EF9D",
  });
  const byNumber = Blocks.galleryMatch(lookup, { seed: 119274 });
  assert.equal(byToken.iterations, 4007000);
  assert.equal(byToken.wallet, VAULT);
  assert.equal(byNumber.iterations, 900000);
  assert.equal(Blocks.galleryMatch(lookup, { seed: 3582 }), null);
  assert.equal(Blocks.galleryMatch(Blocks.normalizeGalleryLookup(null), { seed: 451338 }), null);
  assert.equal(Blocks.galleryIndexUrl("https://media.refinedpix.com/"), "https://media.refinedpix.com/gallery/index.json");
});

test("Blocks live state prefers gallery iterations and keeps unrefined Vault flags", () => {
  const lookup = Blocks.normalizeGalleryLookup(GALLERY);
  const vaultRefined = live({
    seed: 451338,
    tokenId: "0x000000000000000000000000fcfaa51d20e24fc24ba05dbbca0ab7849b94ef9d",
    vault: true,
    iter: 1,
  }, lookup);
  const studioRefined = live({
    seed: 119274,
    tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
  }, lookup);
  const vaultUnrefined = live({ seed: 3582, vault: true }, lookup);
  const plainUnrefined = live({ seed: 44479060 }, lookup);
  const fallbackIter = live({ seed: 12, iter: 1500000 }, lookup);
  assert.equal(vaultRefined.iter, 4007000);
  assert.equal(vaultRefined.vault, true);
  assert.equal(studioRefined.iter, 900000);
  assert.equal(studioRefined.vault, undefined);
  assert.equal(vaultUnrefined.iter, 0);
  assert.equal(vaultUnrefined.vault, true);
  assert.equal(plainUnrefined.iter, 0);
  assert.equal(plainUnrefined.vault, undefined);
  assert.equal(fallbackIter.iter, 1500000);
  const moved = live({
    seed: 119274,
    tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
    vault: true,
  }, Blocks.normalizeGalleryLookup({
    items: [{
      tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
      number: 119274,
      iterations: 900000,
      wallet: VAULT.toLowerCase(),
    }],
  }));
  assert.equal(moved.vault, true);
  assert.equal(moved.iter, 900000);
});

test("Blocks cards and viewer format actual iterations apart from preview depths", () => {
  assert.equal(Blocks.formatIterCard({ iter: 4007000 }), "4.0M iter");
  assert.equal(Blocks.formatIterCard({ iter: 2000000 }), "2M iter");
  assert.equal(Blocks.formatIterCard({ iter: 900000 }), "900k iter");
  assert.equal(Blocks.formatIterCard({ iter: 0 }), "0 iter");
  assert.equal(Blocks.formatIterCard({}), "0 iter");
  assert.equal(Blocks.formatIterExact({ iter: 4007000 }), "4,007,000 iter");
  assert.equal(Blocks.formatIterExact({ iter: 900000 }), "900,000 iter");
  assert.equal(Blocks.formatIterExact({ iter: 0 }), "0 iter");
  assert.equal(Blocks.formatIterExact({}), "0 iter");
  assert.equal(Blocks.itemIter({ iter: 4007000 }), 4007000);
  assert.equal(Blocks.itemIter({}), 0);
  const catalog = fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
  assert.match(catalog, /Blocks\.formatIterCard\(item\)/);
  assert.match(catalog, /On-chain · \$\{Blocks\.formatIterExact\(item\)\}/);
  assert.match(catalog, /Blocks\.previewFactLine\(item, stage\)/);
  assert.match(catalog, /viewer\.iter\(\)/);
  assert.doesNotMatch(catalog, /for \(const stage of \(index\?\.depths \|\| Blocks\.DEPTHS\)\)/);
  assert.match(catalog, /galleryIndexUrl\(media\)/);
  assert.match(catalog, /applyGalleryLiveAll/);
  assert.match(css, /body\.catalog-page \.pix-iters/);
  assert.match(css, /body\.catalog-page \.pix-iters\.is-zero/);
});

test("Blocks viewer renders only one preview metric line for the active depth", () => {
  const item = {
    seed: 3582,
    iter: 0,
    cp: {
      "2M": { gpi: 4230, tier: "Epic", cov: 99.85 },
      "4M": { gpi: 4211, tier: "Epic", cov: 100 },
      "7M": { gpi: 4203, tier: "Epic", cov: 100 },
      "10M": { gpi: 4199, tier: "Epic", cov: 100 },
      "20M": { gpi: 4195, tier: "Epic", cov: 100 },
    },
  };
  assert.equal(Blocks.previewFactLine(item, "10M"), "Preview 10M · 4199 g/i · Epic · 100%");
  assert.equal(Blocks.previewFactLine(item, "2M"), "Preview 2M · 4230 g/i · Epic · 99.9%");
  assert.equal(Blocks.previewFactLine(item, "4M"), "Preview 4M · 4211 g/i · Epic · 100%");
  assert.equal(Blocks.previewFactLine(item, "7M"), "Preview 7M · 4203 g/i · Epic · 100%");
  assert.equal(Blocks.previewFactLine(item, "20M"), "Preview 20M · 4195 g/i · Epic · 100%");
  assert.equal(Blocks.previewFactLine(item, ""), "Preview 10M · 4199 g/i · Epic · 100%");
  const catalog = fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8");
  const viewer = fs.readFileSync(path.join(ROOT, "viewer.js"), "utf8");
  assert.equal((catalog.match(/previewFactLine\(/g) || []).length, 1);
  assert.equal((catalog.match(/Preview \$\{/g) || []).length, 0);
  assert.match(catalog, /On-chain · \$\{Blocks\.formatIterExact\(item\)\}/);
  assert.match(catalog, /Request listing/);
  assert.match(viewer, /iter: currentIter/);
  const lines = Blocks.DEPTHS.map((depth) => Blocks.previewFactLine(item, depth));
  assert.equal(lines.length, 5);
  assert.equal(new Set(lines).size, 5);
});

test("Request listing mail includes Vault and exact iterations for every combination", () => {
  const lookup = Blocks.normalizeGalleryLookup(GALLERY);
  const vaultRefined = live({
    seed: 451338,
    tokenId: "0x000000000000000000000000fcfaa51d20e24fc24ba05dbbca0ab7849b94ef9d",
    vault: true,
  }, lookup);
  const studioRefined = live({
    seed: 119274,
    tokenId: "0x000000000000000000000000033fc87b57bf1524f5bf0ce14d55bf0f73f0b829",
  }, lookup);
  const vaultUnrefined = live({ seed: 3582, vault: true }, lookup);
  const plainUnrefined = live({ seed: 44479060 }, lookup);

  assert.equal(Blocks.listingLine(vaultRefined), "- 451338 · Vault · 4,007,000 iter");
  assert.equal(Blocks.listingLine(studioRefined), "- 119274 · 900,000 iter");
  assert.equal(Blocks.listingLine(vaultUnrefined), "- 3582 · Vault · 0 iter");
  assert.equal(Blocks.listingLine(plainUnrefined), "- 44479060 · 0 iter");

  assert.equal(
    Blocks.listingBody([vaultRefined]),
    "Seeds:\n- 451338 · Vault · 4,007,000 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(
    Blocks.listingBody([studioRefined]),
    "Seeds:\n- 119274 · 900,000 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(
    Blocks.listingBody([vaultUnrefined]),
    "Seeds:\n- 3582 · Vault · 0 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(
    Blocks.listingBody([plainUnrefined]),
    "Seeds:\n- 44479060 · 0 iter\n\nOffer (optional — per seed or total):\n",
  );

  const multi = Blocks.listingBody([plainUnrefined, vaultRefined, studioRefined, vaultUnrefined, vaultRefined]);
  assert.equal(
    multi,
    "Seeds:\n- 3582 · Vault · 0 iter\n- 119274 · 900,000 iter\n- 451338 · Vault · 4,007,000 iter\n- 44479060 · 0 iter\n\nOffer (optional — per seed or total):\n",
  );
  assert.equal(
    Blocks.listingMailto([studioRefined, vaultRefined]),
    "mailto:mark.minimalnl@gmail.com?subject=RefinedPix%20listing%20request&body=" +
      encodeURIComponent("Seeds:\n- 119274 · 900,000 iter\n- 451338 · Vault · 4,007,000 iter\n\nOffer (optional — per seed or total):\n"),
  );
  assert.deepEqual(Blocks.listingSeeds([vaultRefined, studioRefined, "3582"]), ["3582", "119274", "451338"]);

  const catalog = fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8");
  assert.match(catalog, /requestListing\(\[item\]\)/);
  assert.match(catalog, /requestListing\(listingItems\(\[\.\.\.selected\]\)\)/);
  assert.equal((catalog.match(/requestListing\(/g) || []).length, 4);
  assert.match(catalog, /listingSeeds\(\[\.\.\.selected\]\)\.join\("\\n"\)/);
});

test("vaultNumbers marks a seed with no tokenId and no vault flag", () => {
  const lookup = Blocks.normalizeGalleryLookup({
    items: GALLERY.items,
    vaultNumbers: [3582, 10589, 55642645, "10589"],
  });
  assert.equal(lookup.vaultNumbers.has(55642645), true);
  assert.equal(Blocks.inVaultNumbers(lookup, 55642645), true);
  assert.equal(Blocks.inVaultNumbers(lookup, "3582"), true);
  const unmarked = Blocks.normalizeItem({ seed: 55642645, gpi: 3100, tier: "Epic", cov: 100 });
  assert.equal(unmarked.tokenId, undefined);
  assert.equal(unmarked.vault, undefined);
  const vaulted = live(unmarked, lookup);
  assert.equal(vaulted.vault, true);
  assert.equal(vaulted.iter, 0);
  assert.equal(Blocks.listingLine(vaulted), "- 55642645 · Vault · 0 iter");
  assert.equal(
    Blocks.listingBody([vaulted]),
    "Seeds:\n- 55642645 · Vault · 0 iter\n\nOffer (optional — per seed or total):\n",
  );
  const stillPlain = live({ seed: 44479060 }, lookup);
  assert.equal(stillPlain.vault, undefined);
  assert.equal(Blocks.listingLine(stillPlain), "- 44479060 · 0 iter");
  const galleryWallet = live({
    seed: 451338,
    tokenId: "0x000000000000000000000000fcfaa51d20e24fc24ba05dbbca0ab7849b94ef9d",
  }, lookup);
  assert.equal(galleryWallet.vault, true);
  const flagged = live({ seed: 12, vault: true }, lookup);
  assert.equal(flagged.vault, true);
});
