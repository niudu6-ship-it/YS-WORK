// Local, in-memory emulation of D1 and R2 for exercising the built worker.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {exampleWorkspace} from './fixtures.mjs';
import worker from '../dist/server/index.js';
const digest=x=>createHash('sha256').update(x).digest('hex');
// Assemble the original provisioning code only for populating the isolated test database.
const fixtureCode=readFileSync('dist/server/index.js','utf8').split('\nexport default {')[0]+'\n'+readFileSync('worker/provision.js','utf8')+'\nreturn provision';
const provisionFixture=new Function(fixtureCode)();
export const secret=()=>randomBytes(32).toString('hex');
function newDB(){
  const db=new DatabaseSync(':memory:');
  for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+file,'utf8'));
  function prepare(text,args=[]){
    return {
      bind(...next){return prepare(text,next)},
      first(){return db.prepare(text).get(...args)||null},
      all(){return {results:db.prepare(text).all(...args)}},
      run(){return db.prepare(text).run(...args)}
    }
  }
  function batch(stmts){
    db.exec('BEGIN IMMEDIATE');
    try{const result=stmts.map(s=>s.all());db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  return {prepare,batch,close:()=>db.close()}
}
function newBucket(){
  const store=new Map();
  return {
    async head(k){return store.has(k)?{size:store.get(k).length}:null},
    async put(k,data,opts){
      const bytes=Buffer.from(data);
      if(opts?.sha256)assert(digest(bytes)===opts.sha256);
      store.set(k,bytes);return this.head(k)
    },
    async get(k,options={}){
      const v=store.get(k);
      if(!v)return null;
      const r=options.range;
      const b=r?v.subarray(r.offset,r.offset+r.length):v;
      return {body:b,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length),json:async()=>JSON.parse(b.toString()),size:v.length}
    }
  }
}
export async function sandbox(){
  const provision=secret(),activation=secret();
  const {blobs,people,docs}=exampleWorkspace();
  const env={DB:newDB(),BUCKET:newBucket(),YS_IMPORT_DIGEST:digest(provision),YS_PEPPER:secret()};
  function visit(){
    let cookie='';
    const request=async(path,v,custom={})=>{
      const headers={cookie,'x-ys-action':'1',origin:'https://test.invalid','content-type':'application/json',...custom};
      const req=new Request('https://test.invalid'+path,{method:v===undefined?'GET':'POST',headers,body:v===undefined?undefined:Buffer.isBuffer(v)?v:JSON.stringify(v)});
      const r=await worker.fetch(req,env);
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
      const type=r.headers.get('content-type')||'';
      const body=type.startsWith('application/json')?await r.json():type.startsWith('text')?await r.text():Buffer.from(await r.arrayBuffer());
      return {status:r.status,body,headers:r.headers}
    };
    return {request,cookie:()=>cookie}
  }
  const request=async(path,data,headers)=>{
    const req=new Request('https://test.invalid'+path,{method:'POST',headers,body:Buffer.isBuffer(data)?data:JSON.stringify(data)});
    try{const r=await provisionFixture(req,env,path);return {status:r.status,body:await r.json()}}
    catch(e){if(e.publicMessage)return {status:e.status,body:{error:e.publicMessage}};throw e}
  };
  const headers={'X-YS-Provision':provision};
  const refs={};
  for(const [k,buffer] of Object.entries(blobs)){
    const hash=digest(buffer);
    const res=await request('/import/part',buffer,{...headers,'X-YS-Content':hash});
    assert(res.status===200&&res.body.bytes===buffer.length,'copy failed for '+k);
    refs[k]='seed/'+hash
  }
  const confirm=await request('/import/commit',{refs,people,activation:digest(activation)},headers);
  assert.equal(confirm.status,200,'migration failed '+confirm.body.error);
  assert.equal((await request('/import/commit',{},headers)).status,409);
  return {env,visit,activation,people,docs}
}
export {worker};
