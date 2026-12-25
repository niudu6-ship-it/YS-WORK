const enc = new TextEncoder();
const ms=()=>Date.now(), hour=3600000;
const sessionName='__Host-yswork', initName='__Host-ysinit';
const sql=(db,query,...args)=>args.length?db.prepare(query).bind(...args):db.prepare(query);
const plain=x=>x!==null && typeof x==='object' && !Array.isArray(x);
const err=(status,message)=>{throw Object.assign(new Error(message),{status,publicMessage:message})};
function check(condition,status=403,message='没有执行此操作的权限。'){if(!condition)err(status,message)}
function hex(bytes){return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
async function hash(bytes){return hex(await crypto.subtle.digest('SHA-256',typeof bytes==='string'?enc.encode(bytes):bytes))}
function same(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0}
function cookie(req,key){return req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))?.slice(key.length+1)||''}
function setCookie(response,k,v,ttl){response.headers.append('Set-Cookie',k+'='+v+'; Path=/; Max-Age='+Math.floor(ttl/1000)+'; Secure; HttpOnly; SameSite=Lax');return response}
function send(body,type='application/json; charset=utf-8',status=200,more={}){
  return new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow,noarchive','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",...more}})
}
function json(x,status=200){return send(JSON.stringify(x),undefined,status)}
function html(source){
  const nonce=random();
  const headers={'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; worker-src 'self' blob:"};
  return send(source.replaceAll('<script','<script nonce="'+nonce+'"'),'text/html; charset=utf-8',200,headers)
}
function guardBrowser(req){
  const origin=req.headers.get('Origin');
  check(req.headers.get('x-ys-action')==='1'&&(!origin||origin===new URL(req.url).origin),403,'请从工作台页面发起操作。');
  check((req.headers.get('content-type')||'').split(';')[0]==='application/json',415,'无效的提交格式。')
}
function rejectKeys(k,v){if(['__proto__','constructor','prototype'].includes(k))err(400,'不支持的数据字段。');return v}
async function readBody(req,max=32768){
  check(Number(req.headers.get('content-length')||0)<=max,413,'内容过大。');
  const text=await req.text();check(text.length<=max,413,'内容过大。');
  try{const x=JSON.parse(text,rejectKeys);if(plain(x))return x}catch{}
  err(400,'请检查提交的内容。')
}
const can=(u,m,c='view')=>!!(u?.builtIn||(u?.modulePerms?.[m]?.view&&u.modulePerms[m][c]));
const isManager=u=>can(u,'settings');
const publicUser=p=>({...JSON.parse(p.profile),id:p.id,username:p.username,name:p.name,builtIn:p.id==='admin',enabled:p.active===1,hasPassword:!!p.secret,version:p.version});
async function directory(db,user){
  if(!isManager(user))return [user];
  const row=await sql(db,'SELECT * FROM ys_people ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END, rowid','admin').all();
  return row.results.map(publicUser)
}
const audit=(db,who,event,details={},prev=null,next=null)=>sql(db,'INSERT INTO ys_history(who,at_ms,event,details,old_ref,new_ref) VALUES(?,?,?,?,?,?)',who,ms(),event,JSON.stringify(details),prev,next);
const authStatement=(db,actor)=>sql(db,'INSERT INTO ys_state(id, revision, refs, updated) SELECT 0,0,?,0 WHERE NOT EXISTS(SELECT 1 FROM ys_people WHERE id=? AND version=? AND active=1)','{}',actor.id,actor.version);
const conflict=()=>err(409,'数据已被其他人更新，请刷新后重试。');
async function transact(db,statements){
  try{return await db.batch(statements)}catch(e){
    if(/(?:CHECK|UNIQUE|constraint|NOT NULL)/i.test(String(e?.message)))conflict();
    throw e
  }
}
const idPattern=/^[a-zA-Z0-9_.-]{1,96}$/;
function profileFor(input,admin=false){
  check(plain(input)&&typeof input.username==='string'&&typeof input.name==='string',400,'请填写姓名和账号。');
  const name=input.name.trim(),username=input.username.trim();
  check(name&&username&&name.length<=32&&username.length<=32&&!/[\x00-\x1f<>]/.test(name+username),400,'姓名或账号格式不正确。');
  const scope=admin?'all':input.dataScope;
  check(['self','custom','all'].includes(scope),400,'请选择数据范围。');
  const allowedOwners=scope==='custom'?[...new Set((input.allowedOwners||[]).filter(x=>typeof x==='string'&&x.length&&x.length<=100))]:[];
  check(scope!=='custom'||allowedOwners.length>0,400,'请至少选择一位负责人。');
  const perms={};
  for(const mod of MODULES){
    const row=input.modulePerms?.[mod.key]||{};
    const p=perms[mod.key]={view:admin||row.view===true};
    for(const cap of mod.caps)if(cap!=='view')p[cap]=admin||p.view&&row[cap]===true;
    if(mod.key==='shipping')p.lockedFields=admin||!p.edit?[]:SHIP_COLS.filter(k=>row.lockedFields?.includes(k));
  }
  check(Object.values(perms).some(p=>p.view),400,'至少选择一个模块。');
  return {username,name,role:String(input.role||'员工').slice(0,32),modulePerms:perms,dataScope:scope,allowedOwners,note:String(input.note||'').slice(0,160),updatedAt:new Date().toISOString().slice(0,16).replace('T',' ')};
}

