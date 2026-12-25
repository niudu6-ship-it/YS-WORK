const fixedKeys=['sources','receivableEdits','newReceivables','deletedReceivables','notes','shippingCategories','shipmentOwners','shipmentVehicles','projectSummaryFolders','projectSummaryAttachments','projectLinks','procurement','catalog','images','originalFiles'];
async function provision(req,env,path){
  const bearer=req.headers.get('X-YS-Provision')||'';
  check(!!env.YS_IMPORT_DIGEST&&bearer.length===64&&same(await hash(bearer),env.YS_IMPORT_DIGEST),404,'页面不存在。');
  const db=env.DB;
  const row=await sql(db,'SELECT revision,refs FROM ys_state WHERE id=1').first();
  if(path==='/import/status') {
    const stage=row?'loaded':'empty';
    const checkHash=await credentialHash(env,'internal readiness check');
    const dbOk=!!(await sql(db,'SELECT COUNT(*) AS n FROM ys_people').first());
    await env.BUCKET.head('health/probe');
    const verification={};
    if(row){
      const owner=publicUser(await sql(db,"SELECT * FROM ys_people WHERE id='admin'").first());
      const {docs}=await project(env,await head(env),owner);
      verification.accounts=(await directory(db,owner)).length;
      verification.shipments=docs.sources.shipping.data.shipments.length;
      verification.receivables=docs.sources.ar.data.receivable.length;
      verification.edits=Object.keys(docs.receivableEdits).length;
      verification.folders=docs.projectSummaryFolders.length;
      verification.attachments=Object.values(docs.projectSummaryAttachments).flat().length;
      verification.contacts=docs.procurement.contacts.length
    }
    return json({stage,dbOk,cryptoOk:checkHash.length===60&&await verifyPassword(env,'internal readiness check',checkHash),revision:row?.revision||0,build:BUILD_TAG,verification})
  }
  check(!row,409,'迁移已完成，不能重复覆盖。');
  if(path==='/import/part'){
    const key=req.headers.get('X-YS-Content');
    check(/^[a-f0-9]{64}$/.test(key),400,'文件校验标识无效。');
    const bytes=await req.arrayBuffer();
    check(bytes.byteLength<=12*1024*1024&&same(await hash(bytes),key),400,'文件校验失败。');
    const result=await env.BUCKET.put('seed/'+key,bytes,{sha256:key});
    check(result.size===bytes.byteLength,502,'写入失败。');
    return json({bytes:result.size})
  }
  if(path==='/import/verify'){
    const key=req.headers.get('X-YS-Content');
    check(/^[a-f0-9]{64}$/.test(key),400,'文件校验标识无效。');
    const obj=await env.BUCKET.get('seed/'+key);
    check(obj,404,'文件不存在。');
    const bytes=await obj.arrayBuffer();
    check(same(await hash(bytes),key),409,'服务器文件校验失败。');
    return json({bytes:bytes.byteLength,verified:true})
  }
  if(path==='/import/commit'){
    const {refs,people,activation}=await readBody(req,128*1024);
    check(plain(refs)&&fixedKeys.every(k=>Object.hasOwn(refs,k))&&Array.isArray(people)&&people.filter(p=>p.id==='admin').length===1,400,'导入资料不完整。');
    check(/^[0-9a-f]{64}$/.test(activation),400,'激活标识无效。');
    for(const [k,ref] of Object.entries(refs)){
      check((fixedKeys.includes(k)||/^pack\d+$/.test(k))&&/^seed\/[0-9a-f]{64}$/.test(ref),400,'无效的数据对象。');
    }
    const objects=await Promise.all(Object.values(refs).map(r=>env.BUCKET.head(r)));
    check(objects.every(Boolean),409,'有文件未上传。');
    const time=ms();
    const batch=[sql(db,'INSERT INTO ys_state(id,revision,refs,updated) VALUES(1,1,?,?)',JSON.stringify(refs),time)];
    for(const p of people){
      check(idPattern.test(p.id)&&!p.passwordHash&&!p.passwordSalt,400,'账号数据无效。');
      const admin=p.id==='admin',profile=profileFor(p,admin);
      if(admin)profile.username='admin';
      batch.push(sql(db,'INSERT INTO ys_people(id,username,name,profile,active,updated) VALUES(?,?,?,?,?,?)',p.id,profile.username,profile.name,JSON.stringify(profile),admin||p.enabled?1:0,time))
    }
    batch.push(sql(db,'INSERT INTO ys_setup(id,digest,expires) VALUES(1,?,?)',activation,time+hour*24*7));
    batch.push(audit(db,'admin','首次迁移',{count:objects.length,accounts:people.length}));
    await transact(db,batch);
    return json({loaded:true,count:objects.length,accounts:people.length,revision:1,expires:time+hour*24*7})
  }
  err(404,'页面不存在。')
}
