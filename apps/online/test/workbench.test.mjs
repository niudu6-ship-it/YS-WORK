import test from 'node:test';
import assert from 'node:assert/strict';
import {sandbox,secret} from './local.mjs';
const keyFor=(ds,r)=>JSON.stringify([ds,r.seq||'',r.project||'',r.date||r.receiptDate||r.bookDate||r.invoiceDate||'',r.number||'',r.contractId||'',r.seq||r.number||r.contractId?'':r.n]);
test('Private imports, account setup, shared edits and scoped authorization',async t=>{
 const {env,visit,activation,people,docs}=await sandbox();
 const get=(c,p)=>c.request(p);
 const post=(c,p,body)=>c.request(p,body);
 const admin=visit(),other=visit(),staff=visit(),anon=visit();
 const eight=()=>'T!7'+secret().slice(0,5);
 const password=eight(),staffPassword=eight();
 const state=async c=>{const r=await get(c,'/api/state');assert.equal(r.status,200);return r.body};
 const change=(c,revision,key,value)=>post(c,'/api/change',{key,value,revision});
 const rev=async()=> (await get(admin,'/api/revision')).body.revision;
 const image=Object.keys(docs.images)[0];
 let staffProfile;
 await t.test('unauthenticated sessions cannot read private pages, files, accounts or database',async()=>{
   const login=await get(anon,'/');
   assert.equal((await post(anon,'/import/status',{})).status,404);
   assert.equal((await post(anon,'/import/commit',{})).status,404);
   assert(login.body.includes('工作台')&&login.body.length<20000&&!login.body.includes('WorkbenchSeed'));
   for(const p of ['/api/state','/api/original-files','/'+image,'/api/history','/api/revision'])assert.equal((await get(anon,p)).status,401);
   assert.equal((await post(anon,'/api/activate',{setup:secret(),password})).status,403);
   assert.equal((await post(anon,'/api/login',{account:'admin',password:'123456'})).status,401);
   assert.equal((await post(anon,'/api/login',{account:people[1].username,password:'123456'})).status,401);
 });
 await t.test('only the owner activation can set a password, once',async()=>{
   const invalid=await post(admin,'/api/activate',{setup:activation,password:password.slice(1)});
   assert.equal(invalid.status,400);assert.match(invalid.body.error,/至少 8 位/);
   const before=Date.now();
   const activated=await post(admin,'/api/activate',{setup:activation,password,remember:true});
   assert.equal(activated.status,200);
   const cookie=activated.headers.get('set-cookie');
   assert(cookie.includes('Secure')&&cookie.includes('HttpOnly')&&cookie.includes('SameSite=Lax'));
   assert.equal((await post(anon,'/api/activate',{setup:activation,password})).status,403);
   assert.match(cookie,/Max-Age=2592000(;|$)/);
   const lifetime=30*24*3600000;
   const expires=env.DB.prepare('SELECT expires FROM ys_sessions WHERE person=?').bind('admin').first().expires;
   assert(expires>=before+lifetime&&expires<=Date.now()+lifetime);
   const normal=await post(other,'/api/login',{account:'admin',password});
   assert.equal(normal.status,200);
   assert.match(normal.headers.get('set-cookie'),/Max-Age=43200(;|$)/);
   const snapshot=await state(admin);
   assert.equal(snapshot.people.length,people.length);
   assert(!JSON.stringify(snapshot.people).includes('secret')&&!JSON.stringify(snapshot.people).includes('passwordHash'));
   assert(!snapshot.people.find(x=>x.id!==snapshot.actor).hasPassword);
   assert.equal(snapshot.docs.sources.shipping.data.shipments.length,docs.sources.shipping.data.shipments.length);
   assert.equal(Object.keys(snapshot.docs.projectSummaryAttachments).length,Object.keys(docs.projectSummaryAttachments).length);
   assert.equal(Object.keys(snapshot.docs.receivableEdits).length,Object.keys(docs.receivableEdits).length);
   const jpeg=await get(admin,'/'+image);
   assert.equal(jpeg.status,200);
   assert.equal(jpeg.body.length,docs.images[image][2]);
   assert.deepEqual(jpeg.body,Buffer.from([0xff,0xd8,0xff,0xd9]));
   assert.equal((await get(admin,'/api/original-files')).body.length,4);
 });
 await t.test('concurrent saves preserve the first write and reject the stale one',async()=>{
   const a=await state(admin),b=await state(other);
   const row=a.docs.sources.shipping.data.shipments[0];
   const id=keyFor('shipments',row);
   const proposed=(s,value)=>({...s.docs.receivableEdits,[id]:{...s.docs.receivableEdits[id],shipmentRemark:value}});
   const res=await Promise.all([change(admin,a.revision,'receivableEdits',proposed(a,'A')),change(other,b.revision,'receivableEdits',proposed(b,'B'))]);
   assert.deepEqual(res.map(v=>v.status).sort(),[200,409]);
   const saved=await state(other);
   assert.equal(saved.docs.receivableEdits[id].shipmentRemark,res[0].status===200?'A':'B');
   assert.equal(saved.revision,a.revision+1);
   assert.equal((await change(admin,a.revision,'receivableEdits',{})).status,409);
 });
 await t.test('restricted employee sees only granted fields, records and projects',async()=>{
   const base=await state(admin);
   const owner=base.docs.projectSummaryFolders.find(f=>!f.parentId&&base.docs.sources.shipping.data.shipments.some(r=>r.owner===f.name)).name;
   staffProfile={id:'test_staff',username:'employee-test',name:'测试员工',role:'员工',dataScope:'custom',allowedOwners:[owner],enabled:true,
     modulePerms:{shipping:{view:true,edit:true,delete:false,lockedFields:['note','qty','amount']},projectSummary:{view:true},notes:{view:true,edit:true}}};
   assert.equal((await post(admin,'/api/person',{create:true,person:staffProfile,password:staffPassword.slice(1)})).status,400);
   const added=await post(admin,'/api/person',{create:true,person:staffProfile,password:staffPassword});
   assert.equal(added.status,200);
   const persistent=await post(staff,'/api/login',{account:staffProfile.username,password:staffPassword,remember:true});
   assert.equal(persistent.status,200);
   assert.match(persistent.headers.get('set-cookie'),/Max-Age=2592000(;|$)/);
   const s=await state(staff);
   assert.equal(s.people.length,1);
   assert.deepEqual(Object.keys(s.docs.sources),['shipping']);
   assert(!s.docs.procurement&&!s.docs.catalog&&!s.docs.projectLinks);
   assert(s.docs.sources.shipping.data.shipments.length>0&&s.docs.sources.shipping.data.shipments.every(r=>r.owner===owner));
   assert(s.docs.projectSummaryFolders.every(f=>f.parentId||f.name===owner));
   assert.equal(Object.keys(s.docs.receivableEdits).length,1);
   assert(!JSON.stringify(s.docs).includes('仅另一位负责人可见'));
   assert.equal(s.docs.projectSummaryAttachments.folder0.length,1);
   assert(!s.docs.projectSummaryAttachments.folder1);
   assert(!JSON.stringify(s.docs.projectSummaryAttachments).includes('base64,'));
   for(const p of ['/api/history','/api/original-files','/'+image])assert.equal((await get(staff,p)).status,403);
   assert.equal((await post(staff,'/api/person',{person:staffProfile})).status,403);
   const r=s.docs.sources.shipping.data.shipments[0];
   const id=keyFor('shipments',r);
   const hidden=keyFor('shipments',base.docs.sources.shipping.data.shipments.find(x=>x.owner!==owner));
   for(const patch of [{amount:7},{qty:1},{freightCompany:'other'},{owner:'unauthorized'}]){
     const edits={...s.docs.receivableEdits,[id]:{...s.docs.receivableEdits[id],...patch}};
     assert.equal((await change(staff,s.revision,'receivableEdits',edits)).status,403)
   }
   assert.equal((await change(staff,s.revision,'receivableEdits',{...s.docs.receivableEdits,[hidden]:{shipmentRemark:'hidden'}})).status,403);
   assert.equal((await change(staff,s.revision,'deletedReceivables',{[JSON.stringify([id,r.n])]:true})).status,403);
   const edits={...s.docs.receivableEdits,[id]:{...s.docs.receivableEdits[id],shipmentRemark:'员工备注'}};
   assert.equal((await change(staff,s.revision,'receivableEdits',edits)).status,200);
   const checked=await state(other);
   assert(checked.docs.receivableEdits[id].shipmentRemark==='员工备注');
   for(const [k,entry]of Object.entries(base.docs.receivableEdits))if(k!==id)assert.deepEqual(checked.docs.receivableEdits[k],entry);
 });
 await t.test('employee changes immediately invalidate existing sessions',async()=>{
   const employee=(await state(admin)).people.find(x=>x.id===staffProfile.id);
   const before=await rev();
   assert.equal((await post(admin,'/api/person',{person:{...employee,enabled:false},create:false})).status,200);
   assert.equal(await rev(),before+1);
   assert.equal((await get(staff,'/api/revision')).status,401);
   assert.equal((await post(staff,'/api/login',{account:staffProfile.username,password:staffPassword})).status,401);
   assert.equal((await post(admin,'/api/person',{person:employee,create:false})).status,409);
 });
 await t.test('employee password setup, manager update and user logout',async()=>{
   const employee=(await state(admin)).people.find(p=>p.id===people[1].id);
   const pwd=eight(),newPwd='R!9'+secret().slice(0,5);
   assert.equal((await post(admin,'/api/person',{create:false,person:employee,password:pwd.slice(1)})).status,400);
   const edit=await post(admin,'/api/person',{create:false,person:{...employee,enabled:true},password:pwd});
   assert.equal(edit.status,200);
   assert.equal((await post(staff,'/api/login',{account:employee.username,password:pwd})).status,200);
   assert.equal((await post(staff,'/api/password',{oldPwd:pwd,newPwd:newPwd.slice(1)})).status,400);
   assert.equal((await post(staff,'/api/password',{oldPwd:pwd,newPwd})).status,200);
   assert.equal((await post(staff,'/api/logout',{})).status,200);
   assert.equal((await get(staff,'/api/state')).status,401);
   assert.equal((await post(staff,'/api/login',{account:employee.username,password:pwd})).status,401);
   assert.equal((await post(staff,'/api/login',{account:employee.username,password:newPwd})).status,200);
   assert.equal((await admin.request('/api/change',{},{origin:'https://other.invalid'})).status,403);
   assert((await get(admin,'/api/history')).body.length>=6);
 });
 await t.test('remembered login expires on day 30 even when the browser retains the cookie',async t=>{
   const remembered=visit(),unremembered=visit();
   const login=await post(remembered,'/api/login',{account:'admin',password,remember:true});
   assert.equal(login.status,200);
   const regular=await post(unremembered,'/api/login',{account:'admin',password,remember:false});
   assert.equal(regular.status,200);
   const now=Date.now();
   let clock=now;
   t.mock.method(Date,'now',()=>clock);
   clock+=13*3600000;
   assert.equal((await get(unremembered,'/api/revision')).status,401);
   clock=now+29*24*3600000;
   assert.equal((await get(remembered,'/api/revision')).status,200);
   clock=now+30*24*3600000;
   assert.equal((await get(remembered,'/api/revision')).status,401)
 });
 env.DB.close()
})
