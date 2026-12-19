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
  assert.throws(()=>M.validate({...request,tokens:Array.from({length:11},(_,i)=>"0x"+B.word(i+1))}));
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

test("transfer accepts 50 distinct Pix while both HUP actions stop at 10",()=>{
  const fifty=Array.from({length:50},(_,i)=>"0x"+B.word(i+1));
  const batch={account,action:"transfer",to,tokens:fifty};
  const facts=fifty.map(token=>({token,owner:account,approved:false}));
  assert.ok(M.build(batch,facts).data.includes("7e87632c"));
  assert.throws(()=>M.validate({...batch,tokens:[...fifty,"0x"+B.word(51)]}));
  for (const action of ["list","delist"]) {
    M.validate({...request,action,tokens:fifty.slice(0,10)});
    assert.throws(()=>M.validate({...request,action,tokens:fifty.slice(0,11)}));
  }
  assert.throws(()=>M.build(batch,facts.map((r,i)=>i===49?{...r,listing:sale(r.token,77)}:r)));
});
test("reject a recipient without the UP interface before each transfer simulation",async()=>{
  const C={callAt:async()=>"0x"+B.word(0)};
  await assert.rejects(M.prepare(C,{account,action:"transfer",to,tokens}),/Recipient/);
});
