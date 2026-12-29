(() => {
  const B = window.RefinedPixBulk, C = window.RefinedPixChain, M = window.RefinedPixMarket;
  const G = window.RefinedPixGallery, V = window.RefinedPixViewer, Blocks = window.RefinedPixBlocks;
  const P=window.RefinedPixPending, pending=new Map(), unsaved=new Map();
  let loading;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const catalogRequested = params.get("view")==="blocks" || String(location.hash||"").replace(/^#/,"").toLowerCase()==="blocks";
  const mode = catalogRequested ? "blocks" : ["collection","mine"].includes(params.get("view")) ? params.get("view") : "home";
  const shared = C.isAddr(params.get("wallet")) ? params.get("wallet") : null;
  const sourceId=!shared?"both":shared.toLowerCase()===G.HOME.toLowerCase()?"gallery-7070":
    shared.toLowerCase()===G.SECOND.toLowerCase()?"gallery-1f63":null;
  const featured=mode==="home" && !!sourceId;
  const galleryOnly=mode==="home";
  const media=B.mediaBase(location.search);
  let showSources=false, combined=featured;
  const ownerMode = mode === "mine";
  let openNumberList=ownerMode && params.get("transfer")==="numbers";
  const en = new Intl.NumberFormat("en-US");
  const levels = new Set(B.REFINED_LEVELS), selected = new Set();
  const cards = new Map(), numberArts=new Map(), queue = new Set();
  let items = [], matches = [], visible = [], filter = galleryOnly?"refined":"all", limit = 120, revision = 0, owner = "";
  let galleryWallet = "all";
  let picking = false, running = false, config = {}, saleScan = false, scanFailed = false, fromGalleryIndex = false;
  let fromCollectionIndex = false, collectionCatchup = null, catalogCount = 0;
  const snapshot = fetch("catalog.json").then(r=>r.json()).catch(()=>null);
  const estimates = fetch("estimates.json").then(r=>r.json()).catch(()=>({}));
  const previews = fetch("previews.json").then(r=>r.json()).catch(()=>({}));
  const collectionIndex = mode==="collection"
    ? fetch(B.collectionIndexUrl(media)).then(r=>r.ok?r.json():null).catch(()=>null)
    : Promise.resolve(null);
  const previewBySeed = new Map();
  let previewIndexWait = null;
  const previewBlockWait = new Map();
  function galleryPreviewSteps(row) {
    const hit = row && row.blockPreview;
    if (!galleryOnly || !hit || !Blocks) return [];
    return (hit.depths || Blocks.DEPTHS).map((depth) => ({ key: depth, label: depth }));
  }
  function galleryImage(r, stage) {
    if (!stage) return r.chainSrc;
    if (galleryOnly) {
      const hit = r && r.blockPreview;
      if (!hit || !Blocks) return "";
      return Blocks.previewUrl(media, hit.blockId, r.seed, stage);
    }
    return r.steps[stage];
  }
  async function previewIndex() {
    if (!Blocks) return null;
    if (!previewIndexWait) {
      previewIndexWait = fetch(Blocks.indexUrl(media)).then((response) => {
        if (!response.ok) throw new Error("Index unavailable");
        return response.json();
      }).then((data) => Blocks.normalizeIndex(data)).catch(() => {
        previewIndexWait = null;
        return null;
      });
    }
    return previewIndexWait;
  }
  async function previewBlock(block) {
    if (!block || !Blocks) return null;
    if (!previewBlockWait.has(block.id)) {
      previewBlockWait.set(block.id, fetch(Blocks.blockFileUrl(media, block.file)).then((response) => {
        if (!response.ok) throw new Error("Block unavailable");
        return response.json();
      }).then((data) => Blocks.normalizeBlockData(data, block)).catch(() => {
        previewBlockWait.delete(block.id);
        return null;
      }));
    }
    return previewBlockWait.get(block.id);
  }
  async function loadGalleryPreview(row) {
    if (!galleryOnly || !row || !Blocks) return;
    const seed = String(row.seed || "").trim();
    if (!/^\d+$/.test(seed)) {
      row.blockPreview = null;
      return;
    }
    if (previewBySeed.has(seed)) {
      row.blockPreview = previewBySeed.get(seed);
      return;
    }
    if (row.blockPreviewWait) {
      row.blockPreview = await row.blockPreviewWait;
      return;
    }
    row.blockPreviewWait = (async () => {
      try {
        const index = await previewIndex();
        const block = index ? Blocks.blockForSeed(index.blocks, seed) : null;
        const data = block ? await previewBlock(block) : null;
        const hit = data && Blocks.seedListed(data, seed)
          ? Blocks.galleryPreviewHit(block, seed, data.depths || index.depths)
          : null;
        previewBySeed.set(seed, hit);
        return hit;
      } catch {
        return null;
      }
    })();
    row.blockPreview = await row.blockPreviewWait;
    delete row.blockPreviewWait;
  }
  const viewer = V.mount({
    list:()=>visible, key:r=>r.tokenId, follow:"key", copy,
    image: galleryImage,
    preferred:()=>galleryOnly ? "" : $("step").value,
    chainLabel: galleryOnly ? "Current" : "On-chain",
    keepCurrent: galleryOnly,
    steps: galleryOnly ? galleryPreviewSteps : undefined,
    previewNote: galleryOnly ? (_row, hero) => hero?.key ? "Preview" : "" : undefined,
    renderMeta: galleryOnly ? (box, row, copy) => {
      const detail = window.RefinedPixDetail;
      if (!detail) return;
      const idRow = detail.renderIdentity(row, copy);
      const vault = B.vaultMark(row);
      if (vault) idRow.append(vault);
      const facts = detail.renderFacts(row);
      const name = G.galleryWalletLabel(row.wallet || row.source);
      if (name) {
        const walletLi = node("li", "fact-wallet", name);
        facts.append(walletLi);
      }
      box.replaceChildren(idRow, facts);
      const links = V.viewerLinks(row);
      if (!links.length && !row.listing && !row.saleUnknown) return;
      const linkBox = node("div", "links");
      if (links.includes("ue")) link(linkBox, V.tokenHref(row.tokenId), "Universal Everything");
      addHup(linkBox, row);
      if (linkBox.childNodes.length) box.append(linkBox);
    } : undefined,
    ensure:r=>{
      if (!r.imageStatus && !r.chainSrc) enqueue(r,true);
      if (galleryOnly) {
        const before=r.blockPreview;
        loadGalleryPreview(r).then(()=>{
          if (viewer.item()===r && r.blockPreview!==before) viewer.sync();
        });
      }
    },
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
  function r2Url(r) {
    if(!r || r.r2Failed || !(r.liveIters>0)) return "";
    if(galleryOnly) return B.galleryPreviewUrl(media, r.tokenId);
    if(mode==="collection" && r.r2) return B.collectionPreviewUrl(media, r.tokenId);
    return "";
  }
  function failImage(r,src) {
    if(!r) return;
    if(r.chainSrc===src) {
      if((galleryOnly || r.r2) && r.r2Src===src && !r.r2Failed) {
        r.r2Failed=true;
        r.chainSrc="";
        r.imageStatus="";
        if(cards.has(r) || numberArts.has(r)) {
          paint(r);
          enqueue(r,true);
        } else enqueue(r,true);
        viewer.sync();
        return;
      }
      r.chainSrc="";
      r.imageStatus="Image unavailable";
    }
    if(galleryOnly && r.blockPreview && Blocks) {
      const hit=r.blockPreview;
      const failed=(hit.depths||[]).find(depth=>Blocks.previewUrl(media, hit.blockId, r.seed, depth)===src);
      if(failed) {
        hit.depths=hit.depths.filter(depth=>depth!==failed);
        if(!hit.depths.length) {
          r.blockPreview=null;
          previewBySeed.set(String(r.seed), null);
        }
        viewer.sync();
        return;
      }
    }
    for (const [k,v] of Object.entries(r.steps)) if(v===src) delete r.steps[k];
    if(cards.has(r) || numberArts.has(r)) {
      paint(r);
      if(!stage(r)) enqueue(r);
    }
    viewer.sync();
  }
  function paintArt(r,art) {
    const step=stage(r);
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
  }
  function paint(r) {
    if(numberArts.has(r)) paintArt(r,numberArts.get(r));
    const card=cards.get(r);
    if(!card) return;
    paintArt(r,card.querySelector(".pix-art"));
    const cap=card.querySelector(".cap");
    const line=node("div","number-line");
    const marks=node("div","number-marks");
    const id=node("button","pix-id",B.pixCaption(r).text);
    id.setAttribute("aria-label","Copy "+id.textContent);
    id.onclick=()=>flash(id,B.pixCaption(r).copy);
    marks.append(id);
    if(galleryOnly) {
      const vault=B.vaultMark(r);
      if(vault) marks.append(vault);
    }
    line.append(marks);
    const badge=B.refinedBadge(r.liveIters);
    if(badge) line.append(badge);
    const stats=node("div","pix-stats",r.gasPerIter ?
      (r.estimated?"≈ ":"")+en.format(r.gasPerIter)+" gas / iter" : r.liveIters===0?"0 iterations":"Gas unavailable");
    if(showSources) {
      const name=G.galleryWalletLabel(r.wallet || r.source);
      if(name) stats.append(node("span","origin",name));
    }
    const links=node("div","links");
    link(links,V.tokenHref(r.tokenId),"Universal Everything");
    addHup(links,r);
    cap.replaceChildren(line,stats,links);
  }
  function enqueue(r,priority=false) {
    if(r.imageStatus || r.chainSrc) return;
    if(r.liveIters===0 && !numberArts.has(r)) {
      r.imageStatus="Unrefined";
      return;
    }
    const cached=r2Url(r);
    if(cached) {
      r.r2Src=cached;
      r.chainSrc=cached;
      r.imageStatus="";
      paint(r);
      if(viewer.item()===r) viewer.sync();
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
  const customTerms=new Map();
  function editTerms(card,r,show) {
    const current=card.querySelector(".pix-terms");
    if(!show) {current?.remove();return;}
    if(current) return;
    const editor=node("div","pix-terms");
    const values=customTerms.get(r.tokenId)||{price:"",ref:""};
    customTerms.set(r.tokenId,values);
    for(const [key,title] of [["price","LYX"],["ref","Referral %"]]) {
      const label=node("label","",title);
      const input=node("input");
      input.inputMode="decimal";
      input.autocomplete="off";
      input.placeholder="Default";
      input.value=values[key];
      input.dataset.field=key;
      input.setAttribute("aria-label",title+" for Pix "+r.seed);
      input.oninput=()=>{values[key]=input.value.trim();};
      label.append(input);
      editor.append(label);
    }
    card.append(editor);
  }
  function listingSummary(d,plan) {
    const entries=plan.rows.map((r,i)=>({seed:r.seed,...M.terms(d,d.tokens[i])}));
    const first=entries[0];
    const uniform=entries.every(e=>e.price===first.price && e.referralBps===first.referralBps);
    const total=entries.reduce((sum,e)=>sum+e.price,0n);
    const net=entries.reduce((sum,e)=>sum+e.price-e.price*e.referralBps/10000n-e.price*plan.fee/10000n,0n);
    if(d.overrides) {
      const table=node("table");
      const header=table.createTHead().insertRow();
      for(const label of ["Pix","LYX","Referral"]) header.append(node("th","",label));
      const body=table.createTBody();
      for(const e of entries) {
        const tr=body.insertRow();
        for(const value of [e.seed,M.format(e.price),M.format(e.referralBps,2)+"%"]) tr.insertCell().textContent=value;
      }
      $("listing-details").replaceChildren(table);
      $("listing-details").hidden=false;
      $("numbers").hidden=true;
    }
    return [(uniform?M.format(first.price)+" LYX each · ":"")+M.format(total)+" LYX total",
      (uniform?"Referral "+M.format(first.referralBps,2)+"% · ":"")+"HUP fee "+M.format(plan.fee,2)+"%",
      "Net if all sell with referral · "+M.format(net)+" LYX",
      "HUP gets transfer permission for these Pix only."];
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
    all.setAttribute("aria-label",tooMany?"Select all is available for up to "+M.TRANSFER_LIMIT+" Pix":all.textContent);
    all.disabled=!!checking || !matches.length || tooMany || selected.size===matches.length;
    $("clear").disabled=!selected.size;
    $("select").textContent=picking?"Done":"Select";
    const returning=M.isDirectAccount(owner);
    const listedOnly=$("listed").checked;
    $("per-pix-option").hidden=listedOnly;
    if(!picking || listedOnly) $("per-pix").checked=false;
    $("per-pix-help").hidden=!$("per-pix").checked || !!selected.size;
    const chosen=new Set([...selected].map(r=>r.tokenId));
    for(const id of customTerms.keys()) if(!chosen.has(id)) customTerms.delete(id);
    const blocked=pending.size && P.overlaps([...pending.values()],[...selected].map(r=>r.tokenId));
    const hint=blocked?"Selection includes pending Pix":(returning || !listedOnly) && selected.size>M.actionLimit("list",owner)
      ? (returning?"HUP actions · one Pix at a time":"List up to "+M.HUP_LIMIT+" at a time")
      : "";
    $("hup-limit").hidden=!hint;
    $("hup-limit").textContent=hint;
    for(const button of document.querySelectorAll("[data-action]")) {
      const transfer=button.dataset.action==="transfer";
      button.hidden=button.dataset.action==="revoke"&&!returning;
      if(transfer) button.textContent=returning?"Transfer to 7070":"Transfer";
      button.disabled=!!blocked || !!checking || !selected.size || (listedOnly && button.dataset.action!=="delist") ||
        selected.size>M.actionLimit(button.dataset.action,owner);
    }
    for(const [r,card] of cards) {
      const box=card.querySelector(".pick");
      if(!box) continue;
      box.checked=selected.has(r);
      box.disabled=!!checking || !box.checked && selected.size>=M.TRANSFER_LIMIT;
      card.classList.toggle("chosen",box.checked);
      editTerms(card,r,box.checked && $("per-pix").checked);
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
  function galleryWalletPool() {
    return items.filter((r)=>B.isRefinedPix(r) && G.passesGalleryWallet(r, galleryWallet));
  }
  function walletChips() {
    const box=$("pix-wallets");
    if(!box) return;
    const show=galleryOnly && combined && items.some((r)=>G.galleryWalletKey(r));
    box.hidden=!show;
    if(!show) {
      box.replaceChildren();
      return;
    }
    const counts=G.galleryWalletCounts(items);
    const choices=[["all","All",counts.all],["vault","Vault",counts.vault],["studio","Studio",counts.studio]]
      .filter(([key,,count])=>key==="all" || count>0);
    box.replaceChildren(...choices.map(([key,label,count])=>{
      const text=key==="all"?label:label+" · "+en.format(count);
      const b=node("button","pix-wallet"+(galleryWallet===key?" on":""),text);
      b.type="button";
      b.dataset.wallet=key;
      b.setAttribute("aria-pressed", String(galleryWallet===key));
      b.onclick=()=>{galleryWallet=key;refilter();};
      return b;
    }));
  }
  function chips() {
    walletChips();
    $("pix-levels").hidden=filter!=="refined";
    if(filter!=="refined") return;
    const counts={};
    const pool=galleryOnly && combined ? galleryWalletPool() : items;
    for(const r of pool) {
      if(!B.isRefinedPix(r)) continue;
      const key=B.refinedLevel(r.liveIters);
      if(!key) continue;
      counts[key]=(counts[key]||0)+1;
    }
    const allOn=B.refinedLevelsAllOn(levels);
    const allBtn=node("button","pix-level pix-level-all"+(allOn?" on":""), allOn ? "Hide all" : "Show all");
    allBtn.type="button";
    allBtn.setAttribute("aria-pressed", String(allOn));
    allBtn.setAttribute("aria-label", allOn ? "Turn all iteration filters off" : "Turn all iteration filters on");
    allBtn.onclick=()=>{
      const next=B.nextAllRefinedLevels(levels);
      levels.clear();
      for(const k of next) levels.add(k);
      refilter();
    };
    $("pix-levels").replaceChildren(allBtn, ...B.REFINED_LEVELS.filter(k=>k!=="Other"||counts[k]).map(k=>{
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
      .filter(r=>(!$("listed").checked||r.listed) && (filter!=="refined"||B.passesRefinedLevel(r,levels))
        && (!(galleryOnly && combined) || G.passesGalleryWallet(r, galleryWallet)));
    for(const r of selected) if(!matches.includes(r)) selected.delete(r);
    const sorted=B.sortWalletPix(matches,B.walletSortForView(filter,$("pix-sort").value));
    visible=sorted.slice(0,limit);
    if(galleryOnly) {
      const refined=B.filterWalletPix(items,"refined").filter((r)=>!combined || G.passesGalleryWallet(r, galleryWallet));
      const count=en.format(refined.length);
      $("summary").textContent=(matches.length===refined.length?count:en.format(matches.length)+" of "+count)+" refined Burnt Pix";
      $("empty").textContent=refined.length?"No matching Pix.":"No refined Burnt Pix in this gallery.";
    } else {
      const count=en.format(items.length);
      $("summary").textContent=(matches.length===items.length?count:en.format(matches.length)+" of "+count)+" Burnt Pix · "+
        en.format(items.filter(r=>r.liveIters>0).length)+" refined · "+en.format(items.filter(r=>r.liveIters===0).length)+" unrefined";
      $("empty").textContent=items.length?"No matching Pix.":"No Burnt Pix in this wallet.";
    }
    $("more").hidden=limit>=matches.length;
    $("empty").hidden=!!matches.length;
    observer.disconnect();
    queue.clear();
    for(const r of numberArts.keys()) if(!stage(r)) enqueue(r,true);
    cards.clear();
    $("grid").replaceChildren(...visible.map(createCard));
    selection();
    if(!fromGalleryIndex) verifyVisible();
    viewer.sync();
  }
  function refilter() {limit=filter==="untouched"?200:120;render();}
  function skipLiveRefresh(r) {
    return fromGalleryIndex || (fromCollectionIndex && r && r.r2);
  }
  async function verifyVisible() {
    const pending=visible.filter(r=>!r.checked && !skipLiveRefresh(r));
    if(!pending.length) return;
    for(const r of pending) r.checked=true;
    const gen=revision;
    const before=pending.map(r=>r.listed);
    const refinedBefore=pending.map(r=>r.liveIters>0);
    try {
      await Promise.all([G.sales(C,pending),refreshFacts(pending)]);
    } catch {for(const r of pending) r.saleUnknown=true;}
    if(gen!==revision) return;
    if($("listed").checked && pending.some((r,i)=>before[i]!==r.listed)) return render();
    if(galleryOnly && pending.some((r,i)=>refinedBefore[i]!==(r.liveIters>0))) return render();
    for(const r of pending) paint(r);
    viewer.sync();
  }
  function applyLocalFacts(list, manifest, gas) {
    for(const r of list) {
      r.steps=G.stepsFor(r.seed,manifest);
      const estimate=manifest?.items?.[r.seed]?.gasPerIter ?? gas[r.seed];
      if(r.liveIters===0 && Number.isSafeInteger(estimate)&&estimate>0) {
        r.gasPerIter=estimate;
        r.estimated=true;
      }
    }
  }
  function showCollection(data, indexed) {
    $("step-picker").hidden=!items.some(r=>Object.keys(r.steps).length);
    $("share").hidden=true;
    $("manage-pix").hidden=true;
    $("controls").hidden=false;
    $("retry").hidden=true;
    note("");
    if(indexed) {
      $("info").textContent=indexed.updatedAt ? "All Burnt Pix · "+indexed.updatedAt : "All Burnt Pix";
    } else {
      $("info").textContent=data?"Index · block "+en.format(Number(data.block))+" · ≈ Estimated gas / iter at 1M":"LUKSO";
    }
    if($("listed").checked) listed();
    else refilter();
  }
  async function expandCollection(gen, data, manifest, gas) {
    const knownCatalog = catalogCount;
    let result=null;
    try { result=Number(await C.callAt(B.BURNT_PIX,"0x18160ddd")); } catch { result=null; }
    if(gen!==revision) return;
    if(!Number.isSafeInteger(result) || result<1) return;
    if(result<=knownCatalog) return;
    const ids=await C.mapCalls(Array.from({length:result-knownCatalog},(_,i)=>({to:B.BURNT_PIX,data:"0x92a91a3a"+B.word(knownCatalog+i)})));
    if(gen!==revision) return;
    const extra=ids.filter(t=>C.fractalAddress(t));
    if(!extra.length) return;
    const before=items.length;
    items=G.appendCollectionTokens(items, extra);
    const missing=items.filter(r=>!r.seed);
    if(missing.length) await G.populate(C,missing);
    if(gen!==revision) return;
    applyLocalFacts(items, manifest, gas);
    if(items.length!==before) {
      if($("listed").checked) listed();
      else render();
    }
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
    const changed=owner!==(account||"");
    owner=account||"";
    viewer.close();
    if($("batch").open) $("batch").close();
    if($("number-transfer").open) $("number-transfer").close();
    $("number-input").value="";
    observer.disconnect();
    queue.clear();
    for(const r of items) if(r.chainSrc?.startsWith("blob:")) URL.revokeObjectURL(r.chainSrc);
    items=[];matches=[];visible=[];cards.clear();selected.clear();picking=false;saleScan=false;scanFailed=false;
    if(ownerMode && changed) restoreTracking();
    selection();
    $("summary").textContent="";
    $("grid").replaceChildren();
    for(const id of ["controls","retry","share","more","empty","manage-pix","gate"]) $(id).hidden=true;
    note("");
    $("info").textContent="";
    if(ownerMode && !account) { $("gate").hidden=false;return; }
    fromGalleryIndex=false;
    fromCollectionIndex=false;
    collectionCatchup=null;
    catalogCount=0;
    if(galleryOnly && G.usesGalleryIndex({mode, wallet:shared})) {
      note("Reading Gallery…");
      try {
        const response=await fetch(B.galleryIndexUrl(media));
        if(response.ok) {
          const indexed=G.normalizeGalleryIndex(await response.json());
          if(gen!==revision) return;
          if(indexed) {
            items=G.galleryIndexRows(indexed, combined ? null : shared);
            fromGalleryIndex=true;
            config={};
            $("step-picker").hidden=true;
            $("share").hidden=!account&&!combined;
            $("manage-pix").hidden=true;
            $("controls").hidden=false;
            $("retry").hidden=true;
            note("");
            $("info").textContent=indexed.updatedAt ? "Gallery · "+indexed.updatedAt : "Gallery";
            if($("listed").checked) listed();
            else refilter();
            return;
          }
        }
      } catch {}
      if(gen!==revision) return;
    }
    if(mode==="collection" && G.usesCollectionIndex({mode})) {
      note("Reading Burnt Pix…");
      let indexed=null;
      try { indexed=G.normalizeCollectionIndex(await collectionIndex); } catch { indexed=null; }
      if(gen!==revision) return;
      if(indexed) {
        const [data,manifest,gas]=await Promise.all([snapshot,previews,estimates]);
        if(gen!==revision) return;
        config=manifest;
        catalogCount=(data?.rows||[]).length;
        items=G.mergeCollectionCatalog(indexed, data);
        applyLocalFacts(items, config, gas);
        fromCollectionIndex=true;
        showCollection(data, indexed);
        collectionCatchup=new Promise(resolve=>setTimeout(resolve,0)).then(()=>expandCollection(gen, data, config, gas)).catch(()=>{});
        return;
      }
    }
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
        item.wallet=G.galleryWalletAddress(item);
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
    applyLocalFacts(items, config, gas);
    $("step-picker").hidden=!items.some(r=>Object.keys(r.steps).length);
    $("share").hidden=!account&&!combined;
    $("manage-pix").hidden=!ownerMode||!items.length;
    $("controls").hidden=false;
    const partial=combined && result?.missing;
    $("retry").hidden=!fallback&&!partial;
    note(partial ? "Part of the gallery is unavailable. Try again." :
      fallback ? (combined?"Showing a partial saved snapshot.":"Showing a saved snapshot. Current ownership could not be verified."):"");
    $("info").textContent=data?"Index · block "+en.format(Number(data.block))+" · ≈ Estimated gas / iter at 1M":"LUKSO";
    if($("listed").checked) listed();
    else refilter();
    // A deep link only opens the entry form. Numbers and recipient come from the user.
    if(openNumberList && items.length) {
      openNumberList=false;
      showNumberList();
    }
  }
  function start(account) {
    loading=load(account).catch(()=>{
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
  if(!catalogRequested) $(mode).setAttribute("aria-current","page");
  if(!catalogRequested && !galleryOnly) $("filters").hidden=false;
  $("title").textContent=catalogRequested?"Blocks":ownerMode?"My Pix":mode==="collection"?"All Burnt Pix":featured?"Gallery":C.short(shared);
  if(featured && !catalogRequested) $("title").append(node("span","gallery-name"," · minimalnl"));
  $("title").hidden=false;
  if(featured && !catalogRequested) {
    $(sourceId).setAttribute("aria-current","page");
    C.onChange(updateSources);
  }
  $("share").onclick=()=>flash($("share"),new URL(featured || M.savedRecipient(owner)?"./":"?wallet="+owner,location.href).href);
  $("retry").onclick=()=>start(owner);
  if(!catalogRequested) $("more").onclick=()=>{limit+=filter==="untouched"?200:120;render();};
  $("select").onclick=()=>{picking=!picking;selected.clear();render();};
  $("select-all").onclick=()=>{
    if(!picking || $("select-all").disabled) return;
    selected.clear();
    for(const r of matches) selected.add(r);
    selection();
  };
  $("per-pix").onchange=selection;
  $("clear").onclick=()=>{selected.clear();selection();};
  $("search").oninput=()=>{
    refilter();
    if(mode==="collection" && collectionCatchup && $("search").value.trim() && !matches.length) {
      const query=$("search").value;
      collectionCatchup.then(()=>{
        if($("search").value===query) refilter();
      });
    }
  };
  $("listed").onchange=listed;
  $("step").onchange=refilter;
  $("filters").onclick=e=>{
    if(galleryOnly) return;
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
  let review=null, draft=null, sending=false, requestId=0;
  const dialog=$("batch");
  // A stored record can only trigger public reads. A second wallet step always
  // requires the original open review and another manual confirmation.
  function restoreTracking() {
    for(const entry of pending.values()) clearTimeout(entry.timer);
    pending.clear();
    $("transactions").replaceChildren();
    $("transactions").hidden=true;
    if(!owner) return;
    for(const row of P.records(owner)) track(row);
    for(const entry of unsaved.values()) {
      if(entry.account===owner.toLowerCase()) track(entry.row,null,false);
    }
  }
  function track(row,session=null,saved=true) {
    if(pending.has(row.hash)) return;
    const account=owner;
    const panel=$("transactions");
    const box=node("div","tx-row"), text=node("span");
    text.setAttribute("role","status");
    const caption=node("strong","",P.labels[row.step]+" · "+row.tokens.length+" Pix");
    box.append(caption,text);
    // Show the exact number for a single Pix, including an interrupted two-step listing.
    if(row.tokens.length===1) Promise.resolve().then(async()=>{
      await loading;
      const pix=items.find(r=>r.tokenId===row.tokens[0]);
      if(owner===account && pix?.seed) caption.textContent=P.labels[row.step]+" · Pix "+pix.seed;
    });
    link(box,C.LUKSO.explorer+"/tx/"+row.hash,"View transaction");
    const close=node("button","quiet","Stop tracking");
    close.hidden=true;
    box.append(close);
    panel.append(box);
    panel.hidden=false;
    const entry={...row};
    pending.set(row.hash,entry);
    selection();
    const active=()=>pending.get(row.hash)===entry;
    const reviewing=()=>session && session.id===requestId && dialog.open;
    function display(msg) {
      text.textContent=msg;
      if(reviewing()) $("review").textContent=msg;
    }
    function finish() {
      clearTimeout(entry.timer);
      pending.delete(row.hash);
      P.remove(account,row.hash);
      unsaved.delete(row.hash);
      selection();
    }
    close.onclick=()=>{
      if(active()) {
        if(!window.confirm("Stop tracking and unlock these Pix? This does not cancel the transaction. Check your wallet for a replacement or cancellation first.")) return;
        finish();
        if(reviewing()) dialog.close();
      }
      box.remove();
      panel.hidden=!panel.childElementCount;
    };
    async function poll() {
      if(!active()) return;
      let state;
      try { state=await P.status(C.rpc,row.hash); }
      catch { state={message:"Network unavailable. Retrying automatically…"}; }
      if(!active()) return;
      if(!state.done) {
        display(state.message+(saved?"":" Tracking only in this tab. Keep it open."));
        const age=Date.now()-row.time;
        close.hidden=age<120000;
        entry.timer=setTimeout(poll,age<60000?5000:age<300000?15000:30000);
        return;
      }
      finish();
      box.classList.add("done");
      close.hidden=false;
      close.textContent="Dismiss";
      const guidance=state.success && row.next ? (row.next==="list"?
        " · Permission granted. Review the listing or revoke HUP permission.":
        " · Use Revoke HUP to remove the remaining permission."):"";
      display(state.message+guidance);
      if(!state.success) return;
      if(reviewing() && row.next) {
        if(row.next==="revoke") $("batch-title").textContent="Revoke HUP permission";
        checkBatch({...session.draft,action:row.next},row.next);
      }
      await loading;
      if(owner!==account || $("controls").hidden) return;
      const gen=revision;
      const affected=items.filter(r=>row.tokens.includes(r.tokenId));
      try {
        if(row.step==="transfer") {
          const owners=await C.mapCalls(affected.map(r=>({to:B.BURNT_PIX,data:B.encodeTokenOwnerOf(r.tokenId)})));
          if(gen!==revision) return;
          const gone=new Set(affected.filter((r,i)=>M.number(owners[i])!==BigInt(account)));
          items=items.filter(r=>!gone.has(r));
          $("manage-pix").hidden=!items.length;
          if(!items.length) picking=false;
        } else {
          await G.sales(C,affected);
          if(gen!==revision) return;
          if(affected.some(r=>r.saleUnknown)) throw Error("Incomplete HUP data");
        }
        if(saleScan) listed();
        else render();
      } catch {
        if(gen===revision) {
          note("Confirmed. Refresh to check the latest Pix.");
          $("retry").hidden=false;
        }
      }
    }
    display("Waiting for confirmation on LUKSO…"+(saved?"":" Tracking only in this tab. Keep it open."));
    poll();
  }
  if(ownerMode) {
    window.addEventListener("storage",e=>{
      if(!owner || !e.newValue || !e.key?.startsWith(P.key(owner))) return;
      const row=P.parse(e.newValue,e.key.slice(P.key(owner).length));
      if(row) track(row);
    });
  }
  if(catalogRequested) {
    $("gate").hidden=true;
  } else if(ownerMode) {
    C.onChange(s=>{
      if((s.account||"").toLowerCase()!==owner.toLowerCase()) start(s.account);
      else if(!s.chainOk && $("batch").open && !sending) $("batch").close();
    });
    start(C.getSnapshot().account);
  } else start(mode==="collection"?null:galleryAccount());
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
  const numberDialog=$("number-transfer"), numberInput=$("number-input");
  const numberResult=$("number-result"), numberNext=$("number-next");
  let numberCheck=0;
  function showNumberResult(message,invalid=false) {
    numberResult.textContent=message;
    numberResult.classList.toggle("invalid",invalid);
  }
  function readNumbers() {
    numberNext.disabled=true;
    try {
      const rows=G.transferRows(items,numberInput.value);
      if(!rows.length) {
        showNumberResult("Only the numbers in this list will be transferred.");
        return [];
      }
      if(P.overlaps([...pending.values(),...P.records(owner)],rows.map(r=>r.tokenId)))
        throw Error("Some Pix have a pending transaction. Check its status first.");
      showNumberResult(rows.length+" / "+M.TRANSFER_LIMIT+" Pix matched · Only this list will be used.");
      numberNext.disabled=false;
      return rows;
    } catch(err) {
      showNumberResult(err.message,true);
      return [];
    }
  }
  function resetNumberPreview() {
    numberArts.clear();
    $("number-grid").replaceChildren();
    $("number-grid").hidden=true;
    numberDialog.classList.remove("previewing");
    $("number-edit").hidden=true;
    $("number-continue").hidden=true;
    $("number-fields").hidden=false;
    numberNext.hidden=false;
    numberInput.readOnly=false;
  }
  function previewNumbers(rows) {
    numberDialog.classList.add("previewing");
    $("number-fields").hidden=true;
    numberNext.hidden=true;
    $("number-edit").hidden=false;
    $("number-continue").hidden=false;
    $("number-grid").hidden=false;
    $("number-grid").replaceChildren(...rows.map(r=>{
      const figure=node("figure");
      const art=node("div","number-art");
      const caption=node("figcaption","",r.seed);
      if(r.liveIters===0) caption.append(node("small","","Unrefined"));
      figure.append(art,caption);
      numberArts.set(r,art);
      if(!r.chainSrc && r.imageStatus!=="Loading…") r.imageStatus="";
      paintArt(r,art);
      return figure;
    }));
    $("number-grid").scrollTop=0;
    for(const r of rows.slice().reverse()) if(!stage(r)) enqueue(r,true);
    showNumberResult("Review all "+rows.length+" Pix before choosing the recipient.");
    $("number-grid").focus();
  }
  $("number-edit").onclick=()=>{
    resetNumberPreview();
    readNumbers();
    numberInput.focus();
  };
  $("number-continue").onclick=()=>{
    if(!numberDialog.open || !numberArts.size || sending) return;
    const rows=readNumbers();
    if(!rows.length) return;
    const preview=[...numberArts.keys()];
    if(rows.length!==preview.length || rows.some((r,i)=>r!==preview[i])) {
      showNumberResult("List changed. Edit and check again.",true);
      return;
    }
    numberDialog.close();
    openBatch("transfer",rows);
  };
  function showNumberList() {
    if(!ownerMode || !owner || sending || !items.length) return;
    $("number-wallet").textContent="From "+C.short(owner)+" · LUKSO";
    resetNumberPreview();
    readNumbers();
    numberDialog.showModal();
    numberInput.focus();
  }
  $("by-numbers").onclick=showNumberList;
  numberInput.oninput=readNumbers;
  $("number-cancel").onclick=()=>numberDialog.close();
  numberDialog.onclose=()=>{numberCheck++;resetNumberPreview();};
  numberNext.onclick=async()=>{
    if(!numberDialog.open || numberNext.disabled || sending) return;
    const rows=readNumbers();
    if(!rows.length) return;
    const check=++numberCheck,account=owner;
    const current=()=>check===numberCheck && account===owner && numberDialog.open;
    numberNext.disabled=true;
    numberInput.readOnly=true;
    showNumberResult("Checking ownership and HUP listings…");
    try {
      if(!C.getSnapshot().chainOk) throw Error("Switch your wallet to LUKSO.");
      await G.checkTransferRows(C,account,rows);
      if(!current()) return;
      if(!readNumbers().length) return;
      previewNumbers(rows);
    } catch(err) {
      if(current()) {
        showNumberResult(err.message || "Check failed. Please retry.",true);
        numberNext.disabled=false;
      }
    } finally { if(current()) numberInput.readOnly=false; }
  };
  function openBatch(action,numberRows=null) {
    const rows=numberRows||[...selected];
    if(!ownerMode||!owner||sending||!rows.length||rows.length>M.actionLimit(action,owner)) return;
    review=null;
    requestId++;
    draft={account:owner,action,tokens:rows.map(r=>r.tokenId)};
    if(numberRows) draft.expectedNumbers=rows.map(r=>r.seed);
    if(action==="list" && $("per-pix").checked) {
      draft.overrides=Object.fromEntries(draft.tokens.map(t=>[t,{...customTerms.get(t)}]));
      const custom=Object.values(draft.overrides).filter(v=>v.price || v.ref).length;
      $("terms-help").textContent=custom+" of "+draft.tokens.length+" Pix with custom values. Blank fields use the defaults below.";
    }
    $("terms-help").hidden=!draft.overrides;
    $("listing-details").hidden=true;
    $("listing-details").replaceChildren();
    $("numbers").hidden=false;
    $("batch-title").textContent=({list:"List on HUP",delist:"Delist from HUP",revoke:"Revoke HUP permission",transfer:"Transfer"})[action]+" · "+rows.length+" Pix";
    $("from").textContent="From "+owner+" · LUKSO";
    $("numbers").textContent=rows.map(r=>B.pixCaption(r).text).join(", ");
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
      if(d.action==="list") {
        for(const t of d.tokens) {
          try { M.terms(d,t); }
          catch(err) {
            const pix=items.find(r=>r.tokenId===t);
            throw Error("Pix "+(pix?.seed||C.short(t))+" · "+err.message);
          }
        }
      }
      M.validate(d);
      const plan=await M.prepare(C,d);
      if(id!==requestId||!dialog.open) return;
      if(d.expectedNumbers && (plan.rows.length!==d.expectedNumbers.length ||
        plan.rows.some((r,i)=>r.seed!==d.expectedNumbers[i] || r.token!==d.tokens[i])))
        throw Error("Pix numbers changed. Close and check again.");
      if(expectedStep && plan.step!==expectedStep) throw Error("State changed. Close and check again.");
      $("numbers").textContent=plan.rows.map(r=>r.seed+(r.listing?" ("+M.label(r.listing)+")":"")).join(", ");
      let lines=[];
      if(d.action==="list") {
        lines=listingSummary(d,plan);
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
    const id=requestId, account=owner, action=draft.action;
    sending=true;
    $("confirm").hidden=true;
    $("cancel").disabled=true;
    $("review").textContent+="\nChecking again before opening your wallet…";
    const d=draft, plan=review;
    async function submit() {
      const current=()=>id===requestId && dialog.open && owner===account;
      if(!current()) return;
      if(P.overlaps([...pending.values(),...P.records(account)],d.tokens))
        throw Error("These Pix already have a pending transaction. Check its status first.");
      const hash=await C.sendBatch(d,plan,current);
      if(!P.validHash(hash)) throw Error("Check your wallet for the transaction status.");
      const row={hash,tokens:d.tokens,step:plan.step||action,next:plan.next,time:Date.now()};
      const saved=P.save(account,row);
      if(!saved) unsaved.set(hash,{account:account.toLowerCase(),row});
      if(!current()) {
        if(owner.toLowerCase()===account.toLowerCase()) track(row,null,saved);
        return;
      }
      $("receipt").href=C.LUKSO.explorer+"/tx/"+hash;
      $("receipt").hidden=false;
      if(d.expectedNumbers) numberInput.value="";
      else {selected.clear();picking=false;}
      render();
      track(row,{id,draft:d},saved);
    }
    try {
      if(navigator.locks) {
        await navigator.locks.request(P.key(account),{ifAvailable:true},lock=>{
          if(!lock) throw Error("Another tab is sending a transaction. Check your wallet first.");
          return submit();
        });
      } else await submit();
    } catch(err) {
      if(id===requestId) $("review").textContent=err.code===4001?"Cancelled in wallet.":err.message||"Check the transaction in your wallet.";
    } finally {
      sending=false;
      $("cancel").disabled=false;
      if(id===requestId) review=null;
    }
  };
})();
