const groups={
  sales:['sales','retail','settlements','gifts','salesNotes'],
  shipping:['shipments','issues','vehicles','expenses','outside'],
  ar:['receivable','smallAR','oldAR','construction','cnSettled','cash','contracts','archive'],
  tianxi:['tianxiShip','tianxiMaterials','tianxiPay','tianxiPurchase']
};
const allScope=u=>u.builtIn||u.dataScope==='all';
const allowedOwner=(u,name)=>allScope(u)||(u.dataScope==='self'?[u.name]:u.allowedOwners).includes(String(name||'').trim());
const moduleFor=source=>source==='tianxi'?'sources':source;
const baseDataset=ds=>ds&&ds.endsWith('2027')?ds.slice(0,-4):ds;
const moduleForRow=ds=>{const base=baseDataset(ds);return base==='shipments'?'shipping':['sales','retail','settlements','gifts','salesNotes'].includes(base)?'sales':'ar'};
const optionalDocs={salesAccounts:[]};
const visibleSource=(actor,source)=>can(actor,moduleFor(source))&&(source!=='tianxi'||allScope(actor));
function keyFor(ds,r){
  if(r.local)return JSON.stringify([ds,'local',r.n]);
  if(ds==='tianxiMaterials'||ds==='tianxiPurchase')return JSON.stringify([ds,r.project,r.site]);
  if(ds==='cash')return JSON.stringify([ds,r.seq||r.n,r.project,r.customer,r.invoiceNumber]);
  return JSON.stringify([ds,r.seq||'',r.project||'',r.date||r.receiptDate||r.bookDate||r.invoiceDate||'',r.number||'',r.contractId||'',r.seq||r.number||r.contractId?'':r.n])
}
function shipmentKeys(rows){
  const counts=new Map();
  const entries=rows.map(row=>{
    const normalized=String(row.number??'').normalize('NFKC').trim().toLowerCase().replace(/[\s‐‑–—]/g,'-');
    const number=/^fh\d{2}-\d{1,6}$/.test(normalized)?normalized:row.number;
    const k=JSON.stringify([number,row.date,row.project,row.site,row.processing]);
    counts.set(k,(counts.get(k)||0)+1);return k
  });
  return new Set(entries.map((k,i)=>counts.get(k)>1?JSON.stringify([k,rows[i].qty,rows[i].seq||rows[i].n]):k))
}
function visibleFolderIds(folders,actor){
  const ids=new Set(folders.filter(f=>!f.parentId&&allowedOwner(actor,f.name)).map(f=>String(f.id)));
  for(let i=0;i<12;i++){
    const before=ids.size;
    for(const f of folders)if(f.parentId&&ids.has(String(f.parentId)))ids.add(String(f.id));
    if(ids.size===before)break
  }
  return ids
}
async function head(env){
  const state=await sql(env.DB,'SELECT revision,refs,updated FROM ys_state WHERE id=1').first();
  check(state,503,'初始化尚未完成。');
  return {...state,refs:JSON.parse(state.refs)}
}
async function loadDoc(env,state,key){
  const ref=state.refs[key];
  if(!ref&&Object.hasOwn(optionalDocs,key))return structuredClone(optionalDocs[key]);
  check(!!ref,503,'资料尚未就绪。');
  const object=await env.BUCKET.get(ref);
  check(object,503,'无法读取资料，请稍后再试。');
  return object.json()
}
async function revision(env,actor){
  const row=await sql(env.DB,'SELECT revision,updated FROM ys_state WHERE id=1').first();
  check(row,503,'初始化尚未完成。');return json({...row,actor:actor.id})
}
async function serveImage(env,actor,name){
  check(can(actor,'purchase'));
  const h=await head(env);
  const index=await loadDoc(env,h,'images');
  const location=index[name];check(Array.isArray(location),404,'图片不存在。');
  const [part,offset,length]=location;
  const object=await env.BUCKET.get(h.refs[part],{range:{offset,length}});
  check(object,404,'图片不存在。');
  return send(object.body,'image/jpeg',200,{'Content-Length':String(length)})
}
function takeMap(raw,allowed){
  return Object.fromEntries(Object.entries(raw||{}).filter(([k])=>allowed.has(k)))
}
function requiredDocs(user,key){
  const ledger=['sources','receivableEdits','deletedReceivables','newReceivables','salesAccounts'];
  const shipping=['shippingCategories','shipmentOwners','shipmentVehicles'];
  const summary=['projectSummaryFolders','projectSummaryAttachments','projectLinks'];
  const out=new Set();
  if(key){
    if(ledger.includes(key)||shipping.includes(key)||key==='notes')ledger.forEach(k=>out.add(k));
    if(summary.includes(key))out.add('projectSummaryFolders');
    out.add(key);
  }else{
    if(['ar','sales','shipping','sources','notes'].some(m=>can(user,m)))ledger.forEach(k=>out.add(k));
    if(can(user,'notes'))out.add('notes');
    if(can(user,'shipping'))shipping.forEach(k=>out.add(k));
    if(can(user,'projectSummary'))summary.forEach(k=>out.add(k));
    if(can(user,'purchase')){out.add('procurement');out.add('catalog')}
  }
  return Array.from(out)
}
// Apply the server-side permissions before serializing a snapshot, and use the same
// visible keys as the write boundary. Never send a whole ledger and hide its rows in CSS.
async function project(env,h,actor,key){
  const raw=Object.fromEntries(await Promise.all(requiredDocs(actor,key).map(async k=>[k,await loadDoc(env,h,k)])));
  const docs={sources:{},receivableEdits:{},newReceivables:[],deletedReceivables:{}};
  const records=new Map(),deletions=new Map(),notes=new Set(),blocked=new Set();
  const full=allScope(actor);
  for(const [source,item] of Object.entries(raw.sources||{})){
    if(!visibleSource(actor,source))continue;
    const data={};
    for(const [ds,rows] of Object.entries(item.data)){
      if(!groups[source]?.includes(ds))continue;
      data[ds]=rows.filter(row=>{
        const id=keyFor(ds,row),change=raw.receivableEdits[id];
        const owner=change&&Object.hasOwn(change,'owner')?change.owner:row.owner;
        if(!allowedOwner(actor,owner)){blocked.add(id);return false}
        const deletion=ds==='shipments'?JSON.stringify([id,row.n]):id;
        const entry={source,ds,row,id,deletion};
        records.set(id,entry);deletions.set(deletion,entry);notes.add(id);
        return true
      })
    }
    // Restrict raw source totals and workbook metadata for owner-scoped viewers.
    const {salesYear,shippingYear,asOf,arRevision}=item.extras||{};
    const meta=can(actor,'sources')&&full?item:{kind:source,file:'工作台数据',sheets:{},extras:{salesYear,shippingYear,asOf,arRevision}};
    docs.sources[source]={...meta,data};
  }
  for(const k of blocked)records.delete(k);
  docs.receivableEdits=takeMap(raw.receivableEdits,notes);
  docs.deletedReceivables=takeMap(raw.deletedReceivables,deletions);
  docs.newReceivables=[];
  for(const r of (raw.newReceivables||[])){
    const ds=r.dataset||'receivable';
    if(!can(actor,moduleForRow(ds))||!allowedOwner(actor,r.owner))continue;
    docs.newReceivables.push(r);
    notes.add(keyFor(ds,r));
    if(baseDataset(ds)!==ds)notes.add(keyFor(baseDataset(ds),r));
  }
  docs.salesAccounts=raw.salesAccounts||[];
  if(raw.notes&&can(actor,'notes'))docs.notes=takeMap(raw.notes,notes);
  const members=shipmentKeys(docs.sources.shipping?.data?.shipments||[]);
  if(can(actor,'shipping')){
    if(raw.shippingCategories)docs.shippingCategories=raw.shippingCategories.map(c=>({...c,members:full?c.members:c.members.filter(k=>members.has(k))}));
    if(raw.shipmentOwners)docs.shipmentOwners=raw.shipmentOwners.filter(v=>allowedOwner(actor,v));
    if(raw.shipmentVehicles)docs.shipmentVehicles=full?raw.shipmentVehicles:[];
  }
  const folders=can(actor,'projectSummary')?visibleFolderIds(raw.projectSummaryFolders||[],actor):new Set();
  if(can(actor,'projectSummary')&&raw.projectSummaryFolders){
    docs.projectSummaryFolders=raw.projectSummaryFolders.filter(f=>folders.has(String(f.id)));
    if(raw.projectSummaryAttachments){
      docs.projectSummaryAttachments=takeMap(raw.projectSummaryAttachments,folders);
      if(!can(actor,'projectSummary','export')&&!can(actor,'projectSummary','edit')){
        for(const [id,files] of Object.entries(docs.projectSummaryAttachments))docs.projectSummaryAttachments[id]=files.map(({dataUrl,...f})=>f)
      }
    }
    if(raw.projectLinks&&can(actor,'projectSummary','export'))docs.projectLinks=takeMap(raw.projectLinks,folders)
  }
  if(can(actor,'purchase')){
    if(raw.procurement)docs.procurement=raw.procurement;
    if(raw.catalog)docs.catalog=raw.catalog
  }
  return {docs,raw,records,deletions,notes,members,folders}
}
async function readWorkspace(env,actor,preview){
  const h=await head(env);
  const people=await directory(env.DB,actor);
  const scope=preview?people.find(u=>u.id===preview&&u.enabled):actor;
  check(scope&&(!preview||actor.builtIn));
  const p=await project(env,h,scope);
  return json({revision:h.revision,updated:h.updated,actor:actor.id,people,docs:p.docs})
}
