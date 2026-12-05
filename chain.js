(() => {
  // Shared LUKSO helpers for the schatkamer: wallet connect, Burnt Pix mint,
  // Generative Square balance, and owner bulk list / transfer.
  // Read-only calls go to the public RPC. A transaction is sent only through
  // the connected wallet, after the visitor confirms it. This page never
  // touches private keys.

  const LUKSO = {
    chainId: 42,
    hexChain: "0x2a",
    name: "LUKSO",
    symbol: "LYX",
    rpc: "https://rpc.mainnet.lukso.network",
    explorer: "https://explorer.execution.mainnet.lukso.network",
  };
  const BURNT_PIX = "0x3983151e0442906000dab83c8b1cf3f2d2535f82";
  const GEN_SQUARE = "0x33Dd4D3da812e2cc1B3692456470DFDD99659e62";
  // Verified Registry ABI (Blockscout, 2024-01-12): mint(address to, uint32 seed)
  const SEL = {
    mintBurnt: "0xd35e29d7", // mint(address,uint32)
    mintedSeed: "0x40339a1e", // minted(uint32) -> address
    paused: "0x5c975abb",
    balanceOf: "0x70a08231",
    minted: "0x4f02c420",
    max: "0x32cb6b0c",
    price: "0x9d1b464a",
    base: "0xf86325ed",
    priceFor: "0x8d5555f2",
    script: "0xebe9eb9f",
    mint: "0x1249c58b", // mint() — Generative Square, no args
    seedOf: "0x82829f74",
    // iterations() on the fractal contract (tokenId last 20 bytes).
    // Verified via stille-feed and live eth_call on LUKSO mainnet.
    iterations: "0x4358d2be",
    // seeds(address) -> uint32 on the registry. Verified against a Blok seed.
    seeds: "0x48d0528a",
    // refine(bytes32,uint256) on the registry. Read-only via eth_estimateGas.
    refine: "0xea255583",
    // Multicall3.aggregate((address,bytes)[])
    aggregate: "0x252dba42",
  };
  const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
  const OFF_KEY = "rp_disconnected";
  const ERR = { "0x52df9fe5": "sold out", "0x6871963e": "price changed" };
  const MINTED_TOPIC = "0x5a3358a3d27a5373c0df2604662088d37894d56b7cfd27f315770440f4e0d919";
  const MAX_QTY = 5;
  const TIER_SIZE = 100;
  const P5 = "https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.0/p5.min.js";
  const P5_SRI = "sha512-uaz5GpnQoE6t5echKlX8P52czvsIGgLPcvlzfvRubLZ1Hp8JemUDnbUiAahbVtPb+jUVrNETuXvAhDDF/N3M4w==";
  const WKEY = "rp.wallet";

  const listeners = new Set();
  const st = {
    account: null,
    provider: null,
    wallets: [],
    wallet: null,
    gsBalance: null,
    chainOk: false,
    busy: false,
    discovered: false,
  };

  const gg = {
    script: null,
    minted: null,
    max: 1000,
    base: null,
    prices: [],
    qty: 1,
    busy: false,
    msg: "",
    progress: "",
    started: false,
  };

  const inGrid = window.parent !== window;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
  const hex = (n) => "0x" + BigInt(n).toString(16);
  const pad = (n) => BigInt(n).toString(16).padStart(64, "0");
  const isAddr = (value) => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
  const firstAccount = (list) => {
    const account = (list || [])[0];
    return isAddr(account) ? account : null;
  };
  const isUP = (w) => /universal\s*profile|lukso|universaleverything/i.test(`${w.info?.name} ${w.info?.rdns}`);

  function isPreviewUnlocked() {
    if (!(location.hostname === "localhost" || location.hostname === "127.0.0.1")) return false;
    return new URLSearchParams(location.search).get("preview_unlocked") === "1";
  }

  function hasSquareAccess() {
    if (isPreviewUnlocked()) return true;
    return Number(st.gsBalance || 0) > 0;
  }

  function emit() {
    for (const fn of listeners) {
      try { fn(getSnapshot()); } catch (e) { console.warn(e); }
    }
    renderWallet();
    renderGate();
    renderGg();
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getSnapshot() {
    return {
      account: st.account,
      gsBalance: st.gsBalance,
      chainOk: st.chainOk,
      busy: st.busy,
      hasSquare: hasSquareAccess(),
      preview: isPreviewUnlocked(),
      walletName: st.wallet?.info?.name || "",
    };
  }

  async function rpcBatch(calls) {
    const r = await fetch(LUKSO.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
    });
    const j = await r.json();
    const byId = new Map((Array.isArray(j) ? j : [j]).map((x) => [x.id, x]));
    return calls.map((_, id) => {
      const x = byId.get(id);
      if (!x || x.error) {
        const e = new Error(x?.error?.message || "No response from the RPC");
        e.data = x?.error?.data;
        throw e;
      }
      return x.result;
    });
  }
  const rpc = async (method, params) => (await rpcBatch([[method, params]]))[0];
  const callAt = (to, data) => rpc("eth_call", [{ to, data }, "latest"]);

  async function rpcBatchTry(calls) {
    const r = await fetch(LUKSO.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
    });
    if (!r.ok) throw new Error("No response from the RPC");
    const j = await r.json();
    const byId = new Map((Array.isArray(j) ? j : [j]).map((x) => [x.id, x]));
    return calls.map((_, id) => {
      const x = byId.get(id);
      if (!x || x.error) return { ok: false, error: x?.error || { message: "No response from the RPC" } };
      return { ok: true, result: x.result };
    });
  }

  const decodeString = (h0) => {
    const h = String(h0 || "").replace(/^0x/i, "");
    const len = parseInt(h.slice(64, 128), 16) || 0;
    const b = Uint8Array.from((h.slice(128, 128 + len * 2).match(/../g) || []), (x) => parseInt(x, 16));
    return new TextDecoder().decode(b);
  };
  const lyx = (wei) => (Number(wei / 10n ** 9n) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 9 }) + " " + LUKSO.symbol;
  const priceFor = (n) => (n < 1 || n > gg.max || gg.base === null ? 0n : gg.base << BigInt(Math.floor((n - 1) / TIER_SIZE)));
  const left = () => (gg.minted === null ? 0 : Math.max(0, gg.max - gg.minted));
  const total = (q) => gg.prices.slice(0, q).reduce((a, b) => a + b, 0n);

  async function refreshSquareBalance(address = st.account) {
    if (!isAddr(address)) {
      st.gsBalance = null;
      return null;
    }
    const raw = await callAt(GEN_SQUARE, SEL.balanceOf + address.slice(2).toLowerCase().padStart(64, "0"));
    st.gsBalance = Number(BigInt(raw));
    return st.gsBalance;
  }

  async function squareScript() {
    return loadScript();
  }

  // LSP8 token ids on this collection are the Square numbers.
  async function readSquareHoldings(account) {
    const B = bulkApi();
    if (!B.isAddr(account)) return [];
    const raw = await callAt(GEN_SQUARE, B.encodeTokenIdsOf(account));
    const numbers = B.decodeBytes32Array(raw)
      .map((id) => Number(BigInt(id)))
      .filter((n) => n >= 1 && n <= 1000);
    if (!numbers.length) return [];
    const seeds = await rpcBatch(numbers.map((n) => (
      ["eth_call", [{ to: GEN_SQUARE, data: SEL.seedOf + pad(n) }, "latest"]]
    )));
    return numbers.map((number, i) => ({ number, seed: Number(BigInt(seeds[i])) }))
      .sort((a, b) => a.number - b.number);
  }

  async function mintedAddress(seed) {
    const raw = await callAt(BURNT_PIX, SEL.mintedSeed + pad(seed));
    const parsed = parseMintedResult(raw);
    return parsed ? parsed.address : null;
  }

  function intAddr(addr) {
    try { return BigInt(addr); } catch { return 0n; }
  }

  function tokenIdFromFractal(addr) {
    return "0x" + "0".repeat(24) + String(addr).replace(/^0x/i, "").toLowerCase().padStart(40, "0");
  }

  function parseMintedResult(raw) {
    if (!raw || raw === "0x") return null;
    const addr = "0x" + String(raw).slice(-40);
    if (intAddr(addr) === 0n) return null;
    return { address: addr, tokenId: tokenIdFromFractal(addr) };
  }

  const mintedCache = new Map();

  function rememberMinted(seed, info) {
    mintedCache.set(String(seed), info || null);
  }

  async function checkMinted(seeds) {
    const out = new Map();
    const needed = [];
    for (const seed of seeds) {
      const key = String(seed);
      if (mintedCache.has(key)) out.set(key, mintedCache.get(key));
      else needed.push(key);
    }
    if (!needed.length) return out;
    try {
      const results = await rpcBatch(needed.map((seed) => (
        ["eth_call", [{ to: BURNT_PIX, data: SEL.mintedSeed + pad(seed) }, "latest"]]
      )));
      needed.forEach((seed, i) => {
        const parsed = parseMintedResult(results[i]);
        mintedCache.set(seed, parsed);
        out.set(seed, parsed);
      });
    } catch (e) {
      // Stay on the local index if the RPC batch fails; do not cache the miss.
    }
    return out;
  }

  function fractalAddress(tokenIdOrAddr) {
    if (!tokenIdOrAddr) return null;
    const hex = String(tokenIdOrAddr).replace(/^0x/i, "");
    if (hex.length < 40) return null;
    const addr = "0x" + hex.slice(-40).toLowerCase();
    return isAddr(addr) && intAddr(addr) !== 0n ? addr : null;
  }

  const itersCache = new Map();
  const seedCache = new Map();

  function word(value) {
    return BigInt(value).toString(16).padStart(64, "0");
  }

  function encodeAggregate(calls) {
    const heads = [];
    const tails = [];
    let offset = 32 * calls.length;
    for (const call of calls) {
      heads.push(word(offset));
      const addr = String(call.to).slice(2).toLowerCase().padStart(64, "0");
      const raw = String(call.data || "").replace(/^0x/i, "");
      const blen = raw.length / 2;
      const padded = raw + "0".repeat((64 - (raw.length % 64)) % 64);
      const tail = addr + word(64) + word(blen) + padded;
      tails.push(tail);
      offset += tail.length / 2;
    }
    const body = word(calls.length) + heads.join("") + tails.join("");
    return SEL.aggregate + word(32) + body;
  }

  function decodeAggregate(hex) {
    const h = String(hex || "").replace(/^0x/i, "");
    if (h.length < 128) return null;
    const at = (byte) => {
      const slice = h.slice(byte * 2, byte * 2 + 64);
      if (slice.length !== 64) return null;
      return BigInt("0x" + slice);
    };
    const arrayAt = at(32);
    if (arrayAt == null) return null;
    const base = Number(arrayAt);
    const lenWord = at(base);
    if (lenWord == null) return null;
    const len = Number(lenWord);
    if (!Number.isFinite(len) || len < 0 || len > 500) return null;
    // Offsets are relative to the head, the first byte after the length word.
    const head = base + 32;
    const out = [];
    for (let i = 0; i < len; i++) {
      const relWord = at(head + i * 32);
      if (relWord == null) return null;
      const start = head + Number(relWord);
      const blenWord = at(start);
      if (blenWord == null) return null;
      const blen = Number(blenWord);
      if (!Number.isFinite(blen) || blen < 0 || blen > 4096) return null;
      out.push("0x" + h.slice((start + 32) * 2, (start + 32) * 2 + blen * 2));
    }
    return out;
  }

  function countFromWord(raw) {
    if (!raw || raw === "0x") return null;
    try {
      const n = Number(BigInt(raw));
      if (!Number.isFinite(n) || n < 0) return null;
      return n;
    } catch {
      return null;
    }
  }

  async function ethCalls(calls) {
    try {
      const rows = await rpcBatchTry(calls.map((call) => ["eth_call", [{ to: call.to, data: call.data }, "latest"]]));
      return rows.map((row) => (row && row.ok ? row.result : null));
    } catch {
      return calls.map(() => null);
    }
  }

  async function aggregateCalls(calls) {
    if (!calls.length) return [];
    try {
      const raw = await callAt(MULTICALL3, encodeAggregate(calls));
      const decoded = decodeAggregate(raw);
      if (decoded && decoded.length === calls.length) return decoded;
    } catch {
      // Multicall3 missed this batch. Fall through to plain eth_call.
    }
    return ethCalls(calls);
  }

  async function mapCalls(calls, opts) {
    const size = 100;
    const concurrency = 3;
    const out = new Array(calls.length).fill(null);
    const starts = [];
    for (let i = 0; i < calls.length; i += size) starts.push(i);
    let cursor = 0;
    let done = 0;
    async function worker() {
      while (cursor < starts.length) {
        const index = starts[cursor++];
        const slice = calls.slice(index, index + size);
        const results = await aggregateCalls(slice);
        results.forEach((value, i) => { out[index + i] = value; });
        done += slice.length;
        if (opts && opts.onBatch) {
          try { opts.onBatch(index, results); } catch {}
        }
        if (opts && opts.onProgress) {
          try { opts.onProgress(Math.min(done, calls.length), calls.length); } catch {}
        }
      }
    }
    const n = Math.max(1, Math.min(concurrency, starts.length || 1));
    if (starts.length) await Promise.all(Array.from({ length: n }, () => worker()));
    return out;
  }

  async function readIterations(tokenIds, opts) {
    const fresh = !!(opts && opts.fresh);
    const out = new Map();
    const needed = [];
    const seen = new Set();
    for (const id of tokenIds || []) {
      const addr = fractalAddress(id);
      if (!addr || seen.has(addr)) continue;
      seen.add(addr);
      if (!fresh && itersCache.has(addr)) out.set(addr, itersCache.get(addr));
      else needed.push(addr);
    }
    if (!needed.length) return out;
    const calls = needed.map((addr) => ({ to: addr, data: SEL.iterations }));
    await mapCalls(calls, {
      onProgress: opts && opts.onProgress,
      onBatch: (index, results) => {
        const pairs = [];
        results.forEach((raw, i) => {
          const addr = needed[index + i];
          const n = countFromWord(raw);
          if (n == null) {
            pairs.push([addr, null]);
            return;
          }
          itersCache.set(addr, n);
          out.set(addr, n);
          pairs.push([addr, n]);
        });
        if (opts && opts.onBatch) opts.onBatch(pairs);
      },
    });
    return out;
  }

  async function checkIterations(tokenIds) {
    return readIterations(tokenIds);
  }

  async function readSeeds(addresses, opts) {
    const fresh = !!(opts && opts.fresh);
    const out = new Map();
    const needed = [];
    const seen = new Set();
    for (const value of addresses || []) {
      const addr = fractalAddress(value) || (isAddr(value) ? value.toLowerCase() : null);
      if (!addr || seen.has(addr)) continue;
      seen.add(addr);
      if (!fresh && seedCache.has(addr)) out.set(addr, seedCache.get(addr));
      else needed.push(addr);
    }
    if (!needed.length) return out;
    const calls = needed.map((addr) => ({
      to: BURNT_PIX,
      data: SEL.seeds + addr.slice(2).padStart(64, "0"),
    }));
    await mapCalls(calls, {
      onProgress: opts && opts.onProgress,
      onBatch: (index, results) => {
        const pairs = [];
        results.forEach((raw, i) => {
          const addr = needed[index + i];
          const n = countFromWord(raw);
          if (n == null) {
            pairs.push([addr, null]);
            return;
          }
          const seed = String(n);
          seedCache.set(addr, seed);
          out.set(addr, seed);
          pairs.push([addr, seed]);
        });
        if (opts && opts.onBatch) opts.onBatch(pairs);
      },
    });
    return out;
  }

  async function estimateGasPerIter(tokenId, from) {
    const addr = fractalAddress(tokenId);
    if (!addr) return null;
    const sender = isAddr(from) ? from : "0x0000000000000000000000000000000000000001";
    const id = addr.slice(2).padStart(64, "0");
    const est = async (n) => {
      const data = SEL.refine + id + word(n);
      const raw = await rpc("eth_estimateGas", [{ from: sender, to: BURNT_PIX, data }, "latest"]);
      return BigInt(raw);
    };
    try {
      const [hi, lo] = await Promise.all([est(1000), est(1)]);
      const api = window.RefinedPixBulk;
      if (api && typeof api.gasPerIterFromEstimates === "function") {
        return api.gasPerIterFromEstimates(hi, lo, 1000);
      }
      if (hi <= lo) return null;
      const per = Number((hi - lo) / 999n);
      return Number.isFinite(per) && per > 0 ? per : null;
    } catch {
      return null;
    }
  }

  function optedOut() {
    try { return localStorage.getItem(OFF_KEY) === "1"; } catch { return false; }
  }

  function clearOptOut() {
    try { localStorage.removeItem(OFF_KEY); } catch {}
  }

  async function isPaused() {
    const raw = await callAt(BURNT_PIX, SEL.paused);
    return BigInt(raw) !== 0n;
  }

  function encodeMint(to, seed) {
    if (!isAddr(to)) throw new Error("Invalid address");
    const n = BigInt(seed);
    if (n < 0n || n > 0xffffffffn) throw new Error("Invalid seed");
    return SEL.mintBurnt + to.slice(2).toLowerCase().padStart(64, "0") + n.toString(16).padStart(64, "0");
  }

  function findWallets() {
    return new Promise((done) => {
      const seen = [];
      const add = (info, provider) => {
        if (provider && !seen.some((w) => w.provider === provider)) seen.push({ info: info || {}, provider });
      };
      const on = (e) => e.detail && add(e.detail.info, e.detail.provider);
      window.addEventListener("eip6963:announceProvider", on);
      window.dispatchEvent(new Event("eip6963:requestProvider"));
      setTimeout(() => {
        window.removeEventListener("eip6963:announceProvider", on);
        if (window.lukso && !seen.some(isUP)) add({ name: "Universal Profile" }, window.lukso);
        if (window.ethereum && !seen.length) {
          add({
            name: window.ethereum.isRabby ? "Rabby" : window.ethereum.isMetaMask ? "MetaMask" : "Browser wallet",
          }, window.ethereum);
        }
        done(seen.filter(isUP).concat(seen.filter((w) => !isUP(w))));
      }, 400);
    });
  }

  function preferred() {
    let saved = "";
    try { saved = localStorage.getItem(WKEY) || ""; } catch {}
    return st.wallets.find((w) => w.info.name === saved) || st.wallets[0] || null;
  }

  const bound = new WeakSet();
  function useWallet(w) {
    st.wallet = w;
    st.provider = w.provider;
    if (bound.has(w.provider)) return;
    bound.add(w.provider);
    w.provider.on?.("accountsChanged", async (a) => {
      if (st.provider !== w.provider) return;
      if (optedOut()) {
        st.account = null;
        st.gsBalance = null;
        st.chainOk = false;
        emit();
        return;
      }
      st.account = (a && a[0]) || null;
      st.gsBalance = null;
      if (st.account) {
        try { await Promise.all([checkChain(), refreshSquareBalance()]); } catch (e) { console.warn(e); }
      } else {
        st.chainOk = false;
      }
      emit();
    });
    w.provider.on?.("chainChanged", async () => {
      if (st.provider !== w.provider) return;
      try { await checkChain(); } catch (e) { console.warn(e); }
      emit();
    });
  }

  async function readAllowed(pv) {
    if (!pv) return [];
    try {
      const list = await pv.request({ method: "eth_accounts", params: [] });
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  async function checkChain() {
    const pv = st.provider;
    if (!pv) { st.chainOk = false; return false; }
    try {
      const id = Number(await Promise.race([
        pv.request({ method: "eth_chainId", params: [] }),
        new Promise((_, no) => setTimeout(() => no(new Error("No answer from wallet")), 10000)),
      ]));
      st.chainOk = id === LUKSO.chainId;
      return st.chainOk;
    } catch {
      st.chainOk = false;
      return false;
    }
  }

  async function ensureChain(pv = st.provider) {
    if (!pv) return false;
    const now = async () => Number(await Promise.race([
      pv.request({ method: "eth_chainId", params: [] }),
      new Promise((_, no) => setTimeout(() => no(new Error("No answer from wallet")), 10000)),
    ]));
    if (await now() === LUKSO.chainId) { st.chainOk = true; return true; }
    try {
      await pv.request({ method: "wallet_switchEthereumChain", params: [{ chainId: LUKSO.hexChain }] });
    } catch (e) {
      if (e && (e.code === 4902 || e.code === -32603 || /unrecognized|not added|unknown chain/i.test(e.message || ""))) {
        try {
          await pv.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: LUKSO.hexChain,
              chainName: LUKSO.name,
              nativeCurrency: { name: LUKSO.symbol, symbol: LUKSO.symbol, decimals: 18 },
              rpcUrls: [LUKSO.rpc],
              blockExplorerUrls: [LUKSO.explorer],
            }],
          });
          if (await now() !== LUKSO.chainId) {
            await pv.request({ method: "wallet_switchEthereumChain", params: [{ chainId: LUKSO.hexChain }] });
          }
        } catch (e2) {
          console.warn(e2);
          st.chainOk = false;
          return false;
        }
      } else {
        console.warn(e);
        st.chainOk = false;
        return false;
      }
    }
    st.chainOk = (await now()) === LUKSO.chainId;
    return st.chainOk;
  }

  function assertConnectMethod(method) {
    if (method === "eth_sendTransaction" || method === "eth_signTransaction" || method === "personal_sign" || method === "eth_sign") {
      throw new Error("connect must not send or sign");
    }
  }

  async function connect(picked) {
    if (st.busy) return st.account;
    if (!st.discovered) await initProvider();
    if (!picked && st.wallets.length > 1 && !st.account) {
      showPicker();
      return null;
    }
    clearOptOut();
    const pv = st.provider;
    if (!pv) {
      gg.msg = "No wallet found. Install the Universal Profile extension, Rabby, or MetaMask.";
      emit();
      return null;
    }
    st.busy = true;
    emit();
    try {
      assertConnectMethod("eth_requestAccounts");
      const requested = (await pv.request({ method: "eth_requestAccounts", params: [] })) || [];
      const account = firstAccount(requested);
      if (!account) return null;
      st.account = account;
      if (!(await ensureChain(pv))) {
        // Keep the account; mint will ask to switch again.
      }
      await refreshSquareBalance().catch(() => {});
      return st.account;
    } catch (e) {
      if (e && e.code !== 4001) console.warn(e);
      return st.account;
    } finally {
      st.busy = false;
      hidePicker();
      emit();
    }
  }

  function disconnect() {
    const pv = st.provider;
    st.account = null;
    st.gsBalance = null;
    st.chainOk = false;
    try { localStorage.setItem(OFF_KEY, "1"); } catch {}
    try { localStorage.removeItem(WKEY); } catch {}
    hideMenu();
    emit();
    if (pv && pv.request) {
      pv.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
    }
  }

  async function initProvider() {
    if (st.discovered) return;
    st.discovered = true;
    try {
      st.wallets = await findWallets();
      const w = preferred();
      if (!w) { emit(); return; }
      useWallet(w);
      if (!optedOut()) {
        let saved = null;
        try { saved = localStorage.getItem(WKEY); } catch {}
        if (st.wallets.length === 1 || saved === w.info.name) {
          const allowed = await readAllowed(w.provider);
          st.account = firstAccount(allowed);
          if (st.account) {
            await Promise.all([checkChain(), refreshSquareBalance()]).catch(() => {});
          }
        }
      }
    } catch (e) {
      console.warn("Wallet not loaded", e);
    }
    emit();
  }

  // ---------- Header / gate wallet UI ----------
  const $ = (id) => document.getElementById(id);

  function hideMenu() {
    const menu = $("wallet-menu");
    if (menu) menu.hidden = true;
  }

  function hidePicker() {
    document.getElementById("ggPick")?.remove();
    document.getElementById("wallet-pick")?.remove();
  }

  function showPicker(anchor) {
    hidePicker();
    if (!st.wallets.length) return;
    const p = document.createElement("div");
    p.id = "wallet-pick";
    p.className = "wallet-pick";
    p.setAttribute("role", "group");
    p.setAttribute("aria-label", "Choose a wallet");
    const t = document.createElement("span");
    t.className = "wallet-pick-t";
    t.textContent = "Connect with";
    p.append(t);
    st.wallets.forEach((w) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "wallet-pick-w";
      if (w === st.wallet) b.classList.add("on");
      if (w.info.icon && /^data:image\//.test(w.info.icon)) {
        const i = document.createElement("img");
        i.src = w.info.icon;
        i.alt = "";
        b.append(i);
      }
      b.append(document.createTextNode(w.info.name || "Wallet"));
      b.onclick = async () => {
        hidePicker();
        try { localStorage.setItem(WKEY, w.info.name || ""); } catch {}
        useWallet(w);
        await connect(true);
      };
      p.append(b);
    });
    const x = document.createElement("button");
    x.type = "button";
    x.className = "wallet-pick-x";
    x.textContent = "Cancel";
    x.onclick = () => hidePicker();
    p.append(x);
    const host = anchor || $("wallet") || document.body;
    host.append(p);
  }

  function renderWallet() {
    const pix = $("my-pix");
    if (pix) pix.hidden = !st.account;
    const vault = $("schatkamer-link");
    if (vault) vault.hidden = !st.account;
    const btn = $("wallet-btn");
    const mark = $("wallet-gs");
    if (!btn) return;
    if (st.busy && !st.account) {
      btn.textContent = "Connecting…";
      btn.classList.remove("on");
      btn.setAttribute("aria-expanded", "false");
    } else if (st.account) {
      btn.textContent = short(st.account);
      btn.classList.add("on");
      btn.title = st.account;
    } else {
      btn.textContent = "Connect wallet";
      btn.classList.remove("on");
      btn.removeAttribute("title");
    }
    if (mark) {
      const has = Number(st.gsBalance || 0) > 0;
      mark.hidden = !st.account || !has;
      mark.textContent = has ? "Generative Square" : "";
    }
  }

  function renderGate() {
    // Gate copy is owned by app.js (thresholds differ per blok).
  }

  // ---------- Generative Square drawer (stille-feed mint logic) ----------
  function ggEl(id) {
    const box = $("gg");
    return box ? box.querySelector("#" + id) : document.getElementById(id);
  }

  function draw(seed) {
    if (!gg.script) return;
    const frame = $("ggArt");
    if (!frame) return;
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fbf7ee}canvas{display:block;width:100%!important;height:100%!important}</style>
<script src="${P5}" integrity="${P5_SRI}" crossorigin="anonymous"><\/script></head><body>
<script>const SEED=${Number(seed)};\n${gg.script.replace(/<\/script/gi, "<\\/script")}\n<\/script></body></html>`;
  }
  const randomSeed = () => Math.floor(Math.random() * 1e9);

  async function loadScript() {
    const key = `rp:ggscript:${LUKSO.chainId}:${GEN_SQUARE.toLowerCase()}`;
    try { const s = localStorage.getItem(key); if (s) return s; } catch {}
    const s = decodeString(await callAt(GEN_SQUARE, SEL.script));
    try { localStorage.setItem(key, s); } catch {}
    return s;
  }

  function renderGg() {
    const box = $("gg");
    if (!box || box.hidden) return;
    const soldOut = gg.minted !== null && gg.minted >= gg.max;
    const canMint = !!st.provider && !!st.account;
    const q = Math.min(gg.qty, Math.max(1, left()));
    const count = $("ggCount");
    const price = $("ggPrice");
    if (count) count.textContent = gg.minted === null ? "…" : soldOut ? `${gg.max} of ${gg.max} · sold out` : `#${gg.minted + 1} of ${gg.max}`;
    if (price) price.textContent = !gg.prices.length || soldOut ? "" : `${lyx(gg.prices[0])} each`;
    const qty = $("ggQty");
    if (qty) {
      qty.hidden = !canMint || soldOut || gg.base === null;
      qty.querySelectorAll("button").forEach((b) => {
        const n = Number(b.dataset.q);
        b.classList.toggle("on", n === q);
        b.disabled = gg.busy || n > left();
        b.setAttribute("aria-pressed", String(n === q));
      });
    }
    const b = $("ggMint");
    if (b) {
      b.classList.toggle("gg-connect", !!st.provider && !canMint);
      if (st.provider) {
        b.hidden = false;
        b.disabled = gg.busy || st.busy || soldOut || (canMint && gg.base === null);
        b.textContent = soldOut ? "Sold out" : !canMint ? (st.busy ? "Connecting…" : "Connect")
          : gg.busy ? (gg.progress || "Minting…") : gg.base !== null ? `Mint ${q} for ${lyx(total(q))}` : "Mint";
      } else {
        b.hidden = true;
      }
    }
    const note = $("ggNote");
    if (note) {
      const walletName = st.wallet?.info?.name || "";
      const walletSwitch = st.wallets.length > 1
        ? ` · ${esc(walletName)} · <button type="button" class="gg-switch" id="ggSwitch">change</button>`
        : "";
      note.innerHTML = gg.msg || (st.provider ? (canMint && q > 1 && !gg.busy ? `${q} pieces = ${q} confirmations, one after the other.`
        : st.account ? short(st.account) + walletSwitch : "") :
        "Mint in your <a href=\"https://universaleverything.io\" target=\"_blank\" rel=\"noopener\">Grid</a> or with the " +
        "<a href=\"https://chromewebstore.google.com/detail/universal-profiles/abpickdkkbnbcoepogfhkhennhfhehfn\" target=\"_blank\" rel=\"noopener\">Universal Profile extension</a>.");
    }
  }

  async function refreshGg() {
    const [m, x, base, cur] = (await rpcBatch([SEL.minted, SEL.max, SEL.base, SEL.price]
      .map((d) => ["eth_call", [{ to: GEN_SQUARE, data: d }, "latest"]]))).map((h) => BigInt(h));
    gg.minted = Number(m);
    gg.max = Number(x);
    gg.base = base;
    if (left() > 0 && priceFor(gg.minted + 1) !== cur) {
      const nums = [...Array(Math.min(MAX_QTY, left()))].map((_, i) => gg.minted + 1 + i);
      const ps = await rpcBatch(nums.map((n) => ["eth_call", [{ to: GEN_SQUARE, data: SEL.priceFor + pad(n) }, "latest"]]));
      gg.prices = ps.map((h) => BigInt(h));
    } else {
      gg.prices = [...Array(Math.min(MAX_QTY, left()))].map((_, i) => priceFor(gg.minted + 1 + i));
    }
    if (gg.qty > Math.max(1, left())) gg.qty = Math.max(1, left());
    renderGg();
  }

  async function waitReceipt(hash) {
    for (let i = 0; i < 90; i++) {
      const r = await rpc("eth_getTransactionReceipt", [hash]).catch(() => null);
      if (r) return r;
      await new Promise((ok) => setTimeout(ok, 2000));
    }
    return null;
  }

  function why(e) {
    const data = typeof e?.data === "string" ? e.data : e?.data?.data || e?.data?.originalError?.data || "";
    const sel = String(data).slice(0, 10);
    if (ERR[sel] === "sold out") return "Sold out.";
    if (ERR[sel] === "price changed") return "The price just changed. Check it and mint again.";
    const m = String(e?.message || "");
    if (/insufficient funds|exceeds balance|not enough/i.test(m)) return `Not enough ${LUKSO.symbol} for this mint.`;
    return "Mint failed.";
  }

  async function mintSquare() {
    if (gg.busy) return;
    const pv = st.provider;
    const q = Math.min(gg.qty, Math.max(1, left()));
    const quoted = gg.prices.slice(0, q);
    gg.busy = true;
    gg.msg = "";
    gg.progress = "";
    renderGg();
    const done = [];
    let stop = "";
    try {
      let acc = st.account;
      if (!acc) {
        acc = await connect();
        if (!acc) { gg.msg = "Connect a profile to mint."; return; }
      }
      if (!(await ensureChain(pv))) { gg.msg = `Switch to ${LUKSO.name} to mint.`; return; }
      await refreshGg();
      if (left() === 0) { gg.msg = "Sold out."; return; }
      if (left() < q) { gg.qty = left(); gg.msg = `Only ${left()} left. Check the price and mint again.`; return; }
      if (gg.prices.slice(0, q).some((p, i) => p > quoted[i])) { gg.msg = "The price just changed. Check it and mint again."; return; }
      const need = total(q);
      const bal = BigInt(await rpc("eth_getBalance", [acc, "latest"]));
      if (bal < need) { gg.msg = `Not enough ${LUKSO.symbol}: ${q} ${q === 1 ? "piece costs" : "pieces cost"} ${lyx(need)} plus a little gas.`; return; }

      for (let i = 0; i < q; i++) {
        gg.progress = q > 1 ? `Minting ${i + 1} of ${q}…` : "Minting…";
        renderGg();
        if (i > 0) await refreshGg();
        const n = gg.minted + 1;
        if (n > gg.max) { stop = "Sold out."; break; }
        const value = BigInt(await callAt(GEN_SQUARE, SEL.priceFor + pad(n)));
        if (value > quoted[i]) { stop = "The price changed, so I stopped."; break; }
        const tx = { from: acc, to: GEN_SQUARE, value: hex(value), data: SEL.mint };
        try { await rpc("eth_call", [tx, "latest"]); } catch (e) { stop = why(e); break; }
        let hash;
        try { hash = await pv.request({ method: "eth_sendTransaction", params: [tx] }); } catch (e) {
          stop = e?.code === 4001 || /reject|denied|cancel/i.test(e?.message || "") ? "Cancelled." : why(e);
          break;
        }
        const rc = await waitReceipt(hash);
        if (!rc) { stop = `Still pending · <a href="${LUKSO.explorer}/tx/${hash}" target="_blank" rel="noopener">view ↗</a>`; break; }
        const log = rc.status === "0x1" && rc.logs.find((l) => l.topics[0] === MINTED_TOPIC && l.address.toLowerCase() === GEN_SQUARE.toLowerCase());
        if (!log) { stop = `Mint failed (only gas was used) · <a href="${LUKSO.explorer}/tx/${hash}" target="_blank" rel="noopener">view ↗</a>`; break; }
        const num = Number(BigInt(log.topics[2]));
        const seed = Number(BigInt(log.data.slice(0, 66)));
        done.push({ n: num, hash });
        draw(seed);
      }
    } catch (e) {
      console.warn(e);
      stop = e?.code === 4001 ? "Cancelled." : why(e);
    } finally {
      const list = done.map((d) => `<a href="${LUKSO.explorer}/tx/${d.hash}" target="_blank" rel="noopener">#${d.n}</a>`).join(" · ");
      if (done.length) gg.msg = `Minted ${list}. Thank you!` + (stop ? ` <span class="gg-stop">${done.length} of ${q} · ${stop}</span>` : "");
      else if (stop) gg.msg = stop;
      gg.busy = false;
      gg.progress = "";
      await refreshGg().catch(() => {});
      if (done.length) {
        await refreshSquareBalance().catch(() => {});
      }
      emit();
    }
  }

  async function startGg() {
    if (gg.started) return;
    gg.started = true;
    try {
      const s = await loadScript();
      gg.script = s;
      draw(randomSeed());
    } catch (e) {
      console.warn("Script not loaded", e);
    }
    refreshGg().catch(() => {});
    setInterval(() => { if (!document.hidden && !gg.busy && !$("gg")?.hidden) refreshGg().catch(() => {}); }, 30000);
    renderGg();
  }

  function openGg() {
    const hint = $("ggHint");
    const box = $("gg");
    if (hint) { hint.hidden = true; hint.setAttribute("aria-expanded", "true"); }
    if (box) box.hidden = false;
    startGg();
    renderGg();
  }

  function closeGg() {
    const box = $("gg");
    const hint = $("ggHint");
    if (box) box.hidden = true;
    if (hint) { hint.hidden = false; hint.setAttribute("aria-expanded", "false"); }
  }

  // ---------- Burnt Pix mint(address,uint32) ----------
  const cancelled = (e) => e?.code === 4001 || /reject|denied|cancel/i.test(e?.message || "");

  async function mintBurntPix(seed, handlers = {}) {
    const set = (status, extra) => {
      try { handlers.onStatus?.(status, extra || {}); } catch (e) { console.warn(e); }
    };
    const n = BigInt(String(seed));
    if (n < 0n || n > 0xffffffffn) {
      set("error", { message: "Invalid seed." });
      return { ok: false };
    }
    if (!st.account) {
      set("connect");
      const acc = await connect();
      if (!acc) {
        set("error", { message: "Connect a wallet first." });
        return { ok: false };
      }
    }
    const acc = st.account;
    const pv = st.provider;
    if (!(await ensureChain(pv))) {
      set("error", { message: `Switch to ${LUKSO.name} (chain 42) to mint.` });
      return { ok: false };
    }
    try {
      if (await isPaused()) {
        set("error", { message: "Minting is temporarily paused on the Burnt Pix contract." });
        return { ok: false };
      }
      const existing = await mintedAddress(n);
      if (existing) {
        set("error", { message: "This seed is already minted.", token: existing });
        return { ok: false, already: true, token: existing };
      }
      const data = encodeMint(acc, n);
      const tx = { from: acc, to: BURNT_PIX, data };
      try { await rpc("eth_call", [tx, "latest"]); } catch (e) {
        const msg = /already owned/i.test(e?.message || "") ? "This seed is already minted." : (e?.message || "Mint failed.");
        set("error", { message: msg });
        return { ok: false };
      }
      set("confirm");
      let hash;
      try {
        hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
      } catch (e) {
        if (cancelled(e)) { set("cancel", { message: "Cancelled." }); return { ok: false, cancelled: true }; }
        set("error", { message: e?.message || "Mint failed." });
        return { ok: false };
      }
      set("pending", { hash, href: `${LUKSO.explorer}/tx/${hash}` });
      const rc = await waitReceipt(hash);
      const href = `${LUKSO.explorer}/tx/${hash}`;
      if (!rc) {
        set("pending", { hash, href, message: "Still pending…" });
        return { ok: true, pending: true, hash, href };
      }
      if (rc.status !== "0x1") {
        set("error", { message: "Mint failed (only gas was used).", hash, href });
        return { ok: false, hash, href };
      }
      set("minted", { hash, href });
      return { ok: true, hash, href };
    } catch (e) {
      if (cancelled(e)) { set("cancel", { message: "Cancelled." }); return { ok: false, cancelled: true }; }
      set("error", { message: e?.message || "Mint failed." });
      return { ok: false };
    }
  }

  const ownerCache = new Map();
  const batchAccountCache = new Map();

  function bulkApi() {
    const api = window.RefinedPixBulk;
    if (!api) throw new Error("Bulk actions are unavailable.");
    return api;
  }

  function sayStatus(onStatus, message) {
    try { onStatus?.(message); } catch (e) { console.warn(e); }
  }

  function txHref(hash) {
    return `${LUKSO.explorer}/tx/${hash}`;
  }

  function withDone(done, total, tail, verb) {
    if (!done) return tail;
    if (!tail && done >= total) return `${verb} ${done} Burnt Pix.`;
    return `${verb} ${done} of ${total}. ${tail}`.trim();
  }

  async function readTokenOwners(tokenIds, opts = {}) {
    const B = bulkApi();
    const out = new Map();
    const pending = [];
    const seen = new Set();
    for (const id of tokenIds || []) {
      if (!id) continue;
      const key = B.tokenKey(id);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!opts.fresh && ownerCache.has(key)) out.set(key, ownerCache.get(key));
      else pending.push(id);
    }
    for (let i = 0; i < pending.length; i += 40) {
      const slice = pending.slice(i, i + 40);
      const rows = await rpcBatchTry(slice.map((id) => (
        ["eth_call", [{ to: BURNT_PIX, data: B.encodeTokenOwnerOf(id) }, "latest"]]
      )));
      slice.forEach((id, n) => {
        const row = rows[n];
        const key = B.tokenKey(id);
        const owner = row && row.ok ? B.decodeAddress(row.result) : null;
        if (row && row.ok) ownerCache.set(key, owner);
        out.set(key, owner);
      });
    }
    return out;
  }

  async function tokenIdsOf(owner) {
    const B = bulkApi();
    if (!B.isAddr(owner)) return [];
    const raw = await callAt(BURNT_PIX, B.encodeTokenIdsOf(owner));
    return B.decodeBytes32Array(raw);
  }

  async function readImages(addresses) {
    const B = bulkApi();
    const out = new Map();
    const pending = [];
    const seen = new Set();
    for (const value of addresses || []) {
      const fractal = fractalAddress(value);
      if (!fractal || seen.has(fractal)) continue;
      seen.add(fractal);
      pending.push(fractal);
    }
    for (let i = 0; i < pending.length; i += 4) {
      const slice = pending.slice(i, i + 4);
      const rows = await rpcBatchTry(slice.map((to) => (
        ["eth_call", [{ to, data: B.SEL.image }, "latest"]]
      )));
      slice.forEach((addr, n) => {
        const row = rows[n];
        if (!row || !row.ok || !row.result || row.result === "0x") return;
        try {
          const text = B.decodeAbiString(row.result);
          if (text) out.set(addr, text);
        } catch {}
      });
    }
    return out;
  }

  async function readHupListings(ids) {
    const B = bulkApi();
    const out = new Map();
    const pending = [];
    const seen = new Set();
    for (const id of ids || []) {
      let key = "";
      try { key = BigInt(id).toString(); } catch { continue; }
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push(key);
    }
    for (let i = 0; i < pending.length; i += 30) {
      const slice = pending.slice(i, i + 30);
      const rows = await rpcBatchTry(slice.map((id) => (
        ["eth_call", [{ to: B.HUP_TRADE, data: B.encodeGetListing(id) }, "latest"]]
      )));
      slice.forEach((id, n) => {
        const row = rows[n];
        if (!row || !row.ok) return;
        const decoded = B.decodeListing(row.result);
        if (decoded) out.set(id, decoded);
      });
    }
    return out;
  }

  async function readOperators(operator, tokenIds) {
    const B = bulkApi();
    const out = new Map();
    const pending = [];
    const seen = new Set();
    for (const id of tokenIds || []) {
      if (!id) continue;
      const key = B.tokenKey(id);
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push(id);
    }
    for (let i = 0; i < pending.length; i += 40) {
      const slice = pending.slice(i, i + 40);
      const rows = await rpcBatchTry(slice.map((id) => (
        ["eth_call", [{ to: BURNT_PIX, data: B.encodeIsOperatorFor(operator, id) }, "latest"]]
      )));
      slice.forEach((id, n) => {
        const row = rows[n];
        out.set(B.tokenKey(id), !!(row && row.ok && B.decodeBool(row.result)));
      });
    }
    return out;
  }

  function noteOwners(entries) {
    const B = window.RefinedPixBulk;
    if (!B) return;
    for (const [id, owner] of entries || []) {
      ownerCache.set(B.tokenKey(id), owner ? String(owner).toLowerCase() : null);
    }
  }

  async function supportsExecuteBatch(address) {
    const B = bulkApi();
    if (!B.isAddr(address)) return false;
    const key = address.toLowerCase();
    if (batchAccountCache.has(key)) return batchAccountCache.get(key);
    const code = await rpc("eth_getCode", [address, "latest"]);
    let yes = false;
    if (!B.isEmptyCode(code)) {
      if (B.codeHasSelector(code, B.EXECUTE_BATCH_SELECTOR)) yes = true;
      else {
        const impl = B.eip1167Implementation(code);
        if (impl) {
          const implCode = await rpc("eth_getCode", [impl, "latest"]);
          if (B.codeHasSelector(implCode, B.EXECUTE_BATCH_SELECTOR)) yes = true;
        }
        if (!yes) {
          for (const id of B.LSP0_INTERFACE_IDS) {
            try {
              const raw = await callAt(address, B.encodeSupportsInterface(id));
              if (BigInt(raw) === 1n) { yes = true; break; }
            } catch {}
          }
        }
      }
    }
    batchAccountCache.set(key, yes);
    return yes;
  }

  async function preflightList(account, items, onStatus) {
    const B = bulkApi();
    sayStatus(onStatus, "Checking the batch…");
    const calls = [];
    const meta = [];
    for (const item of items) {
      if (item.needsAuth && item.authData) {
        calls.push(["eth_call", [{ from: account, to: B.BURNT_PIX, data: item.authData }, "latest"]]);
        meta.push({ item, kind: "auth" });
      }
      calls.push(["eth_call", [{ from: account, to: B.HUP_TRADE, data: item.listData }, "latest"]]);
      meta.push({ item, kind: "list" });
    }
    for (let i = 0; i < calls.length; i += 20) {
      const rows = await rpcBatchTry(calls.slice(i, i + 20));
      for (let n = 0; n < rows.length; n++) {
        const row = rows[n];
        if (row.ok) continue;
        const info = meta[i + n];
        const message = B.decodeRevert({ data: row.error?.data, message: row.error?.message || "" });
        if (info.kind === "list" && info.item.needsAuth && /NotOperator/i.test(message)) continue;
        return message;
      }
    }
    return null;
  }

  function partialResult(doneIds, seeds, total, tail, extra) {
    return {
      ok: doneIds.length > 0 && !extra.error,
      doneIds: doneIds.slice(),
      seeds: seeds.slice(),
      message: withDone(doneIds.length, total, tail, extra.verb),
      error: !!extra.error,
      cancelled: !!extra.cancelled,
      pending: !!extra.pending,
      href: extra.href || "",
    };
  }

  async function preflightPrice(account, ready, onStatus) {
    const B = bulkApi();
    sayStatus(onStatus, "Checking the batch…");
    const calls = [];
    const meta = [];
    for (const item of ready) {
      for (const call of item.calls || []) {
        calls.push(["eth_call", [{ from: account, to: call.to, data: call.data }, "latest"]]);
        meta.push({ item, call });
      }
    }
    for (let i = 0; i < calls.length; i += 20) {
      const rows = await rpcBatchTry(calls.slice(i, i + 20));
      for (let n = 0; n < rows.length; n++) {
        const row = rows[n];
        if (row.ok) continue;
        const info = meta[i + n];
        const message = B.decodeRevert({ data: row.error?.data, message: row.error?.message || "" });
        if (info.call.kind === "list" && info.item.needsAuth && /NotOperator/i.test(message)) continue;
        return message;
      }
    }
    return null;
  }

  async function submitPriceChanges({ prepared, onStatus }) {
    const B = bulkApi();
    if (!st.account || !st.provider) {
      return { ok: false, doneIds: [], seeds: [], message: "Connect a wallet first.", error: true };
    }
    const ready = (prepared && prepared.ready) || [];
    if (!ready.length) {
      return { ok: false, doneIds: [], seeds: [], message: "Nothing to apply.", error: true };
    }
    sayStatus(onStatus, "Checking the network…");
    if (!(await ensureChain(st.provider))) {
      return { ok: false, doneIds: [], seeds: [], message: `Switch to ${LUKSO.name} (chain 42) to continue.`, error: true };
    }
    const account = st.account;
    const total = ready.length;
    const problem = await preflightPrice(account, ready, onStatus);
    if (problem) return { ok: false, doneIds: [], seeds: [], message: problem, error: true };

    let up = false;
    try { up = await supportsExecuteBatch(account); } catch (e) { console.warn(e); }
    const doneIds = [];
    const seeds = [];
    const pv = st.provider;
    const fail = (tail, extra) => partialResult(doneIds, seeds, total, tail, { verb: "Applied", ...extra });
    const take = (items) => {
      for (const item of items) {
        doneIds.push(item.tokenId);
        if (item.seed != null) seeds.push(item.seed);
      }
    };

    if (up) {
      const batches = prepared.batches || [];
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        const label = batches.length > 1 ? `Batch ${i + 1} of ${batches.length}…` : "Applying changes…";
        const tx = { from: account, to: account, value: "0x0", data: batch.data };
        sayStatus(onStatus, `${label} Confirm in wallet`);
        let hash;
        try {
          hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
        } catch (e) {
          const info = B.explainTxError(e);
          return fail(info.message, { error: !info.cancelled, cancelled: info.cancelled });
        }
        sayStatus(onStatus, `${label} Waiting for confirmation`);
        const rc = await waitReceipt(hash);
        const href = txHref(hash);
        if (!rc) return fail("Still pending. Wait before trying again.", { pending: true, href });
        if (rc.status !== "0x1") return fail("Transaction failed.", { error: true, href });
        take(batch.items);
      }
    } else {
      const steps = prepared.steps || [];
      for (const step of steps) {
        const tx = { from: account, to: step.to, data: step.data };
        sayStatus(onStatus, `${step.label} Confirm in wallet`);
        try {
          await rpc("eth_call", [tx, "latest"]);
        } catch (e) {
          return fail(B.decodeRevert(e), { error: true });
        }
        let hash;
        try {
          hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
        } catch (e) {
          const info = B.explainTxError(e);
          return fail(info.message, { error: !info.cancelled, cancelled: info.cancelled });
        }
        sayStatus(onStatus, `${step.label} Waiting for confirmation`);
        const rc = await waitReceipt(hash);
        const href = txHref(hash);
        if (!rc) return fail("Still pending. Wait before trying again.", { pending: true, href });
        if (rc.status !== "0x1") {
          let why = "Transaction failed.";
          try { await rpc("eth_call", [tx, "latest"]); } catch (e) { why = B.decodeRevert(e); }
          return fail(why, { error: true, href });
        }
        if (step.completes) {
          doneIds.push(step.tokenId);
          if (step.seed != null) seeds.push(step.seed);
        }
      }
    }

    const n = doneIds.length;
    return {
      ok: true,
      doneIds,
      seeds,
      message: n === 1 ? "Applied 1 change." : `Applied ${n} changes.`,
      error: false,
    };
  }

  async function submitBulkList({ prepared, onStatus }) {
    const B = bulkApi();
    if (!st.account || !st.provider) {
      return { ok: false, doneIds: [], seeds: [], message: "Connect a wallet first.", error: true };
    }
    sayStatus(onStatus, "Checking the network…");
    if (!(await ensureChain(st.provider))) {
      return { ok: false, doneIds: [], seeds: [], message: `Switch to ${LUKSO.name} (chain 42) to continue.`, error: true };
    }
    const account = st.account;
    const total = prepared.ready.length;
    const problem = await preflightList(account, prepared.ready, onStatus);
    if (problem) return { ok: false, doneIds: [], seeds: [], message: problem, error: true };

    let up = false;
    try { up = await supportsExecuteBatch(account); } catch (e) { console.warn(e); }
    const doneIds = [];
    const seeds = [];
    const pv = st.provider;
    const fail = (tail, extra) => partialResult(doneIds, seeds, total, tail, { verb: "Listed", ...extra });

    if (up) {
      const batches = prepared.batches;
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        const label = `Batch ${i + 1} of ${batches.length}…`;
        const tx = { from: account, to: account, value: "0x0", data: batch.data };
        sayStatus(onStatus, `${label} Confirm in wallet`);
        let hash;
        try {
          hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
        } catch (e) {
          const info = B.explainTxError(e);
          return fail(info.message, { error: !info.cancelled, cancelled: info.cancelled });
        }
        sayStatus(onStatus, `${label} Waiting for confirmation`);
        const rc = await waitReceipt(hash);
        const href = txHref(hash);
        if (!rc) return fail("Still pending. Wait before trying again.", { pending: true, href });
        if (rc.status !== "0x1") return fail("Transaction failed.", { error: true, href });
        for (const item of batch.items) {
          doneIds.push(item.tokenId);
          seeds.push(item.seed);
        }
      }
    } else {
      for (const step of prepared.steps) {
        const tx = { from: account, to: step.to, data: step.data };
        sayStatus(onStatus, `${step.label} Confirm in wallet`);
        try {
          await rpc("eth_call", [tx, "latest"]);
        } catch (e) {
          return fail(B.decodeRevert(e), { error: true });
        }
        let hash;
        try {
          hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
        } catch (e) {
          const info = B.explainTxError(e);
          return fail(info.message, { error: !info.cancelled, cancelled: info.cancelled });
        }
        sayStatus(onStatus, `${step.label} Waiting for confirmation`);
        const rc = await waitReceipt(hash);
        const href = txHref(hash);
        if (!rc) return fail("Still pending. Wait before trying again.", { pending: true, href });
        if (rc.status !== "0x1") {
          let why = "Transaction failed.";
          try { await rpc("eth_call", [tx, "latest"]); } catch (e) { why = B.decodeRevert(e); }
          return fail(why, { error: true, href });
        }
        if (step.completes) {
          doneIds.push(step.tokenId);
          seeds.push(step.seed);
        }
      }
    }

    return {
      ok: true,
      doneIds,
      seeds,
      message: `Listed ${doneIds.length} Burnt Pix on Hup.`,
      error: false,
    };
  }

  async function submitBulkSend({ prepared, onStatus }) {
    const B = bulkApi();
    if (!st.account || !st.provider) {
      return { ok: false, doneIds: [], seeds: [], message: "Connect a wallet first.", error: true };
    }
    sayStatus(onStatus, "Checking the network…");
    if (!(await ensureChain(st.provider))) {
      return { ok: false, doneIds: [], seeds: [], message: `Switch to ${LUKSO.name} (chain 42) to continue.`, error: true };
    }
    const account = st.account;
    const pv = st.provider;
    const total = prepared.ready.length;
    const doneIds = [];
    const seeds = [];
    const batches = prepared.batches;
    const fail = (tail, extra) => partialResult(doneIds, seeds, total, tail, { verb: "Sent", ...extra });
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const label = batches.length > 1
        ? `Sending batch ${i + 1} of ${batches.length}…`
        : `Sending ${total} Burnt Pix…`;
      const tx = { from: account, to: BURNT_PIX, data: batch.data };
      sayStatus(onStatus, `${label} Checking`);
      try {
        await rpc("eth_call", [tx, "latest"]);
      } catch (e) {
        return fail(B.decodeRevert(e), { error: true });
      }
      sayStatus(onStatus, `${label} Confirm in wallet`);
      let hash;
      try {
        hash = await pv.request({ method: "eth_sendTransaction", params: [tx] });
      } catch (e) {
        const info = B.explainTxError(e);
        return fail(info.message, { error: !info.cancelled, cancelled: info.cancelled });
      }
      sayStatus(onStatus, `${label} Waiting for confirmation`);
      const rc = await waitReceipt(hash);
      const href = txHref(hash);
      if (!rc) return fail("Still pending. Wait before trying again.", { pending: true, href });
      if (rc.status !== "0x1") {
        let why = "Transaction failed.";
        try { await rpc("eth_call", [tx, "latest"]); } catch (e) { why = B.decodeRevert(e); }
        return fail(why, { error: true, href });
      }
      for (const item of batch.items) {
        doneIds.push(item.tokenId);
        seeds.push(item.seed);
      }
    }
    return {
      ok: true,
      doneIds,
      seeds,
      recipient: prepared.recipient,
      message: `Sent ${total} Burnt Pix to ${B.shortAddress(prepared.recipient)}.`,
      error: false,
    };
  }

  function bindUi() {
    const btn = $("wallet-btn");
    const menu = $("wallet-menu");
    if (btn) {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        hidePicker();
        if (st.account && menu) {
          menu.hidden = !menu.hidden;
          btn.setAttribute("aria-expanded", String(!menu.hidden));
          return;
        }
        await connect();
      });
    }
    if (menu) {
      menu.addEventListener("click", async (e) => {
        const act = e.target.closest("[data-wallet-act]")?.dataset.walletAct;
        if (act === "disconnect") disconnect();
        else if (act === "switch") {
          hideMenu();
          showPicker($("wallet"));
        }
      });
    }
    $("gate-connect")?.addEventListener("click", () => connect());
    $("page-connect")?.addEventListener("click", () => connect());
    $("ggHint")?.addEventListener("click", openGg);
    $("ggClose")?.addEventListener("click", closeGg);
    $("ggNew")?.addEventListener("click", () => draw(randomSeed()));
    $("ggMint")?.addEventListener("click", () => (!st.account ? connect() : mintSquare()));
    $("ggQty")?.addEventListener("click", (e) => {
      const n = Number(e.target.dataset?.q);
      if (!n || gg.busy || n > left()) return;
      gg.qty = n;
      gg.msg = "";
      renderGg();
    });
    $("ggNote")?.addEventListener("click", (e) => {
      if (e.target.id === "ggSwitch" && !gg.busy && !st.busy) showPicker($("gg")?.querySelector(".gg-info") || $("wallet"));
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#wallet") && !e.target.closest("#wallet-pick")) hideMenu();
    });
  }

  window.RefinedPixChain = {
    LUKSO, BURNT_PIX, GEN_SQUARE, SEL,
    short, isAddr, isPreviewUnlocked, hasSquareAccess,
    getSnapshot, onChange,
    connect, disconnect, ensureChain,
    refreshSquareBalance, readSquareHoldings, squareScript,
    mintedAddress, checkMinted, rememberMinted, tokenIdFromFractal,
    fractalAddress, checkIterations, readIterations, readSeeds, estimateGasPerIter,
    mintBurntPix, openGg, closeGg,
    readTokenOwners, readOperators, noteOwners, supportsExecuteBatch,
    tokenIdsOf, readImages, readHupListings,
    submitBulkList, submitBulkSend, submitPriceChanges,
    init: initProvider,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { bindUi(); initProvider(); });
  else { bindUi(); initProvider(); }
})();
