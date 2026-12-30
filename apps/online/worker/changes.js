const writableDocs={
  receivableEdits:'编辑台账', deletedReceivables:'删除记录', newReceivables:'维护应收', notes:'维护跟进记录', sources:'导入工作簿', salesAccounts:'维护收款单位',
  shippingCategories:'调整发货分类',shipmentOwners:'添加发货负责人',shipmentVehicles:'添加车辆',projectSummaryFolders:'维护文件夹',
  projectSummaryAttachments:'维护项目附件',procurement:'维护采购资料'
};
const fieldsByDataset={
  sales:'seq date contractId project customer qty amount receipt balance booked invoice summary account note owner',
  retail:'seq date contractId project customer qty amount receipt invoice summary account note',
  settlements:'seq date project customer contract settlement summary account owner contractId note',
  gifts:'seq date number project customer owner qty amount note approvalDate summary',
  salesNotes:'owner status category project customer account scope contractId material terms note files supplier purchase periodText',
  shipments:SHIP_COLS.join(' ')+' freightType freightMonth freightCompany freightReimburseDate freightReimburser',
  issues:'seq owner project category note status',vehicles:'seq project owner vehicle',expenses:'date owner project category amount note',outside:'date supplier project number note freight',
  receivable:'seq year owner category project contractId contract status settlement amount invoice booked bookedRatio unbooked receipt offset paid balance bookedReceiptRatio shipmentReceiptRatio progress ratio hold holdRatio dueDate holdAmount customer account settlementDate note',
  smallAR:'seq owner category project status contract amount paid balance ratio invoice note',
  oldAR:'seq owner project status settlementDate contract invoice settlement paid balance ratio payable hold holdRatio secondHold secondHoldRatio thirdHold thirdHoldRatio dueDate holdAmount secondDueDate secondHoldAmount customer account note files',
  construction:'seq owner project status date contract amount invoice paid balance payable ratio customer account note payableAt70',
  cnSettled:'seq owner project status settlementDate contract invoice deduction settlement paid balance ratio payable hold holdRatio secondHold secondHoldRatio thirdHold thirdHoldRatio dueDate holdAmount secondDueDate secondHoldAmount customer account note',
  cash:'seq project customer receiptDate receipt method account dueDate bookDate number booked invoiceDate invoiceNumber invoice note',
  contracts:'seq project date customer account net ratio tax contract installation transport prepay bookingCycle terms hold method',
  archive:'seq year owner category project contract status settlement amount invoice booked bookedRatio unbooked receipt offset paid balance bookedReceiptRatio shipmentReceiptRatio progress ratio hold holdRatio dueDate holdAmount customer account settlementDate note'
};
const validDatasets=new Set(['receivable','shipments','shipments2027','sales','sales2027','retail','retail2027','settlements','settlements2027','gifts','gifts2027','salesNotes','salesNotes2027']);
const rowBase=ds=>ds&&ds.endsWith('2027')?ds.slice(0,-4):ds;
const rowModule=ds=>{const base=rowBase(ds);return base==='shipments'?'shipping':['sales','retail','settlements','gifts','salesNotes'].includes(base)?'sales':'ar'};
const fieldsFor=ds=>fieldsByDataset[rowBase(ds)]||'';
const valid=(ok,msg='提交的数据格式不正确。')=>check(ok,400,msg);
const unchanged=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const simple=v=>v===null||Number.isFinite(v)||typeof v==='string'&&v.length<=16000;
const shortText=(v,max=250)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const validId=v=>typeof v==='string'&&idPattern.test(v)&&!Object.hasOwn(Object.prototype,v);
function keysChanged(a,b){
  return Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).filter(k=>!unchanged(a[k],b[k]))
}
function indexRows(rows,field='id'){
  valid(Array.isArray(rows));
  const map=new Map();
  for(const r of rows){
    valid(plain(r)&&(field==='n'?Number.isSafeInteger(r.n)&&r.n<0:validId(r[field]))&&!map.has(r[field]));
    map.set(r[field],r)
  }
  return map
}
function validateFields(user,ds,prev,next,row){
  valid(fieldsFor(ds)&&plain(next)&&plain(prev));
  const allowed=fieldsFor(ds).split(' ');
  const locked=user.modulePerms.shipping?.lockedFields||[];
  for(const field of keysChanged(prev,next)){
    valid(allowed.includes(field));
    if(Object.hasOwn(next,field))valid(simple(next[field]));
    if(ds==='shipments'){
      const col=field.startsWith('freight')&&field!=='freight'?'note':field;
      check(!locked.includes(col),403,'该发货列已由管理员锁定。')
    }
  }
  const hasOwner=Object.hasOwn(next,'owner')||Object.hasOwn(row||{},'owner');
  const owner=Object.hasOwn(next,'owner')?next.owner:(row||{}).owner;
  if(hasOwner)check(allowedOwner(user,owner),403,'负责人不在你的数据范围内。')
}
function mergeLedger(key,p,actor,value){
  const base=p.docs[key],out={...p.raw[key]};
  valid(plain(value)&&plain(base));
  const changed=keysChanged(base,value);
  for(const id of changed){
    const before=base[id],after=value[id];
    if(key==='receivableEdits'){
      const record=p.records.get(id);
      check(record&&can(actor,record.source,'edit')&&!p.raw.deletedReceivables[record.deletion]);
      if(after!==undefined)valid(plain(after));
      validateFields(actor,record.ds,before||{},after||{},record.row);
    }else if(key==='deletedReceivables'){
      const record=p.deletions.get(id);
      check(record&&can(actor,record.source,'delete')&&(['shipments','sales'].includes(rowBase(record.ds))||record.source==='ar'));
      valid(after===true&&!before)
    }else if(key==='notes'){
      check(p.notes.has(id)&&can(actor,'notes',after===undefined?'delete':'edit'));
      if(after!==undefined){
        valid(plain(after)&&after.dataset===JSON.parse(id)[0]&&Object.keys(after).every(k=>['dataset','title','status','note','updated'].includes(k)&&typeof after[k]==='string'&&simple(after[k])))
      }
    }
    if(after===undefined)delete out[id];else out[id]=after
  }
  return out
}
function mergeReceivables(p,actor,value){
  check(can(actor,'ar')||can(actor,'sales')||can(actor,'shipping'));
  const before=indexRows(p.docs.newReceivables,'n'),after=indexRows(value,'n');
  const ids=new Set(p.raw.newReceivables.map(x=>x.n));
  for(const [n,r] of after){
    const prev=before.get(n);
    if(unchanged(prev,r))continue;
    valid(plain(r)&&r.local===true&&Number.isSafeInteger(r.n)&&r.n<0);
    const ds=r.dataset||'receivable';
    valid(validDatasets.has(ds));
    const mod=rowModule(ds);
    check(can(actor,mod,'edit')&&(prev||!ids.has(n)));
    valid(r.project===undefined||r.project===null||(typeof r.project==='string'&&r.project.length<=1000));
    const {local:wasLocal,n:oldN,dataset:oldDs,...old}=prev||{};
    const {local:isLocal,n:newN,dataset:newDs,...patch}=r;
    const allowed=new Set([...fieldsFor(ds).split(' '),'status']);
    // A new row's automatic defaults (owner/seq/date/status) are not a manual edit
    // of locked shipping columns; editing an existing row stays fully locked.
    const autoDefaults=prev?new Set():new Set(['owner','seq','date','status']);
    for(const field of keysChanged(old,patch)){
      valid(allowed.has(field));
      if(Object.hasOwn(patch,field))valid(simple(patch[field]));
      if(mod==='shipping'&&!autoDefaults.has(field)){
        const col=field.startsWith('freight')&&field!=='freight'?'note':field;
        check(!actor.modulePerms.shipping?.lockedFields?.includes(col),403,'该发货列已由管理员锁定。');
      }
    }
    const owner=Object.hasOwn(patch,'owner')?patch.owner:(Object.hasOwn(old,'owner')?old.owner:actor.name);
    check(allowedOwner(actor,owner),403,'负责人不在你的数据范围内。');
  }
  for(const n of before.keys())if(!after.has(n)){
    const prev=before.get(n);
    check(can(actor,rowModule(prev?.dataset||'receivable'),'delete'));
  }
  return [...value,...p.raw.newReceivables.filter(r=>!before.has(r.n))];
}
function mergeFolders(p,actor,value){
  check(can(actor,'projectSummary'));
  const b=indexRows(p.docs.projectSummaryFolders),a=indexRows(value),all=indexRows(p.raw.projectSummaryFolders);
  for(const [id,item] of a){
    if(unchanged(b.get(id),item))continue;
    check(can(actor,'projectSummary','edit')&&(b.has(id)||!all.has(id)));
    valid(shortText(item.name)&&(!item.parentId||a.has(item.parentId))&&Object.keys(item).every(k=>['id','name','parentId'].includes(k)));
    if(!b.has(id))valid(/^[a-f0-9-]{36}$/.test(id));
  }
  for(const id of b.keys())if(!a.has(id))check(can(actor,'projectSummary','delete'));
  const result=[...value,...p.raw.projectSummaryFolders.filter(x=>!b.has(x.id))];
  valid(visibleFolderIds(result,{builtIn:true}).size===result.length,'文件夹层级错误。');
  const visible=visibleFolderIds(result,actor);
  check(visible.size===a.size&&Array.from(a.keys()).every(id=>visible.has(id)));
  return result
}
function mergeAttachments(p,actor,value){
  check(can(actor,'projectSummary'));
  valid(plain(value));
  const out={...p.raw.projectSummaryAttachments};
  for(const id of keysChanged(p.docs.projectSummaryAttachments,value)){
    check(p.folders.has(id));
    const b=indexRows(p.docs.projectSummaryAttachments[id]||[]),a=indexRows(value[id]||[]),all=indexRows(out[id]||[]);
    const updated=[];
    for(const [fileId,f] of a){
      if(unchanged(f,b.get(fileId))){updated.push(all.get(fileId));continue}
      check(can(actor,'projectSummary','edit'));
      valid(shortText(f.name,300)&&typeof f.dataUrl==='string'&&/^data:[a-zA-Z0-9.+/-]+;base64,/.test(f.dataUrl)&&!/^data:(text\/html|image\/svg|application\/xhtml)/i.test(f.dataUrl));
      valid(Number.isSafeInteger(f.size)&&f.size>=0&&f.size<12000000);
      updated.push(f)
    }
    for(const file of b.keys())if(!a.has(file))check(can(actor,'projectSummary','delete'));
    out[id]=updated
  }
  return out
}
function mergeCategories(p,user,value){
  check(can(user,'shipping'));
  const before=indexRows(p.docs.shippingCategories),all=indexRows(p.raw.shippingCategories),after=indexRows(value);
  const result=[];
  for(const [id,item] of after){
    const prev=before.get(id),raw=all.get(id);
    if(unchanged(prev,item)){result.push(raw);continue}
    check(can(user,'shipping','edit'));
    valid(shortText(item.name)&&Array.isArray(item.members));
    const old=new Set(prev?.members||[]),chosen=new Set(item.members);
    for(const k of chosen)check(old.has(k)||p.members.has(k));
    const hidden=(raw?.members||[]).filter(k=>!old.has(k));
    result.push({id,name:item.name,members:[...chosen,...hidden]})
  }
  for(const [id,entry] of before)if(!after.has(id))check(can(user,'shipping','delete')&&entry.members.length===all.get(id).members.length);
  return result
}
function mergeImports(p,user,value){
  check(can(user,'sources','import')&&allScope(user));
  valid(plain(value));
  const next={...p.raw.sources};
  for(const k of keysChanged(p.docs.sources,value)){
    check(Object.hasOwn(groups,k)&&visibleSource(user,k));
    if(k!=='tianxi')check(can(user,k,'edit'));
    if(k==='shipping')check(!user.modulePerms.shipping.lockedFields?.length);
    const v=value[k];
    valid(plain(v)&&v.kind===k&&plain(v.data)&&plain(v.sheets)&&plain(v.extras)&&shortText(v.file,400));
    valid(groups[k].filter(ds=>ds!=='tianxiPurchase').every(ds=>Array.isArray(v.data[ds])));
    for(const [ds,rows] of Object.entries(v.data)){
      valid(groups[k].includes(ds)&&Array.isArray(rows)&&rows.every(r=>plain(r)&&Number.isSafeInteger(r.n)&&r.n>=0&&!r.local));
    }
    next[k]=v
  }
  return next
}
function combine(key,value,p,actor){
  switch(key){
    case 'notes':case 'receivableEdits':case 'deletedReceivables':return mergeLedger(key,p,actor,value);
    case 'newReceivables':return mergeReceivables(p,actor,value);
    case 'projectSummaryFolders':return mergeFolders(p,actor,value);
    case 'projectSummaryAttachments':return mergeAttachments(p,actor,value);
    case 'shippingCategories':return mergeCategories(p,actor,value);
    case 'sources':return mergeImports(p,actor,value);
    case 'shipmentOwners':case 'shipmentVehicles':{
      const field=key==='shipmentOwners'?'owner':'vehicle';
      check(can(actor,'shipping','edit')&&!actor.modulePerms.shipping.lockedFields?.includes(field));
      valid(Array.isArray(value)&&value.every(x=>shortText(x,100)));
      valid(p.docs[key].every(x=>value.includes(x)));
      if(field==='owner')check(value.every(v=>allowedOwner(actor,v)));
      return Array.from(new Set([...p.raw[key],...value]))
    }
    case 'salesAccounts':{
      check(can(actor,'sales','edit')||can(actor,'shipping','edit'));
      valid(Array.isArray(value)&&value.every(x=>shortText(x,80)));
      return Array.from(new Set([...(p.raw.salesAccounts||[]),...value]));
    }
    case 'procurement':{
      check(can(actor,'purchase','edit'));
      valid(plain(value)&&Array.isArray(value.categories)&&value.categories.every(x=>shortText(x,200))&&['contacts','items'].every(k=>Array.isArray(value[k])&&value[k].every(item=>plain(item)&&validId(item.id)))&&plain(value.productImages));
      return value
    }
    default:err(400,'此数据不支持修改。')
  }
}
async function saveChanges(req,env,actor){
  const {key,value,revision:expected}=await readBody(req,16*1024*1024);
  valid(typeof key==='string'&&Object.hasOwn(writableDocs,key)&&Number.isSafeInteger(expected));
  const h=await head(env);
  if(expected!==h.revision)conflict();
  const p=await project(env,h,actor,key);
  check(Object.hasOwn(p.docs,key));
  const merged=combine(key,value,p,actor);
  if(unchanged(merged,p.raw[key]))return json({revision:h.revision,updated:h.updated});
  const data=enc.encode(JSON.stringify(merged));
  check(data.byteLength<16*1024*1024,413,'本次资料较大，请压缩文件后再保存。');
  const prev=h.refs[key],revision=expected+1,ref='updates/'+key+'/'+random();
  const result=await env.BUCKET.put(ref,data);
  check(result?.size===data.byteLength,503,'未能写入完整资料。');
  const refs=JSON.stringify({...h.refs,[key]:ref}),updated=ms(),db=env.DB;
  // In the same D1 transaction, fail the checked insert when another writer won
  // or when this session's account was disabled during the object write.
  const ops=[
    authStatement(db,actor),
    sql(db,'INSERT INTO ys_state(id,revision,refs,updated) SELECT 0,0,?,0 WHERE NOT EXISTS(SELECT 1 FROM ys_state WHERE id=1 AND revision=?)','{}',expected),
    sql(db,'UPDATE ys_state SET revision=?,refs=?,updated=? WHERE id=1 AND revision=?',revision,refs,updated,expected),
    audit(db,actor.id,writableDocs[key],{key,revision},prev,ref)
  ];
  await transact(db,ops);
  return json({revision,updated})
}
