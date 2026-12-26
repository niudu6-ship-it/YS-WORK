export default {
  async fetch(req,env){
    try{
      const url=new URL(req.url),p=url.pathname;
      if(p==='/robots.txt')return send('User-agent: *\nDisallow: /\n','text/plain');
      if(p==='/favicon.ico')return send(null,'image/x-icon',204);
      if(p==='/health'&&req.method==='GET'){
        const ok=!!(await sql(env.DB,'SELECT COUNT(*) AS n FROM ys_state').first());
        return json({ok:ok&&!!env.BUCKET&&!!env.YS_PEPPER,build:BUILD_TAG});
      }
      if(p.startsWith('/import/'))err(404,'页面不存在。');
      if(req.method==='HEAD'&&(p==='/'||p==='/index.html'||p==='/activate'))return send(null,'text/html; charset=utf-8');
      if(req.method==='POST'&&['/api/login','/api/logout','/api/activate'].includes(p))return await identity(req,env,p);
      const user=await actorOf(req,env);
      if(req.method==='GET'&&(p==='/'||p==='/index.html'||p==='/activate')){
        return html(!user||p==='/activate'?LOGIN_HTML:APP_HTML)
      }
      check(user,401,'请登录工作台。');
      check(!req.headers.has('x-ys-actor')||req.headers.get('x-ys-actor')===user.id,401,'当前账号已更改。');
      if(req.method==='POST'){
        guardBrowser(req);
        if(p==='/api/password')return await changePassword(req,env,user);
        if(p==='/api/person')return await savePerson(req,env,user);
        if(p==='/api/change')return await saveChanges(req,env,user);
      }
      if(req.method==='GET'){
        if(p==='/api/state')return await readWorkspace(env,user,url.searchParams.get('preview'));
        if(p==='/api/revision')return await revision(env,user);
        if(/^\/images\/[\w-]+\.jpg$/.test(p))return await serveImage(env,user,p.slice(1));
        if(p==='/api/history'){
          check(isManager(user));
          return json((await sql(env.DB,'SELECT seq,who,at_ms,event,details FROM ys_history ORDER BY seq DESC LIMIT 80').all()).results)
        }
        if(p==='/api/original-files'){check(user.builtIn);return json(await loadDoc(env,await head(env),'originalFiles'))}
      }
      err(404,'页面不存在。')
    }catch(e){
      if(e.publicMessage)return json({error:e.publicMessage},e.status);
      console.error('Work service error:',e.name,String(e?.message||'').replace(/[a-f0-9]{32,}/g,'…').slice(0,105));
      return json({error:'暂时无法连接工作台服务，请稍后重试。'},503)
    }
  }
};

