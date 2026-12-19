// HUP listings on LUKSO. Only the connected Universal Profile may submit a reviewed plan.
(function (root, B) {
  const PIX = B.BURNT_PIX, HUP = B.HUP_TRADE;
  const TRANSFER_LIMIT = 50;
  const HUP_LIMIT = 10;
  const limitFor = action => action === 'transfer' ? TRANSFER_LIMIT : HUP_LIMIT;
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
  function validate(d) {
    if (!B.isAddr(d.account) || BigInt(d.account) === 0n || !["list","delist","transfer"].includes(d.action)) throw Error("Invalid request.");
    if (!d.tokens.length || d.tokens.length > limitFor(d.action) || new Set(d.tokens).size !== d.tokens.length ||
        d.tokens.some(t=>!/^0x0{24}[a-f0-9]{40}$/.test(t) || BigInt(t) === 0n)) throw Error("Select up to " + limitFor(d.action) + " different Pix.");
    if (d.action === "list") {
      if (parse(d.price,18) <= 0n) throw Error("Enter a price above zero.");
      if (parse(d.ref,2) > 5000n) throw Error("Referral must be between 0 and 50%.");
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
      if (d.action === "delist") {
        if (!row.listing || row.listing.seller !== account || row.listing.tokenId !== t) throw Error("Select your active listings only.");
        add(HUP,B.encodeCancelListing(row.listing.id));
        if (row.approved) add(PIX,"0xdb8c9663"+B.word(HUP)+B.word(t)+B.word(0)+B.word(128)+B.word(0));
      } else {
        if (row.listing) throw Error("Delist listed Pix first.");
        if (d.action === "list") {
          if (!row.approved) add(PIX,B.encodeAuthorizeOperator(HUP,t,"0x"));
          add(HUP,B.encodeList({seller:account,tokenId:t,price:parse(d.price,18),referralBps:parse(d.ref,2)}));
        }
      }
    }
    const each = x => d.tokens.map(()=>x);
    if (d.action === "transfer") add(PIX,B.encodeTransferBatch({
      from:each(account),to:each(d.to),tokenIds:d.tokens,force:each(false),data:each("0x")
    }));
    return {from:account,to:account,value:"0x0",data:B.encodeExecuteBatch({
      operationsType:ops.map(()=>0),values:ops.map(()=>0),targets:ops.map(o=>o.to),datas:ops.map(o=>o.data)
    })};
  }
  async function prepare(C,d) {
    validate(d);
    if(d.action==="transfer" && number(await C.callAt(d.to,B.encodeSupportsInterface("24871b3d")))!==1n)
      throw Error("Recipient must be a LUKSO Universal Profile.");
    const batch = calls => C.aggregateCalls(calls);
    const [code,network,info] = await Promise.all([
      C.rpc("eth_getCode",[HUP,"latest"]), C.rpc("eth_chainId",[]),
      batch([{to:d.account,data:B.encodeSupportsInterface("24871b3d")},{to:d.account,data:"0x8da5cb5b"},{to:HUP,data:"0x5faad8c5"}])
    ]);
    if (Number(network)!==42 || number(info[0])!==1n) throw Error("Use a LUKSO Universal Profile.");
    const digest = await crypto.subtle.digest("SHA-256",Uint8Array.from(code.slice(2).match(/../g)||[],x=>parseInt(x,16)));
    const hex = Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
    if (hex!==fingerprint) throw Error("HUP contract changed. Review required.");
    const fee = number(info[2]);
    const raw = await batch(d.tokens.flatMap(t=>[
      {to:PIX,data:B.encodeTokenOwnerOf(t)},active(t),
      {to:PIX,data:B.encodeIsOperatorFor(HUP,t)},{to:PIX,data:C.SEL.seeds+B.word(t)}
    ]));
    const rows = await Promise.all(d.tokens.map(async (token,i)=>{
      const [owner,id,approved,seed] = raw.slice(i*4,i*4+4).map(number);
      const sale = id ? decode(await C.callAt(HUP,B.encodeGetListing(id)),token,id) : null;
      return {owner:address(owner),token,approved:approved===1n,seed:String(seed),listing:sale};
    }));
    const tx = build(d,rows);
    // Simulate the full operation as the profile's owner (normally its Key Manager).
    // Only the user's extension can authorize the real call.
    const simulation = await C.rpc("eth_call",[{...tx,from:address(number(info[1]))},"latest"]);
    if (!/^0x[0-9a-f]{128,}$/i.test(simulation)) throw Error("Batch simulation failed.");
    return {tx,fee,rows};
  }
  const api = {active,listing,purchasable,number,decode,href,label,parse,format,build,prepare,validate,limitFor,TRANSFER_LIMIT,HUP_LIMIT};
  if (typeof module!=="undefined") module.exports=api;
  root.RefinedPixMarket=api;
})(globalThis,globalThis.RefinedPixBulk || require("./bulk.js"));
