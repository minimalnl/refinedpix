(() => {
  const B = window.RefinedPixBulk, C = window.RefinedPixChain, M = window.RefinedPixMarket;
  const G = window.RefinedPixGallery, V = window.RefinedPixViewer;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const mode = ["collection","mine"].includes(params.get("view")) ? params.get("view") : "home";
  const shared = C.isAddr(params.get("wallet")) ? params.get("wallet") : null;
  const sourceId=!shared?"both":shared.toLowerCase()===G.HOME.toLowerCase()?"gallery-7070":
    shared.toLowerCase()===G.SECOND.toLowerCase()?"gallery-1f63":null;
  const featured=mode==="home" && !!sourceId;
  let showSources=false, combined=featured;
  const ownerMode = mode === "mine";
  const en = new Intl.NumberFormat("en-US");
  const levels = new Set(B.REFINED_LEVELS), selected = new Set();
  const cards = new Map(), queue = new Set();
  let items = [], matches = [], visible = [], filter = "all", limit = 120, revision = 0, owner = "";
  let picking = false, running = false, config = {}, saleScan = false, scanFailed = false;
  const snapshot = fetch("catalog.json").then(r=>r.json()).catch(()=>null);
  const estimates = fetch("estimates.json").then(r=>r.json()).catch(()=>({}));
  const previews = fetch("previews.json").then(r=>r.json()).catch(()=>({}));
  const viewer = V.mount({
    list:()=>visible, key:r=>r.tokenId, follow:"key", copy,
    image:(r,s)=>s?r.steps[s]:r.chainSrc, preferred:()=>$("step").value,
    ensure:r=>{ if (!r.imageStatus && !r.chainSrc) enqueue(r,true); },
    links:addHup, failed:(r,src)=>setTimeout(()=>failImage(r,src),0)
  });
  const observer = new IntersectionObserver(entries=>{
    for (const e of entries) if(e.isIntersecting) {
      observer.unobserve(e.target);
      const r=e.target.row;
      if (r && e.target.isConnected && !stage(r)) enqueue(r);
    }
  },{rootMargin:"350px"});

  function node(tag,cls,text) {
    const n=document.createElement(tag);
    if(cls) n.className=cls;
    if(text!=null) n.textContent=text;
    return n;
  }
  function link(box,url,title) {
    const a=node("a","",title+" ↗");
    a.href=url;
    a.rel="noopener noreferrer";
    a.target="_blank";
    box.append(a);
  }
  function addHup(box,r) {
    if(r.listing) link(box,M.href(r.listing),M.label(r.listing)+" · HUP");
    else if(r.saleUnknown) link(box,"https://hup.social/nfts/42/collection/"+B.BURNT_PIX+"/"+r.tokenId,"Check HUP");
  }
  async function copy(text) {
    try {await navigator.clipboard.writeText(text);return true;} catch {return false;}
  }
  async function flash(btn,text) {
    const original=btn.textContent;
    btn.textContent=await copy(text)?"Copied":"Copy failed";
    setTimeout(()=>btn.textContent=original,1200);
  }
  function note(text) {
    $("note").textContent=text;
    $("note").hidden=!text;
  }
  function stage(r) {
    const key=$("step").value;
    if(key && r.steps[key]) return key;
    if(r.liveIters===0 && !key) return Object.keys(r.steps).at(-1);
    return "";
  }
  function failImage(r,src) {
    if(!r) return;
    if(r.chainSrc===src) {
      r.chainSrc="";
      r.imageStatus="Image unavailable";
    }
    for (const [k,v] of Object.entries(r.steps)) if(v===src) delete r.steps[k];
    if(cards.has(r)) {
      paint(r);
      if(!stage(r)) enqueue(r);
    }
    viewer.sync();
  }
  function paint(r) {
    const card=cards.get(r);
    if(!card) return;
    const art=card.querySelector(".pix-art"), step=stage(r);
    const src=r.steps[step]||r.chainSrc;
    if(src && art.dataset.src!==src) {
      const img=node("img");
      img.alt="";
      img.decoding="async";
      img.referrerPolicy="no-referrer";
      img.onerror=()=>failImage(r,src);
      img.src=src;
      art.replaceChildren(img);
      art.dataset.src=src;
      if(step) art.append(node("span","sim","Preview · "+step.toUpperCase()));
    } else if(!src) {
      delete art.dataset.src;
      art.textContent=r.imageStatus || (r.liveIters===0?"Unrefined":"Loading…");
    }
    const cap=card.querySelector(".cap");
    const line=node("div","number-line");
    const id=node("button","pix-id",B.pixCaption(r).text);
    id.setAttribute("aria-label","Copy "+id.textContent);
    id.onclick=()=>flash(id,B.pixCaption(r).copy);
    line.append(id);
    const badge=B.refinedBadge(r.liveIters);
    if(badge) line.append(badge);
    const stats=node("div","pix-stats",r.gasPerIter ?
      (r.estimated?"≈ ":"")+en.format(r.gasPerIter)+" gas / iter" : r.liveIters===0?"0 iterations":"Gas unavailable");
    if(showSources && r.source) stats.append(node("span","origin",r.source));
    const links=node("div","links");
    link(links,V.tokenHref(r.tokenId),"Universal Everything");
    addHup(links,r);
    cap.replaceChildren(line,stats,links);
  }
  function enqueue(r,priority=false) {
    if(r.imageStatus || r.chainSrc) return;
    if(r.liveIters===0) {
      r.imageStatus="Unrefined";
      return;
    }
    if(priority) {
      const rest=[...queue];queue.clear();queue.add(r);rest.forEach(x=>queue.add(x));
    } else queue.add(r);
    pump();
  }
  async function pump() {
    if(running) return;
    running=true;
    try {
      while(queue.size) {
        const batch=Array.from(queue).slice(0,4);
        for(const r of batch) {queue.delete(r);r.imageStatus="Loading…";}
        const gen=revision;
        const images=await C.readImages(batch.map(r=>r.fractal)).catch(()=>new Map());
        if(gen!==revision) continue;
        for(const r of batch) {
          const s=B.safePreview(images.get(r.fractal));
          if(s.startsWith("<")) r.chainSrc=URL.createObjectURL(new Blob([s],{type:"image/svg+xml"}));
          else if(s.startsWith("https://")||s.startsWith("data:image/")) r.chainSrc=s;
          r.imageStatus=r.chainSrc?"":"Image unavailable";
          paint(r);
        }
        if(batch.includes(viewer.item())) viewer.sync();
      }
    } finally { running=false; }
  }
  function toggle(r,box) {
    if(box.checked && selected.size<M.TRANSFER_LIMIT) selected.add(r);
    else {box.checked=false;selected.delete(r);}
    selection();
  }
  function selection() {
    $("actions").hidden=!picking;
    $("selected").textContent=selected.size+" / "+M.TRANSFER_LIMIT+" selected";
    const all=$("select-all");
    const checking=$("listed").checked && (saleScan || scanFailed);
    const tooMany=matches.length>M.TRANSFER_LIMIT;
    all.textContent=saleScan?"Checking HUP…":"Select all ("+en.format(matches.length)+")";
    all.disabled=!!checking || !matches.length || tooMany || selected.size===matches.length;
    $("clear").disabled=!selected.size;
    $("select").textContent=picking?"Done":"Select";
    const returning=M.isDirectAccount(owner);
    const listedOnly=$("listed").checked;
    const hint=(returning || !listedOnly) && selected.size>M.actionLimit("list",owner)
      ? (returning?"HUP actions · one Pix at a time":"List up to "+M.HUP_LIMIT+" at a time")
      : tooMany && !checking && !selected.size?"Filter to "+M.TRANSFER_LIMIT+" or fewer to select all":"";
    $("hup-limit").hidden=!hint;
    $("hup-limit").textContent=hint;
    for(const button of document.querySelectorAll("[data-action]")) {
      const transfer=button.dataset.action==="transfer";
      button.hidden=button.dataset.action==="revoke"&&!returning;
      if(transfer) button.textContent=returning?"Transfer to 7070":"Transfer";
      button.disabled=!!checking || !selected.size || (listedOnly && button.dataset.action!=="delist") ||
        selected.size>M.actionLimit(button.dataset.action,owner);
    }
    for(const [r,card] of cards) {
      const box=card.querySelector(".pick");
      if(!box) continue;
      box.checked=selected.has(r);
      box.disabled=!!checking || !box.checked && selected.size>=M.TRANSFER_LIMIT;
      card.classList.toggle("chosen",box.checked);
    }
  }
  function createCard(r) {
    const card=node("article","card pix-card");
    card.row=r;
    cards.set(r,card);
    const thumb=node("div","thumb");
    const button=node("button","pix-art");
    button.setAttribute("aria-label","Open "+B.pixCaption(r).text);
    button.onclick=()=>picking ? card.querySelector(".pick").click() : viewer.open(r);
    thumb.append(button);
    if(picking) {
      const box=node("input","pick");
      box.type="checkbox";
      box.setAttribute("aria-label","Select "+B.pixCaption(r).text);
      box.onchange=()=>toggle(r,box);
      thumb.append(box);
    }
    card.append(thumb,node("div","cap"));
    paint(r);
    observer.observe(card);
    return card;
  }
  function chips() {
    $("pix-levels").hidden=filter!=="refined";
    if(filter!=="refined") return;
    const counts={};
    for(const r of items) {
      const key=B.refinedTier(r.liveIters);
      counts[key]=(counts[key]||0)+1;
    }
    $("pix-levels").replaceChildren(...B.REFINED_LEVELS.map(k=>{
      const b=node("button","pix-level refined refined-"+k.toLowerCase()+(levels.has(k)?" on":""),k+" · "+en.format(counts[k]||0));
      b.disabled=!counts[k];
      b.setAttribute("aria-pressed",levels.has(k));
      b.onclick=()=>{if(levels.has(k)) levels.delete(k);else levels.add(k);refilter();};
      return b;
    }));
  }
  function render() {
    chips();
    matches=G.search(B.filterWalletPix(items,filter),$("search").value)
      .filter(r=>(!$("listed").checked||r.listed) && (filter!=="refined"||B.passesRefinedLevel(r,levels)));
    for(const r of selected) if(!matches.includes(r)) selected.delete(r);
    const sorted=B.sortWalletPix(matches,B.walletSortForView(filter,$("pix-sort").value));
    visible=sorted.slice(0,limit);
    const count=en.format(items.length);
    $("summary").textContent=(matches.length===items.length?count:en.format(matches.length)+" of "+count)+" Burnt Pix · "+
      en.format(items.filter(r=>r.liveIters>0).length)+" refined · "+en.format(items.filter(r=>r.liveIters===0).length)+" unrefined";
    $("more").hidden=limit>=matches.length;
    $("empty").hidden=!!matches.length;
    $("empty").textContent=items.length?"No matching Pix.":"No Burnt Pix in this wallet.";
    observer.disconnect();
    queue.clear();
    cards.clear();
    $("grid").replaceChildren(...visible.map(createCard));
    selection();
    verifyVisible();
    viewer.sync();
  }
  function refilter() {limit=filter==="untouched"?200:120;render();}
  async function verifyVisible() {
    const pending=visible.filter(r=>!r.checked);
    if(!pending.length) return;
    for(const r of pending) r.checked=true;
    const gen=revision;
    const before=pending.map(r=>r.listed);
    try {
      await Promise.all([G.sales(C,pending),refreshFacts(pending)]);
    } catch {for(const r of pending) r.saleUnknown=true;}
    if(gen!==revision) return;
    if($("listed").checked && pending.some((r,i)=>before[i]!==r.listed)) return render();
    for(const r of pending) paint(r);
    viewer.sync();
  }
  async function refreshFacts(list) {
    const data=await C.mapCalls(list.flatMap(r=>[{to:r.fractal,data:C.SEL.iterations},{to:r.fractal,data:"0x221a8729"}]));
    list.forEach((r,i)=>{
      const [n,gas]=data.slice(2*i,2*i+2);
      if(!n || !gas) return;
      r.liveIters=Number(n);
      if(r.liveIters>0) {
        r.gasPerIter=Math.round(Number(gas)/r.liveIters);
        r.estimated=false;
        if(r.imageStatus==="Unrefined") {r.imageStatus="";if(cards.has(r)) observer.observe(cards.get(r));}
      }
    });
  }
  async function load(account) {
    const gen=++revision;
    owner=account||"";
    viewer.close();
    if($("batch").open) $("batch").close();
    observer.disconnect();
    queue.clear();
    for(const r of items) if(r.chainSrc?.startsWith("blob:")) URL.revokeObjectURL(r.chainSrc);
    items=[];matches=[];visible=[];cards.clear();selected.clear();picking=false;saleScan=false;scanFailed=false;
    selection();
    $("summary").textContent="";
    $("grid").replaceChildren();
    for(const id of ["controls","retry","share","more","empty","select","gate"]) $(id).hidden=true;
    note("");
    $("info").textContent="";
    if(ownerMode && !account) { $("gate").hidden=false;return; }
    note("Reading Burnt Pix…");
    const live=combined?G.combined(C):account?C.tokenIdsOf(account):C.callAt(B.BURNT_PIX,"0x18160ddd").then(Number);
    const [data,manifest,result,gas]=await Promise.all([snapshot,previews,live.catch(()=>null),estimates]);
    if(gen!==revision) return;
    config=manifest;
    const all=(data?.rows||[]).map(G.row);
    const index=new Map(all.map(r=>[r.tokenId,r]));
    const fallback=result==null;
    if(fallback && (!all.length || (account && account.toLowerCase()!==G.HOME.toLowerCase()) || ownerMode)) throw Error("Wallet unavailable.");
    if(combined) {
      items=fallback ? all.filter(r=>r.home) : Array.from(result.entries,([t,source])=>{
        const item=index.get(t)||G.row([t.slice(-40)]);
        item.source=source;
        return item;
      });
    } else if(account) {
      items=fallback?all.filter(r=>r.home):result.map(t=>index.get(t)||G.row([t.slice(-40)]));
    } else {
      items=all;
      if(!fallback && result>all.length) {
        const ids=await C.mapCalls(Array.from({length:result-all.length},(_,i)=>({to:B.BURNT_PIX,data:"0x92a91a3a"+B.word(all.length+i)})));
        if(gen!==revision) return;
        const extra=ids.filter(t=>C.fractalAddress(t)&&!index.has(t));
        items=all.concat(extra.map(t=>G.row([t.slice(-40)])));
        if(extra.length!==ids.length) throw Error("Collection incomplete.");
      }
    }
    const missing=items.filter(r=>!r.seed);
    if(missing.length) await G.populate(C,missing);
    if(gen!==revision) return;
    for(const r of items) {
      r.steps=G.stepsFor(r.seed,config);
      const estimate=config?.items?.[r.seed]?.gasPerIter ?? gas[r.seed];
      if(r.liveIters===0 && Number.isSafeInteger(estimate)&&estimate>0) {
        r.gasPerIter=estimate;
        r.estimated=true;
      }
    }
    $("step-picker").hidden=!items.some(r=>Object.keys(r.steps).length);
    $("share").hidden=!account&&!combined;
    $("select").hidden=!ownerMode||!items.length;
    $("controls").hidden=false;
    const partial=combined && result?.missing;
    $("retry").hidden=!fallback&&!partial;
    note(partial ? "Part of the gallery is unavailable. Try again." :
      fallback ? (combined?"Showing a partial saved snapshot.":"Showing a saved snapshot. Current ownership could not be verified."):"");
    $("info").textContent=data?"Index · block "+en.format(Number(data.block))+" · ≈ Estimated gas / iter at 1M":"LUKSO";
    if($("listed").checked) listed();
    else refilter();
  }
  function start(account) {
    load(account).catch(()=>{
      if((account||"")!==owner) return;
      note("Could not read the full collection. Try again.");
      $("retry").hidden=false;
    });
  }
  async function listed() {
    scanFailed=false;
    selected.clear();
    if(!$("listed").checked) {
      saleScan=false;
      note("");
      return refilter();
    }
    const scan=Symbol();
    saleScan=scan;
    const current=()=>saleScan===scan;
    refilter();
    const rows=items.map(r=>({tokenId:r.tokenId}));
    const onProgress=(done,total)=>{
      if(current()) note("Checking HUP listings… "+en.format(done)+" / "+en.format(total));
    };
    onProgress(0,rows.length);
    try {
      await G.sales(C,rows,{onProgress});
      if(!current()) return;
      rows.forEach((r,i)=>Object.assign(items[i],r));
      scanFailed=rows.some(r=>r.saleUnknown);
    } catch {
      if(!current()) return;
      scanFailed=true;
    }
    saleScan=false;
    note(scanFailed?"Some listings could not be checked. Turn Listed off and on to retry.":"");
    render();
  }

  function galleryAccount() {
    return combined?G.HOME:shared;
  }
  function updateSources(s) {
    const previous=combined;
    showSources=!!M.savedRecipient(s.account);
    combined=!showSources || !shared;
    $("sources").hidden=!showSources;
    $("title").hidden=showSources;
    if(previous!==combined) start(galleryAccount());
    else for(const r of cards.keys()) paint(r);
  }
  $(mode).setAttribute("aria-current","page");
  $("title").textContent=ownerMode?"My Pix":mode==="collection"?"All Burnt Pix":featured?"Wallet minimalnl":C.short(shared);
  $("title").hidden=false;
  if(featured) {
    $(sourceId).setAttribute("aria-current","page");
    C.onChange(updateSources);
  }
  $("share").onclick=()=>flash($("share"),new URL(featured || M.savedRecipient(owner)?"./":"?wallet="+owner,location.href).href);
  $("retry").onclick=()=>start(owner);
  $("more").onclick=()=>{limit+=filter==="untouched"?200:120;render();};
  $("select").onclick=()=>{picking=!picking;selected.clear();render();};
  $("select-all").onclick=()=>{
    if(!picking || $("select-all").disabled) return;
    selected.clear();
    for(const r of matches) selected.add(r);
    selection();
  };
  $("clear").onclick=()=>{selected.clear();selection();};
  $("search").oninput=refilter;
  $("listed").onchange=listed;
  $("step").onchange=refilter;
  $("filters").onclick=e=>{
    const f=e.target.dataset.filter;
    if(!f) return;
    filter=f;
    for(const b of $("filters").children) b.classList.toggle("on",b.dataset.filter===f);
    const opt=$("pix-sort").querySelector('[value="refined"]');
    opt.disabled=filter==="untouched";
    $("pix-sort").value=B.walletSortForView(filter,sort);
    refilter();
  };
  let sort="refined";
  try{
    const saved=localStorage.getItem("refinedpix.pix.sort");
    if(["num-asc","num-desc","gas","refined"].includes(saved)) sort=saved;
  }catch{}
  $("pix-sort").value=sort;
  $("pix-sort").onchange=()=>{
    sort=$("pix-sort").value;
    try{localStorage.setItem("refinedpix.pix.sort",sort);}catch{}
    refilter();
  };
  if(ownerMode) {
    C.onChange(s=>{
      if((s.account||"").toLowerCase()!==owner.toLowerCase()) start(s.account);
      else if(!s.chainOk && $("batch").open && !sending) $("batch").close();
    });
    start(C.getSnapshot().account);
  } else start(mode==="collection"?null:galleryAccount());
  let review=null, draft=null, sending=false, requestId=0;
  const dialog=$("batch");
  function setRecipient(direct) {
    const saved=draft.action==="transfer" && M.savedRecipient(draft.account);
    const returning=draft.action==="transfer" && M.isDirectAccount(draft.account);
    draft.direct=!!(saved && direct && !returning);
    $("destinations").hidden=!saved || returning;
    $("fixed-title").textContent=returning?"Return to 7070":"Direct transfer to";
    $("fixed-help").textContent=returning?"The sending address pays network gas in LYX. Check the recipient before signing.":"This address has no receiving contract. Check it on your device. Try one Pix first.";
    $("fixed-address").textContent=saved||"";
    $("fixed-recipient").hidden=!draft.direct && !returning;
    $("recipient").hidden=draft.action!=="transfer" || draft.direct || returning;
    $("to").disabled=$("recipient").hidden;
    $("to").value="";
    for(const id of ["profile-option","direct-option"]) {
      const active=(id==="direct-option")===draft.direct;
      $(id).classList.toggle("on",active);
      $(id).setAttribute("aria-pressed",String(active));
    }
    $("review").textContent="";
    $("direct-verified").checked=false;
    $("direct-check").hidden=true;
    $("confirm").disabled=draft.direct;
  }
  $("profile-option").onclick=()=>setRecipient(false);
  $("direct-option").onclick=()=>setRecipient(true);
  $("direct-verified").onchange=()=>{ $("confirm").disabled=!$("direct-verified").checked; };
  function lockDraft(busy) {
    for(const id of ["profile-option","direct-option","check-batch"]) $(id).disabled=busy;
    for(const id of ["price","ref","to"]) $(id).readOnly=busy;
  }
  function openBatch(action) {
    if(!ownerMode||!owner||sending||!selected.size||selected.size>M.actionLimit(action,owner)) return;
    review=null;
    requestId++;
    draft={account:owner,action,tokens:[...selected].map(r=>r.tokenId)};
    $("batch-title").textContent=({list:"List on HUP",delist:"Delist from HUP",revoke:"Revoke HUP permission",transfer:"Transfer"})[action]+" · "+selected.size+" Pix";
    $("from").textContent="From "+owner+" · LUKSO";
    $("numbers").textContent=[...selected].map(r=>B.pixCaption(r).text).join(", ");
    $("draft").hidden=false;
    $("draft").reset();
    lockDraft(false);
    $("terms").hidden=action!=="list";
    setRecipient(false);
    $("review").textContent="";
    $("confirm").hidden=true;
    $("receipt").hidden=true;
    dialog.showModal();
  }
  for(const btn of document.querySelectorAll("[data-action]")) btn.onclick=()=>openBatch(btn.dataset.action);
  $("cancel").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(sending) e.preventDefault();};
  dialog.onclose=()=>{requestId++;review=null;};
  $("draft").onsubmit=e=>{
    e.preventDefault();
    const d={...draft,price:$("price").value.trim(),ref:$("ref").value.trim()||"0",to:(draft.direct||M.isDirectAccount(draft.account))?M.savedRecipient(draft.account):$("to").value.trim()};
    checkBatch(d);
  };
  async function checkBatch(d, expectedStep=null) {
    const id=++requestId;
    review=null;
    $("confirm").hidden=true;
    lockDraft(true);
    $("review").textContent="Checking ownership and simulating…";
    try {
      if(!C.getSnapshot().chainOk) throw Error("Switch your wallet to LUKSO.");
      M.validate(d);
      const plan=await M.prepare(C,d);
      if(id!==requestId||!dialog.open) return;
      if(expectedStep && plan.step!==expectedStep) throw Error("State changed. Close and check again.");
      $("numbers").textContent=plan.rows.map(r=>r.seed+(r.listing?" ("+M.label(r.listing)+")":"")).join(", ");
      let lines=[];
      if(d.action==="list") {
        const price=M.parse(d.price,18), ref=M.parse(d.ref,2);
        const net=price-(price*ref/10000n)-(price*plan.fee/10000n);
        lines=[M.format(price)+" LYX each · "+M.format(price*BigInt(d.tokens.length))+" LYX total",
          "Referral "+M.format(ref,2)+"% · HUP fee "+M.format(plan.fee,2)+"%",
          "After both deductions · "+M.format(net)+" LYX each",
          "HUP gets transfer permission for these Pix only."];
        if(plan.step==="approve") {
          lines.unshift("Step 1 · Grant HUP permission for this Pix. Listing requires a separate signature.");
          lines.push("If you stop after approval, use Revoke HUP to remove permission.");
        } else if(plan.step==="list") lines.unshift("List this Pix on HUP with the existing permission.");
      } else if(d.action==="revoke") {
        lines=["Remove HUP transfer permission for this Pix."];
      } else if(d.action==="delist") {
        lines=[plan.step ? "Cancel the listing."+(plan.next?" Revoke permission in a separate transaction.":"") :
          "Cancel these listings and remove HUP transfer permission for these Pix."];
      } else lines=["To "+d.to,"This transfer is irreversible. Check the full address."];
      if(d.direct) {
        lines.push("Direct transfer · LSP8 force enabled. To return Pix, connect the receiving account with a compatible wallet and keep LYX for gas.");
        $("direct-check").hidden=false;
      }
      if(d.action!=="transfer") lines.push("HUP · "+B.HUP_TRADE);
      lines.push("Check network gas in your wallet.");
      if(expectedStep) lines.unshift("Previous transaction confirmed. Review the next step.");
      $("confirm").textContent=({approve:"Approve in wallet",list:"List in wallet",delist:"Delist in wallet",revoke:"Revoke in wallet"})[plan.step]||"Confirm in wallet";
      $("review").textContent=lines.join("\n");
      $("draft").hidden=true;
      $("confirm").hidden=false;
      draft=d;
      review=plan;
    } catch(err) {
      if(id===requestId) $("review").textContent=(expectedStep?"Previous transaction confirmed. Check the remaining HUP permission. ":"")+(err.message||"Check failed.");
    } finally {if(id===requestId) lockDraft(false);}
  };
  $("confirm").onclick=async()=>{
    if(!dialog.open || !review || sending || (draft.direct && !$("direct-verified").checked)) return;
    $("direct-check").hidden=true;
    const id=requestId, account=owner, action=draft.action, next=review.next;
    sending=true;
    $("confirm").hidden=true;
    $("cancel").disabled=true;
    $("review").textContent+="\nChecking again before opening your wallet…";
    try {
      const hash=await C.sendBatch(draft,review,()=>id===requestId && dialog.open);
      if(!/^0x[0-9a-f]{64}$/i.test(hash)) throw Error("Check your wallet for the transaction status.");
      if(id!==requestId || owner!==account) return;
      $("receipt").href=C.LUKSO.explorer+"/tx/"+hash;
      $("receipt").hidden=false;
      $("review").textContent="Waiting for confirmation…";
      for(let i=0;i<40;i++) {
        await new Promise(resolve=>setTimeout(resolve,3000));
        const receipt=await C.rpc("eth_getTransactionReceipt",[hash]).catch(()=>null);
        if(!receipt) continue;
        if(receipt.status!=="0x1") throw Error("Transaction failed. Check the receipt.");
        if(owner===account && id===requestId) {
          $("review").textContent="Confirmed on LUKSO.";
          if(next) {
            const followUp={...draft,action:next};
            if(next==="revoke") $("batch-title").textContent="Revoke HUP permission";
            await checkBatch(followUp,next);
            return;
          }
          selected.clear();
          picking=false;
          if(action==="transfer") {
            const ids=new Set(draft.tokens);
            items=items.filter(r=>!ids.has(r.tokenId));
          } else {
            const changed=items.filter(r=>draft.tokens.includes(r.tokenId));
            await G.sales(C,changed);
          }
          render();
        }
        return;
      }
      $("review").textContent="Still pending. Check the transaction before trying again.";
    } catch(err) {
      $("review").textContent=err.code===4001?"Cancelled in wallet.":err.message||"Check the transaction in your wallet.";
    } finally {
      sending=false;
      $("cancel").disabled=false;
      if(id===requestId) review=null;
    }
  };
})();
