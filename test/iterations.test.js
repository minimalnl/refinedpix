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
  assert.match(catalog, /Preview \$\{stage\} · /);
  assert.match(catalog, /galleryIndexUrl\(media\)/);
  assert.match(catalog, /applyGalleryLiveAll/);
  assert.match(css, /body\.catalog-page \.pix-iters/);
  assert.match(css, /body\.catalog-page \.pix-iters\.is-zero/);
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
