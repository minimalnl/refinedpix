// HUP listings on LUKSO. Only the connected Universal Profile may submit a reviewed plan.
(function (root, B) {
  const PIX = B.BURNT_PIX, HUP = B.HUP_TRADE;
  const TRANSFER_LIMIT = 50;
  const HUP_LIMIT = 50, DELIST_LIMIT = 50;
  // Only this sender/recipient pair may opt in to a non-LSP1 transfer.
  const home = "0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD";
  const allowedFrom = home.toLowerCase();
  const allowedTo = "0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";
  function isDirectAccount(account) { return String(account).toLowerCase()===allowedTo.toLowerCase(); }
  function actionLimit(action,account) {
    return isDirectAccount(account) && action!=="transfer" ? 1 : limitFor(action);
  }
  function savedRecipient(account) {
    if(isDirectAccount(account)) return home;
    return String(account).toLowerCase()===allowedFrom ? allowedTo : "";
  }
  const limitFor = action => action === 'transfer' ? TRANSFER_LIMIT : action === 'delist' ? DELIST_LIMIT : HUP_LIMIT;
  const fingerprint = "bd55f5b1c8e40ff76c3c9eab58f5864a8407ba65deec010ab6650230dca3ceb5";
  const active = token => ({ to: HUP, data: "0x789bbd09" + B.word(PIX) + B.word(token) });
  const listing = id => ({ to: HUP, data: B.encodeGetListing(id) });
  const purchasable = id => ({ to: HUP, data: "0x5a12b0a3" + B.word(id) });
  const address = value => "0x" + B.word(value).slice(-40);
  function number(raw) {
    if (!/^0x[0-9a-f]{64}$/i.test(raw)) throw Error("Incomplete chain data. Try again.");
    return BigInt(raw);
  }
  function parse(value, precision) {
    const s = String(value).trim().replace(",", ".");
    if (!/^\d{1,40}(\.\d+)?$/.test(s)) throw Error("Enter a decimal number.");
    const [whole, fraction = ""] = s.split(".");
    if (fraction.length > precision) throw Error("Too many decimal places.");
    return BigInt(whole + fraction.padEnd(precision, "0"));
  }
  function format(n, precision=18) {
    const s = String(n).padStart(precision+1, "0");
    return (s.slice(0,-precision)+"."+s.slice(-precision)).replace(/0+$/, "").replace(/\.$/, "");
  }
  function decode(raw, token, id) {
    const row = B.decodeListing(raw);
    if (!row || row.collection !== PIX || !row.isLsp8 || row.tokenId !== token.toLowerCase() ||
        row.status !== 1 || row.price <= 0n || BigInt(id) <= 0n) throw Error("Listing changed. Refresh first.");
    return {...row, id: String(id)};
  }
  function href(row) { return "https://hup.social/nfts/42/" + BigInt(row.id); }
  function label(row) { return row.token === B.ZERO_ADDRESS ? format(row.price) + " LYX" : "Listed"; }
  // Resolve each field independently. An explicit zero referral overrides the default.
  function terms(d,token) {
    const override=d.overrides?.[token];
    const price=parse(String(override?.price??"").trim()||d.price,18);
    const referralBps=parse(String(override?.ref??"").trim()||d.ref,2);
    if(price<=0n) throw Error("Enter a price above zero.");
    if(referralBps>5000n) throw Error("Referral must be between 0 and 50%.");
    return {price,referralBps};
  }
  function validate(d) {
    if (!B.isAddr(d.account) || BigInt(d.account) === 0n || !(["list","delist","transfer"].includes(d.action) || (d.action==="revoke" && isDirectAccount(d.account)))) throw Error("Invalid request.");
    if (!d.tokens.length || d.tokens.length > actionLimit(d.action,d.account) || new Set(d.tokens).size !== d.tokens.length ||
        d.tokens.some(t=>!/^0x0{24}[a-f0-9]{40}$/.test(t) || BigInt(t) === 0n)) throw Error("Select up to " + actionLimit(d.action,d.account) + " different Pix.");
    if(isDirectAccount(d.account) && (d.direct || (d.action==="transfer" && d.to!==home)))
      throw Error("This address can only transfer back to 7070.");
    if(d.direct!==undefined && typeof d.direct!=="boolean") throw Error("Invalid transfer option.");
    if(d.direct && (d.action!=="transfer" || !savedRecipient(d.account) || d.to!==savedRecipient(d.account)))
      throw Error("Direct transfer is restricted to the saved recipient.");
    if (d.action === "list") {
      for(const token of d.tokens) terms(d,token);
    }
    if (d.action === "transfer" && (!B.isAddr(d.to) || BigInt(d.to) === 0n ||
        [d.account.toLowerCase(),PIX,HUP].includes(d.to.toLowerCase()))) throw Error("Enter a different recipient address.");
  }
  function build(d, rows) {
    validate(d);
    const ops = [];
    const add = (to,data) => ops.push({to,data});
    const account = d.account.toLowerCase();
    for (const [i,t] of d.tokens.entries()) {
      const row = rows[i];
      if (!row || row.owner !== account || row.token !== t) throw Error("Ownership changed. Refresh first.");
      if(d.action==="revoke") {
        if(row.listing) throw Error("Delist first, then revoke HUP permission.");
        if(!row.approved) throw Error("No HUP permission to revoke.");
        add(PIX,"0xdb8c9663"+B.word(HUP)+B.word(t)+B.word(0)+B.word(128)+B.word(0));
      } else if (d.action === "delist") {
        if (!row.listing || row.listing.seller !== account || row.listing.tokenId !== t) throw Error("Select your active listings only.");
        add(HUP,B.encodeCancelListing(row.listing.id));
        if (row.approved && !isDirectAccount(account)) add(PIX,"0xdb8c9663"+B.word(HUP)+B.word(t)+B.word(0)+B.word(128)+B.word(0));
      } else {
        if (row.listing) throw Error("Delist listed Pix first.");
        if (d.action === "list") {
          if (!row.approved) add(PIX,B.encodeAuthorizeOperator(HUP,t,"0x"));
          if(row.approved || !isDirectAccount(account)) add(HUP,B.encodeList({seller:account,tokenId:t,...terms(d,t)}));
        }
      }
    }
    const each = x => d.tokens.map(()=>x);
    if (d.action === "transfer") add(PIX,B.encodeTransferBatch({
      from:each(account),to:each(d.to),tokenIds:d.tokens,force:each(d.direct===true),data:each("0x")
    }));
    if(isDirectAccount(account)) {
      if(ops.length!==1) throw Error("Only one operation per wallet review.");
      return {from:account,to:ops[0].to,value:"0x0",data:ops[0].data};
    }
    return {from:account,to:account,value:"0x0",data:B.encodeExecuteBatch({
      operationsType:ops.map(()=>0),values:ops.map(()=>0),targets:ops.map(o=>o.to),datas:ops.map(o=>o.data)
    })};
  }
  async function prepare(C,d) {
    validate(d);
    if(d.direct) {
      if(await C.rpc("eth_getCode",[d.to,"latest"])!=="0x")
        throw Error("The saved address has contract code. Direct transfer blocked.");
    } else if(d.action==="transfer") {
      const up=await C.callAt(d.to,B.encodeSupportsInterface("24871b3d"));
      if(up!=="0x"+B.word(1)) throw Error("Recipient must be a LUKSO Universal Profile.");
    }
    const batch = calls => C.aggregateCalls(calls);
    const directAccount=isDirectAccount(d.account);
    const [code,network,info] = await Promise.all([
      C.rpc("eth_getCode",[HUP,"latest"]), C.rpc("eth_chainId",[]),
      directAccount ? C.rpc("eth_getCode",[d.account,"latest"]) : batch([{to:d.account,data:B.encodeSupportsInterface("24871b3d")},{to:d.account,data:"0x8da5cb5b"},{to:HUP,data:"0x5faad8c5"}])
    ]);
    if (Number(network)!==42) throw Error("Use LUKSO mainnet.");
    if (directAccount && info!=="0x") throw Error("The sending address has contract code. Transfer blocked.");
    if (!directAccount && number(info[0])!==1n) throw Error("Use a LUKSO Universal Profile.");
    const digest = await crypto.subtle.digest("SHA-256",Uint8Array.from(code.slice(2).match(/../g)||[],x=>parseInt(x,16)));
    const hex = Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
    if (hex!==fingerprint) throw Error("HUP contract changed. Review required.");
    const fee = directAccount ? (d.action==="list" ? number(await C.callAt(HUP,"0x5faad8c5")) : 0n) : number(info[2]);
    const raw = await batch(d.tokens.flatMap(t=>[
      {to:PIX,data:B.encodeTokenOwnerOf(t)},active(t),
      {to:PIX,data:B.encodeIsOperatorFor(HUP,t)},{to:PIX,data:C.SEL.seeds+B.word(t)}
    ]));
    const rows = d.tokens.map((token,i)=>{
      const [owner,id,approved,seed] = raw.slice(i*4,i*4+4).map(number);
      return {owner:address(owner),token,approved:approved===1n,seed:String(seed),id,listing:null};
    });
    const listed = rows.filter(row=>row.id);
    if(listed.length) {
      const details=await batch(listed.map(row=>listing(row.id)));
      listed.forEach((row,i)=>{ row.listing=decode(details[i],row.token,row.id); });
    }
    const tx = build(d,rows);
    if(directAccount) {
      // Standard accounts sign each operation separately. Never bundle or auto-send the next step.
      const step=d.action==="list"&&!rows[0].approved?"approve":d.action;
      const result=await C.rpc("eth_call",[tx,"latest"]);
      if(step==="list" ? number(result)===0n : result!=="0x") throw Error("Wallet simulation failed.");
      const next=step==="approve"?"list":step==="delist"&&rows[0].approved?"revoke":null;
      return {tx,fee,rows,step,next};
    }
    // Simulate the full operation as the profile's owner (normally its Key Manager).
    // Only the user's extension can authorize the real call.
    const simulation = await C.rpc("eth_call",[{...tx,from:address(number(info[1]))},"latest"]);
    if (!/^0x[0-9a-f]{128,}$/i.test(simulation)) throw Error("Batch simulation failed.");
    return {tx,fee,rows};
  }
  const api = {active,listing,purchasable,number,decode,href,label,parse,format,terms,build,prepare,validate,savedRecipient,isDirectAccount,actionLimit,limitFor,TRANSFER_LIMIT,HUP_LIMIT};
  Object.freeze(api);
  if (typeof module!=="undefined") module.exports=api;
  root.RefinedPixMarket=api;
})(globalThis,globalThis.RefinedPixBulk || require("./bulk.js"));
