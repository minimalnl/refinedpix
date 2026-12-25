(() => {
  // Public reads use LUKSO RPC. A reviewed batch goes only to the connected provider.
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
  const SEL = {
    balanceOf: "0x70a08231",
    script: "0xebe9eb9f",
    seedOf: "0x82829f74",
    iterations: "0x4358d2be",
    seeds: "0x48d0528a",
    aggregate: "0x252dba42",
  };
  const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
  const OFF_KEY = "rp_disconnected";
  const SESSION_KEY = "rp.connected";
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

  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
  const pad = (n) => BigInt(n).toString(16).padStart(64, "0");
  const isAddr = (value) => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
  const firstAccount = (list) => {
    const account = (list || [])[0];
    return isAddr(account) ? account : null;
  };
  const isUP = (w) => /universal\s*profile|lukso|universaleverything/i.test(`${w.info?.name} ${w.info?.rdns}`);

  function emit() {
    try {
      if (st.account) sessionStorage.setItem(SESSION_KEY,"1");
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {}
    for (const fn of listeners) {
      try { fn(getSnapshot()); } catch (e) { console.warn(e); }
    }
    renderWallet();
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
      walletName: st.wallet?.info?.name || "",
    };
  }

  async function rpcBatch(calls) {
    const r = await fetch(LUKSO.rpc, {
      method: "POST", signal: AbortSignal.timeout(25000),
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
      method: "POST", signal: AbortSignal.timeout(25000),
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

  function bulkApi() {
    const api = window.RefinedPixBulk;
    if (!api) throw new Error("This page could not load.");
    return api;
  }

  function decodeString(h0) {
    const h = String(h0 || "").replace(/^0x/i, "");
    const len = parseInt(h.slice(64, 128), 16) || 0;
    const b = Uint8Array.from((h.slice(128, 128 + len * 2).match(/../g) || []), (x) => parseInt(x, 16));
    return new TextDecoder().decode(b);
  }

  async function refreshSquareBalance(address = st.account) {
    if (!isAddr(address)) {
      st.gsBalance = null;
      return null;
    }
    const raw = await callAt(GEN_SQUARE, SEL.balanceOf + address.slice(2).toLowerCase().padStart(64, "0"));
    st.gsBalance = Number(BigInt(raw));
    return st.gsBalance;
  }

  async function loadScript() {
    const key = `rp:ggscript:${LUKSO.chainId}:${GEN_SQUARE.toLowerCase()}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) return saved;
    } catch {}
    const script = decodeString(await callAt(GEN_SQUARE, SEL.script));
    try { localStorage.setItem(key, script); } catch {}
    return script;
  }

  async function squareScript() {
    return loadScript();
  }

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

  function intAddr(addr) {
    try { return BigInt(addr); } catch { return 0n; }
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
    } catch {}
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

  async function tokenIdsOf(owner, block="latest") {
    const B = bulkApi();
    if (!B.isAddr(owner)) return [];
    const raw = await rpc("eth_call",[{to:BURNT_PIX,data:B.encodeTokenIdsOf(owner)},block]);
    const ids = B.decodeBytes32Array(raw);
    if (raw !== "0x"+B.word(32)+B.word(ids.length)+ids.map(id=>id.slice(2)).join("")) throw Error("Incomplete wallet data.");
    return ids;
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

  function optedOut() {
    try { return localStorage.getItem(OFF_KEY) === "1"; } catch { return false; }
  }

  function clearOptOut() {
    try { localStorage.removeItem(OFF_KEY); } catch {}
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
        if (window.ethereum && (!seen.length || (window.ethereum.isRabby && !seen.some(w=>/rabby/i.test(w.info.name))))) {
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
    if (st.provider && st.provider!==w.provider) {
      st.account=null;
      st.chainOk=false;
      st.gsBalance=null;
    }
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
      st.account = firstAccount(a);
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

  async function sendBatch(draft, reviewed, valid) {
    const pv = st.provider;
    const account = draft.account.toLowerCase();
    const unchanged = () => valid() && pv && pv === st.provider && st.account?.toLowerCase() === account;
    if (!unchanged()) throw Error("Wallet changed.");
    const {tx,fee,rows} = await window.RefinedPixMarket.prepare(window.RefinedPixChain, draft);
    if (tx.from !== reviewed.tx.from || tx.to !== reviewed.tx.to || tx.value !== reviewed.tx.value ||
        tx.data !== reviewed.tx.data || fee !== reviewed.fee ||
        rows.some((r,i)=>r.seed !== reviewed.rows[i].seed || r.listing?.price !== reviewed.rows[i].listing?.price)) {
      throw Error("Details changed. Check again.");
    }
    const [chain, accounts] = await Promise.all([
      pv.request({method:"eth_chainId"}), pv.request({method:"eth_accounts"})
    ]);
    if (!unchanged() || Number(chain)!==42 || firstAccount(accounts)?.toLowerCase() !== account)
      throw Error("Check the wallet and LUKSO network.");
    return pv.request({method:"eth_sendTransaction",params:[tx]});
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
      showConnectFallback();
      return null;
    }
    st.busy = true;
    emit();
    try {
      const requested = (await pv.request({ method: "eth_requestAccounts", params: [] })) || [];
      const account = firstAccount(requested);
      if (!account) return null;
      st.account = account;
      await refreshSquareBalance().catch(() => {});
      await checkChain().catch(() => {});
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

  let initWait = null;
  function initProvider() {
    if (initWait) return initWait;
    initWait = (async () => {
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
    })();
    return initWait;
  }

  const $ = (id) => document.getElementById(id);

  function hideMenu() {
    const menu = $("wallet-menu");
    if (menu) menu.hidden = true;
    const btn = $("wallet-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function hidePicker() {
    document.getElementById("wallet-pick")?.remove();
  }

  function hideConnectFallback() {
    const dialog = $("wallet-connect");
    if (dialog?.open) dialog.close();
  }

  function fillConnectFallback() {
    const Connect = window.RefinedPixConnect;
    if (!Connect) return;
    const choices = Connect.connectChoices({
      href: location.href,
      ua: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
    });
    const up = $("wallet-connect-up");
    const rabby = $("wallet-connect-rabby");
    const hint = $("wallet-connect-hint");
    const apply = (link, choice) => {
      if (!link) return;
      link.href = choice.href;
      link.textContent = choice.label;
      if (choices.handoff) {
        link.removeAttribute("target");
      } else {
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
      }
    };
    apply(up, choices.up);
    apply(rabby, choices.rabby);
    if (hint) hint.textContent = choices.copyHint;
  }

  function showConnectFallback() {
    hidePicker();
    hideMenu();
    fillConnectFallback();
    const dialog = $("wallet-connect");
    if (dialog && !dialog.open) dialog.showModal();
  }

  async function copySiteLink() {
    const btn = $("wallet-connect-copy");
    const href = location.href;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href);
        copied = true;
      }
    } catch {}
    if (!copied) {
      const field = document.createElement("textarea");
      field.value = href;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.append(field);
      field.select();
      try { copied = document.execCommand("copy"); } catch {}
      field.remove();
    }
    if (btn) {
      btn.textContent = copied ? "Copied" : "Copy site link";
      if (copied) setTimeout(() => { if (btn.textContent === "Copied") btn.textContent = "Copy site link"; }, 1600);
    }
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
    $("wallet-connect-copy")?.addEventListener("click", () => copySiteLink());
    $("wallet-connect-close")?.addEventListener("click", () => hideConnectFallback());
    $("wallet-connect")?.addEventListener("click", (e) => {
      if (e.target === $("wallet-connect")) hideConnectFallback();
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#wallet") && !e.target.closest("#wallet-pick")) hideMenu();
    });
  }

  window.RefinedPixChain = {
    LUKSO, BURNT_PIX, GEN_SQUARE, SEL,
    short, isAddr,
    getSnapshot, onChange,
    connect, disconnect, sendBatch,
    refreshSquareBalance, readSquareHoldings, squareScript,
    fractalAddress, readIterations, readSeeds,
    tokenIdsOf, readImages,
    mapCalls, aggregateCalls, encodeAggregate, decodeAggregate, MULTICALL3, callAt, rpc,
    init: initProvider,
  };

  if (typeof document === "undefined") return;
  function boot() {
    bindUi();
    let resume=false;
    try { resume=sessionStorage.getItem(SESSION_KEY)==="1"; } catch {}
    const view = new URLSearchParams(location.search).get("view");
    const blocks = view === "blocks" || String(location.hash || "").replace(/^#/, "").toLowerCase() === "blocks";
    if(resume || view==="mine" || blocks) initProvider();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
