import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { initialize, openWorkspace } from '../selfhost/storage.mjs';
import { makeServer, settings } from '../selfhost/http.mjs';
import { connect, database, objects, schema } from '../selfhost/sqlite.mjs';
import { exampleWorkspace } from './fixtures.mjs';

const password = () => randomBytes(18).toString('hex');
function temporary(t, close) {
  const root = mkdtempSync(join(tmpdir(),'ys-work-test-'));
  t.after(async()=>{
    await close();
    rmSync(root,{recursive:true,force:true,maxRetries:3});
  });
  return root;
}

async function listen(dir, config) {
  const store = openWorkspace(dir);
  const server = makeServer(store,config);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const {address,port} = server.address();
  assert.equal(address,'127.0.0.1');
  function call(path, {value, cookie, headers={}}={}) {
    return new Promise((resolve,reject) => {
      const req = request({
        host:address, port, path, method:value === undefined ? 'GET' : 'POST',
        headers:{host:config.host, origin:config.origin, cookie:cookie||'',
          'content-type':'application/json','x-ys-action':'1', ...headers}
      }, res=>{
        const parts=[];
        res.on('data',p=>parts.push(p));
        res.on('error',reject);
        res.on('end',()=>{
          const text = Buffer.concat(parts).toString('utf8');
          const body = res.headers['content-type']?.startsWith('application/json') ? JSON.parse(text) : text;
          resolve({status:res.statusCode,body,cookie:res.headers['set-cookie']?.[0]?.split(';')[0],headers:res.headers});
        });
      });
      req.on('error',reject);
      req.end(value === undefined ? undefined : JSON.stringify(value));
    });
  }
  return {
    store, call,
    async close() {
      const done=once(server,'close');
      server.close();
      await done;
      store.close();
    }
  };
}

test('local database and attachments survive restart, backups exclude sessions and keys',async t=>{
  let app;
  const root=temporary(t,()=>app?.close()),dir=join(root,'instance'),backup=join(root,'snapshot');
  const config=settings({});
  initialize(dir,config.origin);
  assert.throws(()=>initialize(dir,config.origin),{code:'EEXIST'});
  const file=join(dir,'activate.txt');
  const link=new URL(readFileSync(file,'utf8').trim());
  assert.equal(link.origin,config.origin);
  const setup=new URLSearchParams(link.hash.slice(1)).get('activate');
  const pass=password(),staffPass=password();
  app=await listen(dir,config);
  const call=(path,opts)=>app.call(path,opts);
  const login=(account,password)=>call('/api/login',{value:{account,password,remember:true}});
  const blocked=await call('/api/state');
  assert.equal(blocked.status,401);
  assert.match((await call('/')).body,/登录账号/);
  assert.equal((await call('/api/state',{headers:{host:'wrong.invalid'}})).status,400);
  assert.equal((await call('/api/login',{value:{},headers:{origin:'https://other.invalid'}})).status,403);
  assert.equal((await call('/api/login',{value:{field:'a'.repeat(33000)}})).status,413);
  assert.equal((await call('/import/status',{value:{}})).status,404);
  await assert.rejects(app.store.snapshot(backup),/激活/);
  assert.equal((await call('/api/activate',{value:{setup,password:pass.slice(0,7)}})).status,400);
  assert(existsSync(file));
  const admin=await call('/api/activate',{value:{setup,password:pass,remember:true}});
  assert.equal(admin.status,200);
  const cookieFlags=admin.headers['set-cookie'][0].split('; ').slice(1);
  for(const flag of ['Path=/','Secure','HttpOnly','SameSite=Lax','Max-Age=2592000'])
    assert(cookieFlags.includes(flag),'Missing cookie attribute '+flag);
  assert(!existsSync(file));
  assert.equal((await call('/api/activate',{value:{setup,password:pass}})).status,403);
  const state=async cookie=>{
    const result=await call('/api/state',{cookie});
    assert.equal(result.status,200);
    return result.body;
  };
  const change=(key,value,revision)=>call('/api/change',{cookie:admin.cookie,value:{key,value,revision}});
  const empty=await state(admin.cookie);
  assert.deepEqual(empty.docs.sources,{});
  assert.equal(empty.people.length,1);
  const source=exampleWorkspace().docs.sources.shipping;
  const saved=await change('sources',{shipping:source},empty.revision);
  assert.equal(saved.status,200);
  assert.equal((await change('sources',{},empty.revision)).status,409);
  const folder=randomUUID();
  const folders=await change('projectSummaryFolders',[{id:folder,name:'示例甲'}],saved.body.revision);
  assert.equal(folders.status,200);
  const attachment={id:randomUUID(),name:'sample.txt',dataUrl:'data:text/plain;base64,QUJD',size:3};
  const result=await change('projectSummaryAttachments',{[folder]:[attachment]},folders.body.revision);
  assert.equal(result.status,200);
  const person={id:'staff',username:'test.user',name:'示例甲',enabled:true,dataScope:'self',modulePerms:{shipping:{view:true}}};
  assert.equal((await call('/api/person',{cookie:admin.cookie,value:{create:true,person,password:staffPass}})).status,200);
  const staff=await login(person.username,staffPass);
  assert.equal(staff.status,200);
  await app.close();app=null;
  app=await listen(dir,config);
  const full=await state(admin.cookie),limited=await state(staff.cookie);
  assert.deepEqual(full.docs.projectSummaryAttachments[folder],[attachment]);
  assert.equal(full.docs.sources.shipping.data.shipments.length,2);
  assert.equal(limited.docs.sources.shipping.data.shipments.length,1);
  assert.equal(limited.docs.projectSummaryAttachments,undefined);
  assert.equal((await call('/api/history',{cookie:staff.cookie})).status,403);
  for (const path of ['/workbench.sqlite','/server.pepper','/activate.txt','/.git/config','/ops/read-local.mjs'])
    assert.equal((await call(path,{cookie:admin.cookie})).status,404);
  await app.store.snapshot(backup);
  await assert.rejects(app.store.snapshot(backup),{code:'EEXIST'});
  await app.close();app=null;
  const key=join(backup,'server.pepper');
  assert(!existsSync(key));
  assert(!existsSync(join(backup,'activate.txt')));
  writeFileSync(key,randomBytes(32).toString('hex'));
  assert.throws(()=>openWorkspace(backup),/不匹配/);
  copyFileSync(join(dir,'server.pepper'),key);
  app=await listen(backup,config);
  assert.equal((await call('/api/state',{cookie:admin.cookie})).status,401);
  const restored=await login('admin',pass);
  assert.equal(restored.status,200);
  assert.deepEqual((await state(restored.cookie)).docs,full.docs);
});

test('HTTPS mode requires configured host, protocol and one proxy-supplied client address',async t=>{
  let app;
  const root=temporary(t,()=>app?.close()),dir=join(root,'instance');
  for (const origin of ['http://example.com','https://user@example.com','https://example.com/path','http://localhost:8080'])
    assert.throws(()=>settings({YS_ORIGIN:origin}));
  const config=settings({YS_ORIGIN:'https://work.example.invalid'});
  initialize(dir,config.origin);
  app=await listen(dir,config);
  assert.equal((await app.call('/health')).status,400);
  const headers={'x-forwarded-proto':'https','x-forwarded-for':'192.0.2.8'};
  assert.equal((await app.call('/health',{headers})).body.ok,true);
  assert.equal((await app.call('/health',{headers:{...headers,'x-forwarded-for':'192.0.2.1, 192.0.2.2'}})).status,400);
});

test('SQLite batches roll back on conflict and byte ranges select only the requested data',async t=>{
  const db=connect(':memory:');
  t.after(()=>db.close());
  schema(db);
  const sql=database(db),bucket=objects(db);
  assert.throws(()=>sql.batch([
    sql.prepare('INSERT INTO ys_state VALUES(1,1,?,0)').bind('{}'),
    sql.prepare('INSERT INTO ys_state VALUES(0,1,?,0)').bind('{}')
  ]));
  assert.equal(sql.prepare('SELECT * FROM ys_state').first(),null);
  assert.equal(bucket.get('none'),null);
  bucket.put('part',Buffer.from('abcde'));
  assert.equal(Buffer.from(bucket.get('part',{range:{offset:1,length:3}}).body).toString(),'bcd');
  assert.throws(()=>bucket.put('part',Buffer.from('new')));
  assert.equal(bucket.head('part').size,5);
});
