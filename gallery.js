(function(root,B,M) {
  const HOME = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
  const SECOND = M.savedRecipient(HOME);
  async function combined(C) {
    // Read both wallets at one block to avoid gaps or double counts during transfers.
    const block=await C.rpc("eth_blockNumber",[]);
    const parts=await Promise.all([HOME,SECOND].map(a=>C.tokenIdsOf(a,block).catch(()=>null)));
    if(!parts[0] && !parts[1]) throw Error("No wallet data.");
    const entries=new Map();
    parts.forEach((ids,i)=>{
      for(const token of ids||[]) entries.set(token,i?"1F63":"7070");
    });
    return {entries,missing:!parts[0]?"7070":!parts[1]?"1F63":""};
  }
  const STEPS = ["1m","2m","4m","7m","10m"];
  function row([hex,seed,iters,gas,listing,home]) {
    if (!/^[a-f0-9]{40}$/.test(hex) || BigInt("0x"+hex)===0n) throw Error("Invalid token.");
    return {tokenId:"0x"+"0".repeat(24)+hex,fractal:"0x"+hex,seed:seed==null?"":String(seed),
      liveIters:iters??null,gasPerIter:gas||null,listed:!!listing,home:!!home,steps:{}};
  }
  function defaultGalleryWallet(wallet) {
    if (wallet == null || wallet === "") return true;
    const value = String(wallet).toLowerCase();
    return value === HOME.toLowerCase() || value === SECOND.toLowerCase();
  }
  function usesGalleryIndex(opts) {
    const mode = opts && opts.mode;
    if (mode && mode !== "home") return false;
    return defaultGalleryWallet(opts && opts.wallet);
  }
  function gallerySource(wallet) {
    const value = String(wallet || "").toLowerCase();
    if (value === HOME.toLowerCase()) return "7070";
    if (value === SECOND.toLowerCase()) return "1F63";
    return "";
  }
  function galleryWalletLabel(walletOrSource) {
    const value = String(walletOrSource || "").trim().toLowerCase();
    if (!value) return "";
    if (value === HOME.toLowerCase() || value === "7070" || value === "studio") return "Studio";
    if (value === SECOND.toLowerCase() || value === "1f63" || value === "vault") return "Vault";
    return "";
  }
  function galleryWalletKey(item) {
    const label = galleryWalletLabel(item && (item.wallet || item.source));
    return label ? label.toLowerCase() : "";
  }
  function galleryWalletAddress(item) {
    const key = galleryWalletKey(item);
    if (key === "studio") return HOME;
    if (key === "vault") return SECOND;
    return "";
  }
  function passesGalleryWallet(item, filter) {
    if (!filter || filter === "all") return true;
    return galleryWalletKey(item) === String(filter).toLowerCase();
  }
  function galleryWalletCounts(items) {
    const counts = { all: 0, vault: 0, studio: 0 };
    for (const item of items || []) {
      if (!B.isRefinedPix(item)) continue;
      counts.all += 1;
      const key = galleryWalletKey(item);
      if (key === "vault" || key === "studio") counts[key] += 1;
    }
    return counts;
  }
  function galleryIndexItem(entry) {
    if (!entry || typeof entry !== "object") return null;
    const tokenId = String(entry.tokenId || "").toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(tokenId) || BigInt(tokenId) === 0n) return null;
    const iterations = B.readCount(entry.iterations);
    const gasUsed = B.readCount(entry.gasUsed);
    let gasPerIter = B.readCount(entry.gasPerIter);
    if ((gasPerIter == null || gasPerIter <= 0) && iterations > 0 && gasUsed != null) {
      gasPerIter = Math.round(gasUsed / iterations);
    }
    const number = entry.number;
    const seed = number == null || number === "" ? "" : (/^\d+$/.test(String(number).trim()) ? String(number).trim().replace(/^0+(?=\d)/, "") : "");
    const wallet = typeof entry.wallet === "string" && B.isAddr(entry.wallet) ? entry.wallet : "";
    return {
      tokenId,
      fractal: "0x" + tokenId.slice(-40),
      seed,
      liveIters: iterations,
      gasPerIter: gasPerIter > 0 ? gasPerIter : null,
      listed: false,
      home: gallerySource(wallet) === "7070",
      source: gallerySource(wallet),
      wallet: wallet || galleryWalletAddress({ source: gallerySource(wallet) }),
      steps: {},
    };
  }
  function normalizeGalleryIndex(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.items) || !data.items.length) return null;
    const items = [];
    const seen = new Set();
    for (const entry of data.items) {
      const item = galleryIndexItem(entry);
      if (!item || seen.has(item.tokenId)) continue;
      seen.add(item.tokenId);
      items.push(item);
    }
    if (!items.length) return null;
    return {
      version: Number.isInteger(Number(data.version)) ? Number(data.version) : 1,
      updatedAt: data.updatedAt ? String(data.updatedAt) : "",
      wallets: Array.isArray(data.wallets) ? data.wallets.filter((wallet) => B.isAddr(wallet)) : [HOME, SECOND],
      count: items.length,
      items,
    };
  }
  function galleryIndexRows(index, wallet) {
    const items = index && Array.isArray(index.items) ? index.items : [];
    if (!wallet) return items.slice();
    const wanted = String(wallet).toLowerCase();
    return items.filter((item) => String(item.wallet || "").toLowerCase() === wanted);
  }
  function usesCollectionIndex(opts) {
    return !!(opts && opts.mode === "collection");
  }
  function collectionIndexItem(entry) {
    if (!entry || typeof entry !== "object") return null;
    const tokenId = String(entry.tokenId || "").toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(tokenId) || BigInt(tokenId) === 0n) return null;
    const iterations = B.readCount(entry.iterations);
    const gasUsed = B.readCount(entry.gasUsed);
    let gasPerIter = B.readCount(entry.gasPerIter);
    if ((gasPerIter == null || gasPerIter <= 0) && iterations > 0 && gasUsed != null) {
      gasPerIter = Math.round(gasUsed / iterations);
    }
    const number = entry.number;
    const seed = number == null || number === "" ? "" : (/^\d+$/.test(String(number).trim()) ? String(number).trim().replace(/^0+(?=\d)/, "") : "");
    const owner = typeof entry.owner === "string" && B.isAddr(entry.owner) ? entry.owner : "";
    return {
      tokenId,
      fractal: "0x" + tokenId.slice(-40),
      seed,
      liveIters: iterations,
      gasPerIter: gasPerIter > 0 ? gasPerIter : null,
      gasUsed: gasUsed,
      listed: !!entry.listed,
      home: false,
      owner,
      r2: true,
      steps: {},
    };
  }
  function normalizeCollectionIndex(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.items) || !data.items.length) return null;
    const items = [];
    const seen = new Set();
    for (const entry of data.items) {
      const item = collectionIndexItem(entry);
      if (!item || seen.has(item.tokenId)) continue;
      seen.add(item.tokenId);
      items.push(item);
    }
    if (!items.length) return null;
    const block = B.readCount(data.block);
    return {
      version: Number.isInteger(Number(data.version)) ? Number(data.version) : 1,
      updatedAt: data.updatedAt ? String(data.updatedAt) : "",
      block: block == null ? null : block,
      count: items.length,
      minIterations: B.readCount(data.minIterations),
      maxIterations: B.readCount(data.maxIterations),
      items,
    };
  }
  function catalogItems(data) {
    const rows = data && Array.isArray(data.rows) ? data.rows : [];
    const items = [];
    for (const entry of rows) {
      try { items.push(row(entry)); } catch {}
    }
    return items;
  }
  function mergeCollectionCatalog(index, catalogData) {
    const catalog = catalogItems(catalogData);
    const top = index && Array.isArray(index.items) ? index.items : [];
    if (!top.length) return catalog;
    const seen = new Set();
    const merged = [];
    for (const item of top) {
      const id = B.tokenKey(item && item.tokenId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(item);
    }
    for (const item of catalog) {
      const id = B.tokenKey(item && item.tokenId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(item);
    }
    return merged;
  }
  function collectionImageUrl(base, item) {
    if (!item || !item.r2) return "";
    return B.collectionPreviewUrl(base, item.tokenId);
  }
  function appendCollectionTokens(items, tokenIds) {
    const list = Array.isArray(items) ? items.slice() : [];
    const seen = new Set(list.map((item) => B.tokenKey(item && item.tokenId)));
    for (const raw of tokenIds || []) {
      const tokenId = String(raw || "").toLowerCase();
      if (!/^0x[0-9a-f]{64}$/.test(tokenId) || seen.has(tokenId) || BigInt(tokenId) === 0n) continue;
      seen.add(tokenId);
      list.push(row([tokenId.slice(-40)]));
    }
    return list;
  }
  function search(items,query) {
    const terms = query.toLowerCase().trim().split(/[\s,;]+/).filter(Boolean).map(s=>s.replace(/^#/,""));
    if (!terms.length) return items;
    if (terms.length>1) {
      const match = new Set(terms);
      return items.filter(r=>match.has(r.seed)||match.has(r.fractal)||match.has(r.tokenId));
    }
    const s = terms[0];
    return items.filter(r=>s.startsWith("0x") ? r.fractal.includes(s)||r.tokenId.includes(s) : r.seed.includes(s));
  }
  // Transfers require exact seed matches, including for a single number.
  function transferRows(items,input) {
    if(input.length>5000) throw Error("List too long. Enter up to "+M.TRANSFER_LIMIT+" Pix.");
    const numbers=input.split(/[\s,;]+/).filter(Boolean).map(s=>s.replace(/^#/,""));
    if(!numbers.length) return [];
    if(numbers.length>M.TRANSFER_LIMIT) throw Error(numbers.length+" numbers. Use up to "+M.TRANSFER_LIMIT+" at a time.");
    const bad=numbers.filter(n=>!/^\d{1,78}$/.test(n));
    if(bad.length) throw Error("Invalid Pix number · "+(bad[0].slice(0,40)||"#"));
    const duplicates=[...new Set(numbers.filter((n,i)=>numbers.indexOf(n)!==i))];
    if(duplicates.length) throw Error("Duplicate numbers · "+duplicates.join(", "));
    const byNumber=new Map(numbers.map(n=>[n,[]]));
    for(const row of items) byNumber.get(row.seed)?.push(row);
    const missing=numbers.filter(n=>!byNumber.get(n).length);
    if(missing.length) throw Error("Not found in this wallet · "+missing.join(", "));
    const ambiguous=numbers.filter(n=>byNumber.get(n).length!==1);
    if(ambiguous.length) throw Error("Multiple matches · "+ambiguous.join(", "));
    const rows=numbers.map(n=>byNumber.get(n)[0]);
    if(new Set(rows.map(r=>r.tokenId)).size!==rows.length) throw Error("Duplicate token. Refresh your wallet.");
    return rows;
  }
  async function checkTransferRows(C,account,rows) {
    const data=await C.mapCalls(rows.flatMap(r=>[
      {to:B.BURNT_PIX,data:C.SEL.seeds+B.word(r.tokenId)},
      {to:B.BURNT_PIX,data:B.encodeTokenOwnerOf(r.tokenId)},M.active(r.tokenId)
    ]));
    const listed=[];
    rows.forEach((r,i)=>{
      const seed=M.number(data[3*i]),owner=M.number(data[3*i+1]);
      if(String(seed)!==r.seed || owner!==BigInt(account)) throw Error("Pix "+r.seed+" changed. Refresh your wallet.");
      if(M.number(data[3*i+2])) listed.push(r.seed);
    });
    if(listed.length) throw Error("Delist first · "+listed.join(", "));
  }
  function stepsFor(seed,config) {
    const available = config?.items?.[seed]?.steps;
    if (!/^\d+$/.test(seed) || !Array.isArray(available) || !config.base) return {};
    try {
      const base = new URL(config.base);
      if (base.protocol!=="https:" || base.username || base.password || base.search || base.hash) return {};
      return Object.fromEntries(STEPS.filter(s=>available.includes(s)).map(s=>[s,
        base.href.replace(/\/$/,"")+"/"+seed+"_"+s+".webp"]));
    } catch {return {};}
  }
  async function populate(C,items) {
    const facts = await C.mapCalls(items.flatMap(r=>[
      {to:C.BURNT_PIX,data:C.SEL.seeds+B.word(r.tokenId)},
      {to:r.fractal,data:C.SEL.iterations},{to:r.fractal,data:"0x221a8729"},M.active(r.tokenId)
    ]));
    items.forEach((r,i)=>{
      const [seed,n,gas,id] = facts.slice(4*i,4*i+4);
      if(seed) r.seed=String(M.number(seed));
      if(n) {
        r.liveIters=Number(M.number(n));
        r.gasPerIter=r.liveIters && gas ? Math.round(Number(M.number(gas))/r.liveIters) : null;
      }
      if(id) r.listed=!!M.number(id);
    });
  }
  async function sales(C,items,opts) {
    const ids = await C.mapCalls(items.map(r=>M.active(r.tokenId)),opts);
    const live = [];
    ids.forEach((raw,i)=>{
      const r=items[i];
      r.listing=null;
      r.saleUnknown=!raw;
      if(!raw) return;
      const id=M.number(raw);
      r.listed=!!id;
      if(id) live.push({r,id});
    });
    const details = await C.mapCalls(live.flatMap(x=>[M.listing(x.id),M.purchasable(x.id)]));
    live.forEach(({r,id},i)=>{
      try {
        const sale=M.decode(details[i*2],r.tokenId,id);
        r.listed=M.number(details[i*2+1])===1n;
        if(r.listed) r.listing=sale;
      } catch {r.saleUnknown=true;}
    });
  }
  const api = {HOME,SECOND,combined,STEPS,row,search,transferRows,checkTransferRows,stepsFor,populate,sales,
    defaultGalleryWallet,usesGalleryIndex,galleryIndexItem,normalizeGalleryIndex,galleryIndexRows,
    gallerySource,galleryWalletLabel,galleryWalletKey,galleryWalletAddress,passesGalleryWallet,galleryWalletCounts,
    usesCollectionIndex,collectionIndexItem,normalizeCollectionIndex,catalogItems,mergeCollectionCatalog,
    collectionImageUrl,appendCollectionTokens};
  if(typeof module!=="undefined") module.exports=api;
  root.RefinedPixGallery=api;
})(globalThis,globalThis.RefinedPixBulk || require("./bulk.js"),globalThis.RefinedPixMarket || require("./market.js"));
