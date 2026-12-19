// Public, read-only snapshot for fast search. No wallet access.
const fs = require("node:fs");
const path = require("node:path");
const B = require("../bulk.js");
global.window = {RefinedPixBulk: B};
require("../chain.js");
const C = window.RefinedPixChain;
const HUP = "0x4bad88a02d8a4926fe50f69a12a3e095e433cec0";
const out = path.join(__dirname, "..", "catalog.json");
const sleep = n => new Promise(resolve => setTimeout(resolve, n));
async function main() {
  const block = await C.rpc("eth_blockNumber", []);
  const call = (to,data) => C.rpc("eth_call", [{to,data},block]);
  const count = Number(await call(C.BURNT_PIX, "0x18160ddd"));
  if (!Number.isSafeInteger(count) || count < 1 || count > 1000000) throw Error("Unexpected supply");
  console.log("Indexing", count, "at", block);
  async function multi(calls) {
    for(let i=0;;i++) {
      try {
        const words = C.decodeAggregate(await call(C.MULTICALL3,C.encodeAggregate(calls)));
        if (words?.length === calls.length && words.every(w=>/^0x[0-9a-f]{64}$/i.test(w))) return words;
        throw Error("Incomplete result");
      } catch (err) {
        if(i===4) throw err;
        await sleep(500 * 2**i);
      }
    }
  }
  const ids7070 = new Set(B.decodeBytes32Array(await call(C.BURNT_PIX,B.encodeTokenIdsOf("0x7070b7Cb8fAe99B6C7DDd0eaBe831DCb6c3047FD"))));
  if (!ids7070.size) throw Error("No 7070 tokens");
  const rows = [];
  for(let n=0; n<count; n+=120) {
    const ids = await multi(Array.from({length: Math.min(count-n,120)},(_,i)=>({to:C.BURNT_PIX,data:"0x92a91a3a"+B.word(n+i)})));
    const facts = await multi(ids.flatMap(id=>[
      {to:C.BURNT_PIX,data:C.SEL.seeds+id.slice(-64)},
      {to:C.fractalAddress(id),data:C.SEL.iterations},
      {to:C.fractalAddress(id),data:"0x221a8729"},
      {to:HUP,data:"0x789bbd09"+B.word(C.BURNT_PIX)+id.slice(-64)}
    ]));
    ids.forEach((id,i)=>{
      const [seed,iters,gas,listing] = facts.slice(i*4,i*4+4).map(Number);
      if(!C.fractalAddress(id)||![seed,iters,gas,listing].every(Number.isSafeInteger)) throw Error("Invalid record");
      rows.push([id.slice(-40),seed,iters,iters?Math.round(gas/iters):0,listing,...(ids7070.has(id)?[1]:[])]);
    });
    if(n%1200===0) console.log(rows.length);
    await sleep(180);
  }
  if(new Set(rows.map(r=>r[0])).size!==count) throw Error("Duplicate");
  fs.writeFileSync(out, JSON.stringify({block,rows}).replaceAll("],[","],\n[")+"\n");
}
main().catch(e=>{ console.error(e);process.exitCode=1; });
