// Copy a consistent snapshot of this open offline workbench. Never copy credentials, browser history or preferences.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
const filename=resolve('../..','项目经营工作台_离线版.html');
const orca=process.env.ORCA_CLI_COMMAND||'orca.exe';
const call=args=>{
  const res=execFileSync(orca,[...args,'--json'],{windowsHide:true,encoding:'utf8',maxBuffer:12*1024*1024});
  let parsed;try{parsed=JSON.parse(res)}catch{throw new Error('Orca did not return JSON')}
  if(!parsed.ok)throw new Error('Unable to access the selected tab');
  return parsed.result;
};
const url=pathToFileURL(filename).href;
const tab=call(['tab','list']).tabs.find(t=>t.url===url);
if(!tab)throw new Error('请先在 Orca 打开离线版');
const evaluate=js=>call(['eval','--page',tab.browserPageId,'--expect-url',url,'--expression',"eval(new TextDecoder().decode(Uint8Array.from(atob('"+Buffer.from(js).toString('base64')+"'),c=>c.charCodeAt(0))))"]).result;
async function snapshot(){
  if(!document.querySelector('[data-view=settings]')?.getClientRects().length || !document.querySelector('#auth-gate')?.hidden || document.querySelector('[data-auth-exit-preview]'))throw new Error('仅可从已登录的管理员页面迁移');
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('项目经营工作台 '+new URL('.',location.href).pathname);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  const tx=db.transaction('workbench','readonly');
  const store=tx.objectStore('workbench');
  const result={};
  const keys=['systemUsers','shippingCategories','shipmentOwners','shipmentVehicles','receivableEdits','newReceivables','deletedReceivables','notes','projectSummaryFolders','projectSummaryAttachments','procurement','sources'];
  for(const key of keys){
    const r=store.get(key);
    r.onsuccess=()=>{
      if(r.result===undefined)return;
      if(key==='systemUsers'){
        result[key]=r.result.map(person=>Object.fromEntries(['id','username','name','role','builtIn','enabled','modulePerms','dataScope','allowedOwners','note','updatedAt'].map(k=>[k,person[k]])));
      }else result[key]=r.result;
    };
  }
  await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)});
  db.close();
  window.__ysOfflineTransfer=JSON.stringify(result);
  return window.__ysOfflineTransfer.length;
}
let combined='';
try{
  const len=Number(evaluate('('+snapshot.toString()+')()'));
  if(!(len>0&&len<50000000))throw new Error('Missing data');
  for(let off=0;off<len;off+=180000){
    const part=evaluate('window.__ysOfflineTransfer.slice('+off+','+(off+180000)+')');
    if(typeof part!=='string'||part.length!==Math.min(len-off,180000))throw new Error('Unexpected block size');
    combined+=part;
  }
}finally{evaluate('delete window.__ysOfflineTransfer')}
let data;
try{data=JSON.parse(combined)}catch{throw new Error('Invalid workbench snapshot')}
if(!data.systemUsers?.some(u=>u.id==='admin')||/password(?:salt|hash)/i.test(combined))throw new Error('Invalid account snapshot');
mkdirSync('.private',{recursive:true});
writeFileSync('.private/records.json',combined,{mode:0o600});
console.log(JSON.stringify({employees:data.systemUsers.length-1,edits:Object.keys(data.receivableEdits||{}).length,folders:data.projectSummaryFolders?.length,attachments:Object.values(data.projectSummaryAttachments||{}).flat().length,procurementContacts:data.procurement?.contacts?.length}));

