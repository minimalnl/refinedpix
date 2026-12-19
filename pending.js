// Tracking is read-only. Only a wallet-returned hash starts a new record.
(function(root) {
  const prefix="refinedpix.pending.42.";
  const labels={list:"List",delist:"Delist",transfer:"Transfer",approve:"Approve HUP",revoke:"Revoke HUP"};
  const key=account=>prefix+account.toLowerCase()+".";
  const validHash=h=>typeof h==="string" && /^0x[0-9a-f]{64}$/i.test(h);
  const number=x=>typeof x==="string" && /^0x[0-9a-f]{1,64}$/i.test(x);
  function parse(raw,hash) {
    try {
      const {tokens,step,next,time}=JSON.parse(raw);
      if(!validHash(hash) || !Array.isArray(tokens) || !tokens.length || tokens.length>50 ||
        tokens.some(t=>typeof t!=="string" || !/^0x0{24}[0-9a-f]{40}$/.test(t)) ||
        typeof step!=="string" || !Object.hasOwn(labels,step) || !Number.isSafeInteger(time)) return null;
      return {hash,tokens,step,time,next:step==="approve"?"list":step==="delist"&&next==="revoke"?"revoke":null};
    } catch { return null; }
  }
  function records(account) {
    const entries=[];
    try {
      const start=key(account);
      for(let i=0;i<localStorage.length;i++) {
        const name=localStorage.key(i);
        if(!name?.startsWith(start)) continue;
        const row=parse(localStorage.getItem(name),name.slice(start.length));
        if(row) entries.push(row);
      }
    } catch {}
    return entries;
  }
  function save(account,row) {
    try {
      localStorage.setItem(key(account)+row.hash,JSON.stringify(row));
      return true;
    } catch { return false; }
  }
  function remove(account,hash) {
    try { localStorage.removeItem(key(account)+hash); } catch {}
  }
  function overlaps(rows,tokens) {
    const chosen=new Set(tokens);
    return rows.some(r=>r.tokens.some(t=>chosen.has(t)));
  }
  function decimal(wei,n) {
    const v=wei.toString().padStart(n+1,"0");
    return (v.slice(0,-n)+"."+v.slice(-n)).replace(/0+$/,"").replace(/\.$/,"");
  }
  function gasCost(wei) {
    // Keep small costs visible and show at most six fractional places.
    if(wei>0n && wei<1000000000000n) return "<0.000001";
    const scale=1000000000000n;
    return (wei%scale?"≈ ":"")+decimal((wei+scale/2n)/scale,6);
  }
  async function status(rpc,hash) {
    const r=await rpc("eth_getTransactionReceipt",[hash]);
    if(r) {
      if(r.transactionHash?.toLowerCase()!==hash.toLowerCase() || !["0x0","0x1"].includes(r.status))
        throw Error("Invalid receipt");
      const fee=number(r.gasUsed)&&number(r.effectiveGasPrice)?
        " · "+gasCost(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice))+" LYX gas":"";
      const success=r.status==="0x1";
      return {done:true,success,message:(success?"Confirmed":"Failed")+fee};
    }
    const tx=await rpc("eth_getTransactionByHash",[hash]);
    if(!tx) return {message:"No receipt yet. Check your wallet before retrying."};
    const cap=tx.maxFeePerGas??tx.gasPrice;
    if(number(cap) && tx.blockNumber==null) {
      const block=await rpc("eth_getBlockByNumber",["latest",false]);
      const base=block?.baseFeePerGas;
      if(number(base) && BigInt(base)>BigInt(cap)) return {
        message:"Pending · Max fee "+decimal(BigInt(cap),9)+" gwei is below the latest base fee of "+decimal(BigInt(base),9)+" gwei."
      };
    }
    return {message:"Waiting for confirmation on LUKSO…"};
  }
  const api={key,labels,parse,validHash,records,save,remove,overlaps,status};
  if(typeof module!=="undefined") module.exports=api;
  root.RefinedPixPending=api;
})(globalThis);
