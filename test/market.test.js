const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../bulk.js");
const M = require("../market.js");
const G = require("../gallery.js");
const V = require("../viewer.js");
const account="0x"+"ab".repeat(20), to="0x"+"12".repeat(20);
const tokens=[1,2].map(n=>"0x"+B.word(n));
const rows=tokens.map(token=>({token,owner:account,approved:false}));
const request={account,tokens,action:"list",price:"20,5",ref:"3.25"};
const sale=(tokenId,id)=>({seller:account,tokenId,id});

test("LYX and referral conversions never round or clamp",()=>{
  assert.equal(M.parse("20,5",18),20500000000000000000n);
  assert.equal(M.parse("0.000000000000000001",18),1n);
  assert.equal(M.parse("3,25",2),325n);
  assert.equal(M.format(20500000000000000000n),"20.5");
  for(const price of ["0","-1","1e4","", "0.0000000000000000001"]) assert.throws(()=>M.validate({...request,price}));
  for(const ref of ["50.01","-1","0.001"]) assert.throws(()=>M.validate({...request,ref}));
});
test("UP batch authorizes only selected tokens and only as needed",()=>{
  const tx=M.build(request,[rows[0],{...rows[1],approved:true}]);
  assert.equal(tx.to,account);
  assert.equal(tx.from,account);
  assert.equal(tx.value,"0x0");
  assert.ok(tx.data.startsWith("0x31858452"));
  assert.equal(tx.data.split("86a10ddd").length,2);
  assert.equal(tx.data.split("42932a06").length,3);
  assert.ok(tx.data.includes(B.word(20500000000000000000n)+B.word(325)));
  assert.equal(B.encodeSupportsInterface("24871b3d"),"0x01ffc9a724871b3d"+"0".repeat(56));
});
test("block wrong owners, duplicate tokens, mixed listings and oversized batches",()=>{
  assert.throws(()=>M.build(request,[rows[0],{...rows[1],owner:to}]));
  assert.throws(()=>M.build(request,[rows[0],{...rows[1],listing:sale(tokens[1],1)}]));
  assert.throws(()=>M.validate({...request,tokens:[tokens[0],tokens[0]]}));
  assert.throws(()=>M.validate({...request,tokens:Array.from({length:51},(_,i)=>"0x"+B.word(i+1))}));
  assert.throws(()=>M.build({...request,action:"delist"},rows));
});
test("cancel the exact HUP listing and revoke outstanding permission",()=>{
  const listed=rows.map((r,i)=>({...r,listing:sale(r.token,i+1),approved:true}));
  const req={...request,action:"delist"};
  const tx=M.build(req,listed);
  assert.equal(tx.data.split("305a67a8").length,3);
  assert.equal(tx.data.split("db8c9663").length,3);
  listed[1].listing.seller=to;
  assert.throws(()=>M.build(req,listed));
});
test("transfer has a single recipient and no forced delivery",()=>{
  const req={account,tokens,action:"transfer",to};
  for(const bad of [B.ZERO_ADDRESS,B.BURNT_PIX,B.HUP_TRADE,account,""]) assert.throws(()=>M.build({...req,to:bad},rows));
  const tx=M.build(req,rows);
  assert.ok(tx.data.includes(B.encodeTransferBatch({from:[account,account],to:[to,to],tokenIds:tokens,force:[false,false],data:["0x","0x"]}).slice(2)));
});
test("listing links require a matching active LSP8 listing",()=>{
  const encoded="0x"+[account,B.BURNT_PIX,1,1,0,0,10,0,1,1].map(B.word).join("");
  assert.equal(M.href(M.decode(encoded,tokens[0],57)),"https://hup.social/nfts/42/57");
  assert.throws(()=>M.decode(encoded,tokens[1],57));
  assert.throws(()=>M.decode(encoded.slice(0,-1)+"0",tokens[0],57));
  assert.throws(()=>M.number(null));
});
test("search includes unloaded cards, supports pasted lists and sorts unknown gas last",()=>{
  const items=[G.row(["a".repeat(40),14,0,0]),G.row(["b".repeat(40),141,400,3100]),G.row(["c".repeat(40),27,10,2900])];
  assert.deepEqual(G.search(items,"#14, 27").map(r=>r.seed),["14","27"]);
  assert.equal(G.search(items,"14").length,2);
  assert.equal(G.search(items,"0xbbbb")[0].seed,"141");
  assert.deepEqual(B.sortWalletPix(items,"gas").map(r=>r.seed),["27","141","14"]);
});
test("only explicit, valid simulation steps on HTTPS are used",()=>{
  assert.deepEqual(V.STEPS.map(s=>s.key),G.STEPS);
  const items={14:{steps:["1m","3m","7m"]}};
  assert.deepEqual(G.stepsFor("14",{base:"https://cdn.example/pix",items}),{"1m":"https://cdn.example/pix/14_1m.webp","7m":"https://cdn.example/pix/14_7m.webp"});
  assert.deepEqual(G.stepsFor("14",{base:"http://example.org",items}),{});
  assert.deepEqual(G.stepsFor("15",{base:"https://example.org",items}),{});
});

test("UP transfer, delist and list accept up to 50 distinct Pix",()=>{
  const fifty=Array.from({length:50},(_,i)=>"0x"+B.word(i+1));
  const batch={account,action:"transfer",to,tokens:fifty};
  const facts=fifty.map(token=>({token,owner:account,approved:false}));
  assert.ok(M.build(batch,facts).data.includes("7e87632c"));
  assert.throws(()=>M.validate({...batch,tokens:[...fifty,"0x"+B.word(51)]}));
  const listing=M.build({...request,tokens:fifty},facts);
  assert.equal(listing.data.split("86a10ddd").length-1,50);
  assert.throws(()=>M.validate({...request,tokens:[...fifty,"0x"+B.word(51)]}));
  assert.throws(()=>M.validate({...request,account:G.SECOND}));
  const delist={...request,action:"delist",tokens:fifty};
  const listed=facts.map((r,i)=>({...r,listing:sale(r.token,i+1),approved:true}));
  const tx=M.build(delist,listed);
  assert.equal(tx.data.split("305a67a8").length-1,50);
  assert.equal(tx.data.split("db8c9663").length-1,50);
  assert.throws(()=>M.validate({...delist,tokens:[...fifty,"0x"+B.word(51)]}));
  assert.throws(()=>M.validate({...delist,account:G.SECOND,tokens}));
  assert.throws(()=>M.build(batch,facts.map((r,i)=>i===49?{...r,listing:sale(r.token,77)}:r)));
});
test("reject a recipient without the UP interface before each transfer simulation",async()=>{
  const C={callAt:async()=>"0x"+B.word(0)};
  await assert.rejects(M.prepare(C,{account,action:"transfer",to,tokens}),/Recipient/);
});

test("only the exact saved pair can opt into direct delivery",()=>{
  const destination="0x1F63a5d9d073206cF0CE33bcE8c8499A2d71Eb1f";
  assert.equal(M.savedRecipient(G.HOME),destination);
  assert.equal(M.savedRecipient(account),"");
  const direct={account:G.HOME,action:"transfer",to:destination,direct:true,tokens};
  const sender=G.HOME.toLowerCase();
  const owned=rows.map(r=>({...r,owner:sender}));
  const forced=B.encodeTransferBatch({from:[sender,sender],to:[destination,destination],tokenIds:tokens,force:[true,true],data:["0x","0x"]});
  assert.ok(M.build(direct,owned).data.includes(forced.slice(2)));
  assert.ok(!M.build({...direct,direct:false},owned).data.includes(forced.slice(2)));
  for(const change of [{account},{to},{action:"list"},{direct:"true"},{to:destination.slice(0,-1)+"0"}])
    assert.throws(()=>M.validate({...direct,...change}));
});
test("direct transfers stop if the recipient has code or the RPC returns incomplete data",async()=>{
  for(const code of ["0xabc","0x00",null]){
    const C={rpc:async()=>code};
    await assert.rejects(M.prepare(C,{account:G.HOME,action:"transfer",to:M.savedRecipient(G.HOME),tokens,direct:true}),/contract code/);
  }
});

test("1F63 can return only to 7070, via the registry with force off",()=>{
  const sender=M.savedRecipient(G.HOME);
  const from=sender.toLowerCase();
  const recipient=M.savedRecipient(sender);
  assert.equal(recipient,G.HOME);
  assert.ok(Object.isFrozen(M));
  const d={account:sender,to:recipient,tokens,action:"transfer"};
  const facts=rows.map(r=>({...r,owner:from}));
  assert.deepEqual(M.build(d,facts),{from,to:B.BURNT_PIX,value:"0x0",
    data:B.encodeTransferBatch({from:[from,from],to:[recipient,recipient],tokenIds:tokens,force:[false,false],data:["0x","0x"]})});
  for(const change of [{to},{direct:true},{to:recipient.slice(0,-1)+"0"}])
    assert.throws(()=>M.build({...d,...change},facts));
  assert.throws(()=>M.build(d,rows));
});
test("reject a changed 1F63 sender and a destination without UP support",async()=>{
  const d={account:M.savedRecipient(G.HOME),to:G.HOME,tokens,action:"transfer"};
  await assert.rejects(M.prepare({callAt:async()=>"0x"},d),/Universal Profile/);
  const C={callAt:async()=>"0x"+B.word(1),rpc:async method=>method==="eth_chainId"?"0x2a":"0x01"};
  await assert.rejects(M.prepare(C,d),/sending address/);
});

test("public gallery combines one block of holdings, deduplicates and flags a missing wallet",async()=>{
  const C={rpc:async()=>"0x1a",tokenIdsOf:async(owner,block)=>{
    assert.equal(block,"0x1a");
    return owner===G.HOME?[tokens[0]]:tokens;
  }};
  const result=await G.combined(C);
  assert.equal(result.entries.size,2);
  assert.equal(result.entries.get(tokens[1]),"1F63");
  C.tokenIdsOf=async owner=>{if(owner===G.SECOND) throw Error();return tokens;};
  const partial=await G.combined(C);
  assert.equal(partial.missing,"1F63");
  assert.equal(partial.entries.get(tokens[1]),"7070");
});
test("1F63 listings separate permission, listing, cancellation and revocation",()=>{
  const sender=G.SECOND,owner=sender.toLowerCase(),token=tokens[0];
  const d={...request,account:sender,tokens:[token]};
  const row={owner,token,approved:false};
  const auth=M.build(d,[row]);
  assert.equal(auth.to,B.BURNT_PIX);
  assert.equal(auth.data,B.encodeAuthorizeOperator(B.HUP_TRADE,token,"0x"));
  row.approved=true;
  const list=M.build(d,[row]);
  assert.equal(list.to,B.HUP_TRADE);
  assert.equal(list.data,B.encodeList({seller:owner,tokenId:token,price:M.parse(d.price,18),referralBps:325n}));
  const listed={...row,listing:{seller:owner,id:17,tokenId:token}};
  assert.equal(M.build({...d,action:"delist"},[listed]).data,B.encodeCancelListing(17));
  assert.throws(()=>M.build({...d,action:"revoke"},[listed]));
  const revoke=M.build({...d,action:"revoke"},[row]);
  assert.equal(revoke.to,B.BURNT_PIX);
  assert.ok(revoke.data.startsWith("0xdb8c9663"+B.word(B.HUP_TRADE)+B.word(token)));
  assert.throws(()=>M.validate({...d,tokens}));
  assert.throws(()=>M.validate({...d,account:G.HOME,action:"revoke"}));
});

test("per-Pix terms are keyed by ID and blank fields inherit independently",()=>{
  const d={...request,overrides:{[tokens[1]]:{price:"",ref:"0"},[tokens[0]]:{price:"7,1",ref:" "}}};
  const first={price:7100000000000000000n,referralBps:325n};
  const second={price:20500000000000000000n,referralBps:0n};
  assert.deepEqual(M.terms(d,tokens[0]),first);
  assert.deepEqual(M.terms(d,tokens[1]),second);
  const tx=M.build({...d,tokens:tokens.slice().reverse()},rows.slice().reverse());
  for(const [i,t] of tokens.entries()){
    const data=B.encodeList({seller:account,tokenId:t,...(i?second:first)});
    assert(tx.data.includes(data.slice(2)));
  }
  assert.throws(()=>M.validate({...d,price:""}));
  for(const invalid of [{price:"0"},{price:"-2"},{ref:"50.01"},{ref:"2.111"},{price:"1e2"}])
    assert.throws(()=>M.validate({...request,overrides:{[tokens[0]]:invalid}}));
});
test("fully customized pricing needs no default, even across a separate approval",()=>{
  const sender=G.SECOND,token=tokens[0];
  const d={...request,account:sender,tokens:[token],price:"",overrides:{[token]:{price:"2",ref:"0"}}};
  const row={token,owner:sender.toLowerCase(),approved:false};
  assert.equal(M.build(d,[row]).data,B.encodeAuthorizeOperator(B.HUP_TRADE,token,"0x"));
  const tx=M.build(d,[{...row,approved:true}]);
  assert.equal(tx.data,B.encodeList({seller:sender.toLowerCase(),tokenId:token,price:2000000000000000000n,referralBps:0n}));
});
