# RefinedPix

Static HTML, CSS and JavaScript. Run `node tools/serve.cjs` locally and open
http://127.0.0.1:4381/. Run `node --test` for the offline tests.

Connect wallet uses an injected provider when one is present (`window.lukso`, `window.ethereum`, or an EIP-6963 wallet). If more than one wallet is detected, the page asks which one to use. If none is detected, Connect wallet opens a short dialog with UP Mobile, Rabby Wallet, and Copy site link.

## Gallery

- Gallery combines 7070 and 1F63 at the same LUKSO block and shows only refined Burnt Pix (iteration count above 0). Visitors see Gallery · minimalnl. The default Gallery labels `0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f` as Vault and `0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD` as Studio, with an All · Vault · Studio filter and the same names in the viewer. Connecting either account reveals the individual source labels. This is a display preference. Both addresses and their holdings remain public. My Pix and All Burnt Pix keep the All, Refined and Unrefined filters.
- The default minimalnl Gallery first reads `${MEDIA_BASE}/gallery/index.json`. When that file has items, the page renders those rows and `${MEDIA_BASE}/gallery/${tokenId}.webp` images with no LUKSO RPC. `number` may be null. `gasPerIter` falls back to `gasUsed / iterations`. A missing or invalid index falls back to the live wallet loader. My Pix and any custom `?wallet=` address still use the live loader.
- Gallery cards show a milestone badge only for 1M, 2M, 3M, 4M, 7M and 10M. Pieces below 1M keep a quiet card; the viewer still shows the exact iteration count. Gallery cards and the Gallery viewer also show a quiet `Vault` mark when the piece belongs to `0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f`. Studio pieces stay unmarked. Filter pills cover every refined piece: 1M–10M plus Other for any remaining count. Other appears only when its count is above zero. Hide all sits with those filters when every pill is on; Show all appears when any pill is off and turns them all back on. Turning every pill off hides the whole refined set.
- Gallery cards first load `${MEDIA_BASE}/gallery/${tokenId}.webp` from Cloudflare R2, with `tokenId` as the full lowercase 0x-prefixed ID. A missing or failed R2 image falls back to the on-chain `image()` / IPFS preview. Universal Everything stays on each Gallery card and in the viewer.
- Opening a Gallery image shows Current, the on-chain refined artwork. If that seed is listed in `blokken/manifest.json` and the matching `blokken/<blockId>/index.json`, the viewer also offers 2M, 4M, 7M, 10M and 20M previews from `${MEDIA_BASE}/blokken/${blockId}/${seed}/${depth}.webp`. Those stages are labeled Preview. Seeds outside the uploaded blocks stay on Current.
- `?view=collection` covers the enumerable Burnt Pix registry. All Burnt Pix first reads `${MEDIA_BASE}/all/index.json` and, when that file has items, paints those top rows immediately with `${MEDIA_BASE}/all/${tokenId}.webp` images and no LUKSO RPC. The page then merges `catalog.json` by lowercase `tokenId`, keeping the newer `all/index.json` row on overlap, so the list is not truncated at the cached top set. A missing or failed `all/index.json` falls back to `catalog.json` plus the live `totalSupply` / `tokenByIndex` loader. Cards outside the cached set still use on-chain facts and `image()`. After the first paint, All Burnt Pix catches up any registry entries newer than `catalog.json` in the background. `?wallet=0x…` displays a public collection by address. Public routes do not need wallet access.
- `?view=mine` opens the connected wallet workspace. Search supports a single number fragment, token ID, address or a list of exact numbers.
- `node tools/index.cjs` rebuilds catalog.json using public reads at one LUKSO block. Each row contains the fractal address without 0x, seed, iterations, gas per iteration, listing ID and an optional 7070 flag. Refresh this snapshot before publishing. Wallet holdings and new registry entries are read on load. The initial filters and ordering use the snapshot. Visible cards check iterations and HUP listings again. Listed also scans the full view.
- Gas per iteration uses gasused() divided by iterations(). The optional estimates.json contains only simulated 1M gas per iteration for publicly minted, unrefined 7070 seeds matched to local measurements. Estimates have an ≈ prefix. Review this data before publication.

## Blocks catalog preview

The Blocks catalog is a read-only preview. Its navigation tab and view appear only when wallet `0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD` or `0x202700009240383bfCF1B6f21379d9Da2E0a5f9b` is connected. Any other wallet, or no wallet, keeps the catalog hidden and sends `?view=blocks` back to the gallery.

The catalog reads `${MEDIA_BASE}/blokken/manifest.json` and then one 10M file at `${MEDIA_BASE}/${block.file}` (`blokken/<blockId>/index.json`). In parallel it reads `${MEDIA_BASE}/gallery/index.json` once, caches that lookup in memory, and matches each Blocks seed by `tokenId` or number. Actual on-chain iterations come from the gallery row when matched, then from an optional block `iter` field, otherwise `0`. Vault is true when the gallery wallet is `0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f` or the block item has `vault: true`, so unrefined Vault pieces that are absent from the gallery index still show `Vault`. A failed gallery fetch leaves Blocks usable with those fallbacks. `MEDIA_BASE` defaults to `https://media.refinedpix.com` and can be overridden with `?media=` for local testing. Top navigation groups 100M ranges; the second row lists the 10M blocks inside the selected group. Preview images use `${MEDIA_BASE}/blokken/${blockId}/${seed}/${depth}.webp` at `2M`, `4M`, `7M`, `10M` or `20M`. The Blocks header notes `Simulated previews (2M–20M)`, and the viewer labels the image `Preview`. The top depth switcher sets every card. Each card also has a quiet depth row under its preview; that row changes only that card's image and efficiency, and the viewer opens on the card's active depth. Cards show the actual iteration count on its own line, compact when refined (`4.0M iter`, `900k iter`) and `0 iter` when unrefined. The viewer shows the exact on-chain count (`4,007,000 iter` or `0 iter`) above the Preview depth metrics. Blocks cards and the Blocks viewer show the same quiet `Vault` mark when an item has `vault: true`, `wallet: "ledger"`, or wallet `0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f`. Studio, `0x7070` and mint-queue items stay unmarked. Clicking a card image opens the viewer with the same 2M–20M buttons, so every preview depth stays one click away. Choosing a top depth clears those per-card overrides. Sorting by Tier follows the official Burnt Pix order from Mythic, Cosmic, Legendary, Epic, Exotic, Average, Inefficient and Very Inefficient down to Brutal. Listing requests open a mail draft to `mark.minimalnl@gmail.com` with one line per seed (`- 451338 · Vault · 4,007,000 iter`) and an optional offer line. Copy seeds still copies only the seed numbers.

## Cloudflare previews

Edit previews.json when the files are available. The example uses a reserved placeholder host.

```json
{
  "base": "https://cdn.example/pix",
  "items": {
    "123": {"steps": ["1m", "2m", "4m", "7m", "10m"], "gasPerIter": 3920}
  }
}
```

This loads 123_1m.webp and the other declared stages from that base. Each stage and the gas estimate are optional. Missing images do not remove a Pix or its marketplace links. Serve images over HTTPS. The gallery labels simulations and keeps actual iteration counts separate.

## Owner actions

In My Pix, Select all uses all filtered results up to 50. Wait for Listed to finish checking HUP. A Universal Profile can transfer, delist or list up to 50 Pix per batch. The direct 1F63 account handles one listing at a time. Permission and listing are separate transactions, as are cancellation and revocation. Check each wallet prompt. Use Revoke HUP if an approval remains after an interrupted flow. HUP listings use LYX. Enable Price & referral per Pix to enter optional prices and referral percentages for selected cards. Each blank field takes its own default at review. An explicit 0% overrides a nonzero referral. Turning off the checkbox ignores all custom values. Deselecting a Pix clears its overrides. A delist also revokes existing HUP operator permission on the selected Pix. Standard transfers require a different LUKSO Universal Profile and use force=false. The one explicit exception is the saved direct route from 7070 to 1F63. It requires the exact address pair, empty destination code, a manual address confirmation and force=true. For the return trip, 1F63 can send only to 7070 using a direct LSP8 transferBatch with force=false. The connected sending address pays network gas. Listed Pix must be delisted before transfer.

Before submission the app checks ownership, active listing state, HUP runtime SHA-256, network, sender, price and approvals and simulates the batch as the profile owner or the sending account for returns. The extension must authorize the actual operation. Permissions, fees, availability and chain state can change. No keys are stored. No user-signed transactions have been tested. Check the first small operation and receipt independently before relying on larger batches.

Open `?view=mine&transfer=numbers` to show the empty number form once the connected wallet has loaded. The link never supplies a recipient or token IDs. Transfer by numbers checks up to 50 exact Pix numbers in the connected wallet, in the order entered. Use spaces, commas, semicolons or new lines. A leading # is optional. The transfer uses only the pasted list. Any duplicate, missing, ambiguous, pending or listed Pix blocks the batch. Preview Pix checks ownership and shows each seed and its available image in order. The regular recipient and wallet review still apply.

## Pending transactions

After a wallet returns a hash, My Pix keeps the hash, step, timestamp and affected token IDs under the sending account in browser storage. While that account is active in My Pix, the site checks LUKSO receipts and blocks overlapping batches. It resumes after reload on the same browser and origin. With storage disabled tracking lasts only in the open page. An available pending transaction can show a fee warning based on the latest block. No replacement, signing or resubmission is automatic.

A missing receipt can also mean the RPC cannot see the transaction. If a wallet replaces it with a new hash, check the wallet and explorer first. Stop tracking removes the local guard only. If a two-step action is interrupted, review the remaining HUP permission before continuing.

HUP code references are [contracts.js](https://github.com/web3senior/hupsocial/blob/main/src/config/contracts.js) and [HupTrade.sol](https://github.com/web3senior/hupsocial/blob/main/src/contracts/v2/Extensions/HupTrade.sol).
