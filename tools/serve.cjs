const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const types = {js:"text/javascript",html:"text/html",css:"text/css",json:"application/json"};
const files = new Set(["index.html","style.css","theme.js","connect.js","chain.js","bulk.js","square-theme.js","detail.js","viewer.js","market.js","gallery.js","wallet.js","pending.js","blocks.js","catalog.js","catalog.json","previews.json","estimates.json"]);
http.createServer((req,res)=>{
  const url = req.url.split("?")[0];
  const name = url === "/" ? "index.html" : url.slice(1);
  if(!files.has(name) || !["GET","HEAD"].includes(req.method)) {res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type",types[name.split(".").at(-1)]+"; charset=utf-8");
  res.setHeader("Cache-Control","no-cache");
  fs.createReadStream(path.join(__dirname,"..",name)).on("error",()=>{res.writeHead(404);res.end();}).pipe(res);
}).listen(4381,"127.0.0.1",()=>console.log("http://127.0.0.1:4381/"));
