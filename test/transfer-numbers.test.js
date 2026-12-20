const test=require("node:test");
const assert=require("node:assert/strict");
const G=require("../gallery.js"),B=require("../bulk.js");
const rows=Array.from({length:51},(_,i)=>G.row([(i+1).toString(16).padStart(40,"0"),101+i]));
test("transfer list uses exact numbers and preserves input order and optional hashes",()=>{
  assert.deepEqual(G.transferRows(rows,"#103\n101, #102;104\t105"),[rows[2],rows[0],rows[1],rows[3],rows[4]]);
  assert.deepEqual(G.transferRows(rows,"101"),[rows[0]]);
  assert.deepEqual(G.transferRows(rows,""),[]);
  assert.throws(()=>G.transferRows(rows,"10"),/Not found/);
  assert.throws(()=>G.transferRows(rows,"101 102 #101"),/Duplicate/);
  assert.throws(()=>G.transferRows(rows,"101 9999"),/9999/);
  assert.throws(()=>G.transferRows(rows,"101 102abc"),/Invalid/);
  assert.throws(()=>G.transferRows(rows,"101 1.02"),/Invalid/);
  assert.throws(()=>G.transferRows([...rows,rows[0]],"101"),/Multiple/);
});
test("transfer list never silently truncates a batch",()=>{
  assert.equal(G.transferRows(rows,rows.slice(0,50).map(r=>r.seed).join("\n")).length,50);
  assert.throws(()=>G.transferRows(rows,rows.map(r=>r.seed).join("\n")),/51 numbers/);
  assert.throws(()=>G.transferRows(rows,"101"+" ".repeat(5000)+"105"),/too long/);
});
test("check the whole list against chain ownership, Pix number and HUP status",async()=>{
  const answers=[101,G.HOME,0,102,G.HOME,0].map(n=>"0x"+B.word(n));
  const C={SEL:{seeds:"0x82829f74"},mapCalls:async calls=>{assert.equal(calls.length,6);return answers;}};
  const check=()=>G.checkTransferRows(C,G.HOME,rows.slice(0,2));
  await check();
  answers[5]="0x"+B.word(3);await assert.rejects(check(),/Delist first · 102/);
  answers[5]=null;await assert.rejects(check(),/Incomplete/);
  answers[5]="0x"+B.word(0);
  answers[4]="0x"+B.word(G.SECOND);await assert.rejects(check(),/102 changed/);
  answers[4]="0x"+B.word(G.HOME);
  answers[3]="0x"+B.word(111);await assert.rejects(check(),/102 changed/);
});
