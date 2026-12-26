// Local migration only. Only the digest of the one-time capability reaches the database.
import {materialize,digest} from './materialize.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {strict as assert} from 'node:assert';
const [origin,mode]=process.argv.slice(2);
assert(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site$/.test(origin));
const build=fs.readFileSync('dist/server/index.js','utf8').match(/^const BUILD_TAG="([a-f0-9]{16})"/)?.[1];
assert(build);
const stdin=process.stdin;
if(!stdin.isTTY)throw Error('TTY required');
stdin.setRawMode(true);
console.log('Ready for migration key');
const token=await new Promise((ok,no)=>{
  let received='';
  function accept(bytes){
    received+=bytes.toString('ascii');
    if(received.includes('\u0003'))no(new Error('Canceled'));
    if(/[\r\n]/.test(received)||received.length>=64){
      stdin.off('data',accept);stdin.pause();
      if(!/^[a-f0-9]{64}$/.test(received.trim()))no(Error('Invalid input'));
      else ok(received.trim())
    }
  }
  stdin.on('data',accept)
});
async function endpoint(path,body,extra={},auth=true){
  const resp=await fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(90000),...(body!==undefined?{method:'POST',body,headers:{...(auth?{'X-YS-Provision':token}:{}),...extra}}:{})});
  let payload;try{payload=await resp.json()}catch{throw Error('Unexpected response '+path+' '+resp.status)}
  return {payload,status:resp.status};
}
const ready=await endpoint('/health');
assert(ready.status===200&&ready.payload.ok&&ready.payload.build===build,'Not the expected release');
assert((await endpoint('/api/state')).status===401);
assert((await endpoint('/images/check.jpg')).status===401);
assert((await endpoint('/import/status','',{},false)).status===404);
const start=await endpoint('/import/status','');
console.log({build,response:start.status,stage:start.payload.stage,db:start.payload.dbOk,crypto:start.payload.cryptoOk,error:start.payload.error});
assert(start.status===200&&start.payload.dbOk&&start.payload.cryptoOk&&start.payload.build===build,'Storage and credential check failed');
if(start.payload.stage==='loaded')console.log(start.payload.verification);
if(mode==='--commit'){
  assert(start.payload.stage==='empty','Data already provisioned');
  const {blobs,people}=materialize();
  const entries=Object.entries(blobs);
  const refs={};
  let count=0,bytes=0;
  async function upload(){
    for(;;){
      const pair=entries.shift();if(!pair)return;
      const [name,buffer]=pair;
      const sha=digest(buffer);
      for(let i=0;i<4;i++){
        try{
          const result=await endpoint('/import/part',buffer,{'X-YS-Content':sha,'Content-Type':'application/octet-stream'});
          if(result.status!==200||result.payload.bytes!==buffer.length)throw Error('Write failed '+result.status+' for '+name);
          const check=await endpoint('/import/verify','',{'X-YS-Content':sha});
          if(!check.payload.verified||check.payload.bytes!==buffer.length)throw Error('Verification failed '+check.status+' for '+name);
          refs[name]='seed/'+sha;
          count++;bytes+=buffer.length;
          if(count%4===0)console.log('Uploaded',count,bytes);
          break
        }catch(e){if(i>=3)throw e;await new Promise(r=>setTimeout(r,2000*(i+1)))}
      }
    }
  }
  await Promise.all([upload(),upload(),upload()]);
  assert(count===Object.keys(blobs).length);
  const secret=randomBytes(32).toString('hex');
  const protectedData=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Add-Type -AssemblyName System.Security; $bytes=[Text.Encoding]::ASCII.GetBytes([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes,$null,'CurrentUser'))"],{input:secret,windowsHide:true,encoding:'utf8'}).trim();
  assert(protectedData.length>100&&/^[a-zA-Z0-9+/=]+$/.test(protectedData));
  fs.mkdirSync('../activation',{recursive:true});
  const localPath='../activation/'+digest(secret).slice(0,12)+'.dat';
  fs.writeFileSync(localPath,protectedData,{flag:'wx',mode:0o600});
  const confirm=await endpoint('/import/commit',JSON.stringify({refs,people,activation:digest(secret)}),{'Content-Type':'application/json'});
  assert(confirm.status===200&&confirm.payload.loaded&&confirm.payload.count===count,'Provisioning commit failed '+confirm.status);
  const end=await endpoint('/import/status','');
  assert(end.payload.stage==='loaded'&&end.payload.revision===1);
  fs.writeFileSync('../activation/current.json',JSON.stringify({origin,encrypted:localPath.split('/').at(-1),expires:confirm.payload.expires}),{mode:0o600});
  console.log({bytes,...confirm.payload,verification:end.payload.verification});
}

