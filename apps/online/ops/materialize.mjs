// Only the local uploader reads these files. Never place them in dist or the hosted source tree.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
export const digest=x=>createHash('sha256').update(x).digest('hex');
export function materialize(){
  const root=path.resolve('../..');
  const raw=fs.readFileSync(path.join(root,'项目经营工作台_离线版.html'));
  const lines=raw.toString().split(/\r?\n/);
  const work=JSON.parse(fs.readFileSync('.private/records.json','utf8'));
  const seed={};
  for(const line of lines) {
    const match=line.trim().match(/^globalThis\.(Workbench\w+)\s*=\s*(.*);$/);
    if(!match)continue;
    let [,k,v]=match;
    if(k==='WorkbenchRockCatalogSets')v=v.replace('Object.assign({ klax: globalThis.WorkbenchKlaxCatalog }, ','').replace(/\)$/,'');
    if(!/^[{["]/.test(v))continue;
    try{seed[k]=JSON.parse(v)}catch{throw new Error('Invalid input '+k)}
  }
  const docs={
    sources:work.sources?.__seedVersion===seed.WorkbenchSeedVersion?{...seed.WorkbenchSeed,...work.sources.sources}:seed.WorkbenchSeed,
    receivableEdits:work.receivableEdits||{}, newReceivables:work.newReceivables||[],deletedReceivables:work.deletedReceivables||{},notes:work.notes||{},
    shippingCategories:work.shippingCategories||[],shipmentOwners:work.shipmentOwners||[],shipmentVehicles:work.shipmentVehicles||[],
    projectSummaryFolders:work.projectSummaryFolders||seed.WorkbenchShipmentFolderTree,
    projectSummaryAttachments:work.projectSummaryAttachments||seed.WorkbenchShipmentFolderAttachments,
    projectLinks:seed.WorkbenchShipmentProjectFiles,
    procurement:work.procurement||{items:[],contacts:seed.WorkbenchProcurementSeedContacts,categories:[],productImages:{}},
    catalog:{WorkbenchKlaxCatalog:seed.WorkbenchKlaxCatalog,WorkbenchRockCatalogs:seed.WorkbenchRockCatalogs,WorkbenchRockCatalogSets:seed.WorkbenchRockCatalogSets,WorkbenchProductImages:seed.WorkbenchProductImages||{}},
    originalFiles:[...seed.WorkbenchProjectReceivableAttachments,...seed.WorkbenchSummaryAttachments],
    images:{}
  };
  const blobs={};
  let pack=[],size=0,part=0;
  function savePack(){if(!pack.length)return;blobs['pack'+part]=Buffer.concat(pack);pack=[];size=0;part++}
  for(const name of [...new Set(raw.toString().match(/images\/[\w-]+\.jpg/g))].sort()){
    const file=fs.readFileSync(path.join(root,name));
    if(size+file.length>4*1024*1024)savePack();
    docs.images[name]=['pack'+part,size,file.length];
    pack.push(file);size+=file.length;
  }
  savePack();
  for(const [k,v]of Object.entries(docs)){
    if(!v)throw new Error('Missing '+k);
    blobs[k]=Buffer.from(JSON.stringify(v));
  }
  const people=work.systemUsers.map(u=>({...u,enabled:u.id==='admin'?true:!!u.enabled}));
  if(people.filter(u=>u.id==='admin').length!==1)throw new Error('Missing original administrator');
  return {blobs,people,docs};
}
if(process.argv.includes('--check')){
  const {blobs,docs,people}=materialize();
  console.log({totalObjects:Object.keys(blobs).length,bytes:Object.values(blobs).reduce((n,x)=>n+x.length,0),images:Object.keys(docs.images).length,extraFiles:docs.originalFiles.length,employees:people.length-1,edits:Object.keys(docs.receivableEdits).length,registered:people.map(u=>[u.builtIn,u.dataScope,Object.entries(u.modulePerms).filter(([k,p])=>p.view).map(([k])=>k)])});
}
