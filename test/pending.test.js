const test=require("node:test");
const assert=require("node:assert/strict");
const P=require("../pending.js");
const hash="0x"+"ab".repeat(32), token="0x"+"00".repeat(12)+"aa".repeat(20);
const row={hash,step:"transfer",tokens:[token],time:123};

test("tracking accepts only a valid hash, known action and bounded Pix IDs",()=>{
  assert.equal(P.parse(JSON.stringify(row),hash).step,"transfer");
  assert.equal(P.parse("not json",hash),null);
  assert.equal(P.parse(JSON.stringify(row),"../other"),null);
  for(const entry of [{step:"constructor"},{tokens:["bad"]},{tokens:[]},{tokens:Array(51).fill(token)}])
    assert.equal(P.parse(JSON.stringify({...row,...entry}),hash),null);
  assert.equal(P.overlaps([row],["other",token]),true);
  assert.equal(P.overlaps([row],["other"]),false);
  assert.equal(P.key("0xABC"),P.key("0xabc"));
  assert.notEqual(P.key("0xABC"),P.key("0xDEF"));
});

test("receipt wins over pending fee checks, failed and malformed receipts stay distinct",async()=>{
  const result=await P.status(async method=>{
    assert.equal(method,"eth_getTransactionReceipt");
    return {transactionHash:hash,status:"0x1",gasUsed:"0x5208",effectiveGasPrice:"0x3b9aca00"};
  },hash);
  assert.equal(result.success,true);
  assert.match(result.message,/0\.000021 LYX/);
  const failed=await P.status(async()=>({transactionHash:hash,status:"0x0"}),hash);
  assert.equal(failed.done,true);
  assert.equal(failed.success,false);
  await assert.rejects(P.status(async()=>({transactionHash:token,status:"0x1"}),hash));
  await assert.rejects(P.status(async()=>{throw Error("offline")},hash));
});
test("missing mempool data never means success or failure",async()=>{
  const result=await P.status(async()=>null,hash);
  assert(!result.done);
  assert.match(result.message,/No receipt/);
});
test("only flag fees strictly below the latest block base fee",async()=>{
  for(const base of [324000000,242000000,200000000]){
    const responses=[null,{maxFeePerGas:"0x"+(242000000).toString(16)},{baseFeePerGas:"0x"+base.toString(16)}];
    const state=await P.status(async()=>responses.shift(),hash);
    assert(!state.done);
    assert.equal(state.message.includes("below"),base>242000000);
    if(base===324000000) assert.match(state.message,/0\.242 gwei.*0\.324 gwei/);
  }
});

test("gas costs use integer rounding and keep sub-micro amounts visible",async()=>{
  for(const [wei,cost] of [[430848413827862n,"≈ 0.000431"],[123n,"<0.000001"]]) {
    const r=await P.status(async()=>({transactionHash:hash,status:"0x1",gasUsed:"0x1",effectiveGasPrice:"0x"+wei.toString(16)}),hash);
    assert.equal(r.message,"Confirmed · "+cost+" LYX gas");
  }
});
