import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
// Only an explicitly configured Sites checkout needs publishing metadata.
const config='.openai/hosting.json';
const configured=fs.existsSync(config);
const manifest=configured?JSON.parse(read(config)):null;
if(configured&&(!manifest?.project_id||manifest.d1!=='DB'||manifest.r2!=='BUCKET'))throw new Error('Missing services');
const login=read('ui/login.html');
const app=read('ui/workbench.html').replace('/* CLOUD_CLIENT */',()=>read('ui/cloud.js')).replace('/* ONLINE_WORKSPACE */',()=>read('ui/online.js'));
for (const page of [app,login]) for(const m of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Function(m[1]);
const modules=['overview','sales','shipping','ar','projectSummary','purchase','notes','sources','settings'].map((key,i)=>({key,caps:['view',...[[],['edit','delete','export'],['edit','delete','export'],['edit','delete','export'],['edit','delete','export'],['edit','export'],['edit','delete','export'],['import'],[]][i]]}));
const ship='seq date project number site qty amount summary processing signer signDate owner returnDays shipmentDetailNumber reimburseDate forklift reimburser vehicle freight note payrollMonth shipmentRemark'.split(' ');
const policy='const MODULES='+JSON.stringify(modules)+', SHIP_COLS='+JSON.stringify(ship);
const header=policy+', LOGIN_HTML='+JSON.stringify(login)+', APP_HTML='+JSON.stringify(app)+';\n';
const files=['base','identity','access','changes','router'].map(x=>'worker/'+x+'.js');
// Vendor bcryptjs 3.0.3 from the upstream npm tarball. WebCrypto is available on both runtimes.
const bcryptSource=read('vendor/bcryptjs/index.js').replace('import nodeCrypto from "crypto";','const nodeCrypto = null;').replace(/^export function/gm,'function').replace('export default {','return {');
const worker=header+'const bcrypt=(()=>{\n'+bcryptSource+'\n})();\n'+files.map(read).join('\n');
if(worker.includes('YS_IMPORT_DIGEST')||worker.includes('X-YS-Provision')||worker.includes('async function provision('))throw Error('The production build must not include migration handlers');
if(/"dataUrl":"data:application|["']passwordHash["']\s*:\s*["'][0-9a-f]{64}|data:application\/pdf;base64,/.test(worker))throw new Error('Embedded data in Worker');
const tag=createHash('sha256').update(worker).digest('hex').slice(0,16);
fs.mkdirSync('dist/server',{recursive:true});
if(manifest){
  fs.mkdirSync('dist/.openai',{recursive:true});
  fs.copyFileSync(config,'dist/.openai/hosting.json');
}else{
  fs.rmSync('dist/.openai/hosting.json',{force:true});
}
fs.writeFileSync('dist/server/index.js','const BUILD_TAG='+JSON.stringify(tag)+';\n'+worker);
// The offline initializer reuses the server's permissions without enabling import routes.
fs.mkdirSync('dist/selfhost',{recursive:true});
fs.writeFileSync('dist/selfhost/profile.mjs',policy+';\n'+read('worker/base.js')+'\nexport {profileFor};\n');
console.log({build:tag,bytes:Buffer.byteLength(worker)});

