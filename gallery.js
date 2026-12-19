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
  const api = {HOME,SECOND,combined,STEPS,row,search,stepsFor,populate,sales};
  if(typeof module!=="undefined") module.exports=api;
  root.RefinedPixGallery=api;
})(globalThis,globalThis.RefinedPixBulk || require("./bulk.js"),globalThis.RefinedPixMarket || require("./market.js"));
