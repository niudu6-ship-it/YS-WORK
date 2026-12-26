async function credentialHash(env,password,salt=12){
  check(typeof env.YS_PEPPER==='string'&&env.YS_PEPPER.length>=32,503,'登录服务暂未就绪。');
  check(typeof password==='string'&&password.length<=128,400,'密码长度不正确。');
  const serverKey=await crypto.subtle.importKey('raw',enc.encode(env.YS_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const input=hex(await crypto.subtle.sign('HMAC',serverKey,enc.encode(password)));
  return bcrypt.hashSync(input,salt);
}
function newPassword(p){
  check(typeof p==='string'&&p.trim().length>=8&&p.length<=128&&!/^(.+)\1{3,}$/.test(p)&&!['123456789012','1234567890123456','password1234','admin12345678','qwertyuiop12'].includes(p.toLowerCase()),400,'请设置至少 8 位、不易猜到的密码。');
}
async function verifyPassword(env,p,secret){
  const attempt=await credentialHash(env,p,secret?.slice(0,29)||12);
  return !!secret&&same(attempt,secret)
}
async function throttle(req,env,bucket,max){
  const address=req.headers.get('CF-Connecting-IP')||'edge';
  const epoch=Math.floor(ms()/600000);
  const keys=await Promise.all([address+'|'+bucket,'account|'+bucket,'ip|'+address].map(v=>hash(env.YS_PEPPER+'|'+v+'|'+epoch)));
  const counts=await env.DB.batch(keys.map(k=>sql(env.DB,'INSERT INTO ys_throttle(k,n,until_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n',k,(epoch+1)*600000)));
  if(Math.random()<.03)await env.DB.batch([sql(env.DB,'DELETE FROM ys_throttle WHERE until_at<?',ms()),sql(env.DB,'DELETE FROM ys_sessions WHERE expires<?',ms())]);
  check(!counts.some((c,i)=>c.results[0].n>[max,max*2,120][i]),429,'尝试次数过多，请 10 分钟后再试。');
}
async function actorOf(req,env){
  const sid=cookie(req,sessionName);
  if(!/^[0-9a-f]{64}$/.test(sid))return null;
  const person=await sql(env.DB,'SELECT p.* FROM ys_sessions s JOIN ys_people p ON p.id=s.person WHERE s.digest=? AND s.expires>? AND p.active=1 AND p.version=s.version',await hash(sid),ms()).first();
  return person?publicUser(person):null
}
async function establish(env,person,remember){
  const sid=random(),time=remember?hour*24*30:hour*12;
  await sql(env.DB,'INSERT INTO ys_sessions(digest,person,version,expires) VALUES(?,?,?,?)',await hash(sid),person.id,person.version,ms()+time).run();
  return setCookie(json({ok:true}),sessionName,sid,time)
}
async function identity(req,env,route){
  guardBrowser(req);
  const db=env.DB,body=await readBody(req,4096);
  if(route==='/api/logout'){
    await sql(db,'DELETE FROM ys_sessions WHERE digest=?',await hash(cookie(req,sessionName))).run();
    return setCookie(json({ok:true}),sessionName,'',0)
  }
  if(route==='/api/activate'){
    const bad='激活链接已失效或已使用，请联系管理员。';
    check(typeof body.setup==='string'&&/^[a-f0-9]{64}$/.test(body.setup),403,bad);
    const digest=await hash(body.setup);
    const setup=await sql(db,'SELECT 1 AS ok FROM ys_setup WHERE id=1 AND digest=? AND expires>?',digest,ms()).first();
    check(setup,403,bad);
    newPassword(body.password);
    const secret=await credentialHash(env,body.password);
    const change=await db.batch([
      sql(db,"UPDATE ys_people SET secret=?,version=version+1,updated=? WHERE id='admin' AND secret IS NULL AND EXISTS(SELECT 1 FROM ys_setup WHERE id=1 AND digest=? AND expires>?) RETURNING id,version",secret,ms(),digest,ms()),
      sql(db,'DELETE FROM ys_setup WHERE id=1 AND digest=?',digest),
    ]);
    const person=change[0].results[0];check(person,403,bad);
    await audit(db,'admin','激活管理员').run();
    return establish(env,person,body.remember===true)
  }
  const login=String(body.account||'').trim().toLowerCase();
  const bad='账号或密码不正确，或账号尚未启用。';
  check(login&&login.length<=32&&typeof body.password==='string',401,bad);
  await throttle(req,env,login,12);
  const user=await sql(db,'SELECT * FROM ys_people WHERE username=? COLLATE NOCASE OR name=? COLLATE NOCASE LIMIT 1',login,login).first();
  const valid=await verifyPassword(env,body.password,user?.secret);
  check(valid&&user.active,401,bad);
  return establish(env,user,body.remember===true)
}
async function changePassword(req,env,actor){
  const db=env.DB;
  const body=await readBody(req,4096);
  await throttle(req,env,actor.username.toLowerCase(),12);
  const current=await sql(db,'SELECT * FROM ys_people WHERE id=? AND version=?',actor.id,actor.version).first();
  check(current&&await verifyPassword(env,body.oldPwd,current.secret),400,'当前密码不正确。');
  newPassword(body.newPwd);
  check(body.newPwd!==body.oldPwd,400,'新密码不能与当前密码相同。');
  const secret=await credentialHash(env,body.newPwd);
  await transact(db,[authStatement(db,actor),sql(db,'UPDATE ys_people SET secret=?,version=version+1,updated=? WHERE id=?',secret,ms(),actor.id),sql(db,'DELETE FROM ys_sessions WHERE person=?',actor.id),audit(db,actor.id,'修改密码')]);
  return establish(env,{...actor,version:actor.version+1},false)
}
async function savePerson(req,env,actor){
  check(isManager(actor));
  const db=env.DB,body=await readBody(req);
  const {person:p,password,create}=body;
  check(plain(p)&&typeof p.id==='string'&&idPattern.test(p.id)&&p.id!=='admin'&&p.id!==actor.id&&!p.builtIn,403,'不能在此处修改此账号。');
  const all=(await sql(db,'SELECT * FROM ys_people').all()).results;
  const current=all.find(v=>v.id===p.id);
  if(create?current:!current||p.version!==current.version)conflict();
  check(actor.builtIn||(!isManager(p)&&(!current||!isManager(publicUser(current)))),403,'此操作仅限内置管理员。');
  const profile=profileFor(p);
  const userNames=[profile.name.toLowerCase(),profile.username.toLowerCase()];
  check(!all.some(v=>v.id!==p.id&&[v.name,v.username].some(n=>userNames.includes(n.toLowerCase()))),409,'姓名或账号已被使用。');
  if(create||password)newPassword(password);
  const secret=password?await credentialHash(env,password):current?.secret||null;
  const ver=current?.version||0;
  const active=p.enabled?1:0;
  const params=[profile.username,profile.name,JSON.stringify(profile),active,secret,ms(),p.id];
  const ops=[authStatement(db,actor)];
  if(create)ops.push(sql(db,'INSERT INTO ys_people(username,name,profile,active,secret,updated,id) VALUES(?,?,?,?,?,?,?)',...params));
  else {
    ops.push(sql(db,'INSERT INTO ys_state(id,revision,refs,updated) SELECT 0,0,?,0 WHERE NOT EXISTS(SELECT 1 FROM ys_people WHERE id=? AND version=?)','{}',p.id,ver));
    ops.push(sql(db,'UPDATE ys_people SET username=?,name=?,profile=?,active=?,secret=?,updated=?,version=version+1 WHERE id=?',...params));
    ops.push(sql(db,'DELETE FROM ys_sessions WHERE person=?',p.id));
  }
  ops.push(sql(db,'UPDATE ys_state SET revision=revision+1,updated=? WHERE id=1',ms()));
  ops.push(audit(db,actor.id,create?'添加员工':'更新员工',{id:p.id,enabled:!!active,changedPassword:!!password}));
  await transact(db,ops);
  return json({people:await directory(db,actor)})
}

