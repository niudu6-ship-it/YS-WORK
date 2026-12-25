import http from 'node:http';
import {worker,sandbox,secret} from './local.mjs';
const {env,activation}=await sandbox();
const server=http.createServer(async(req,res)=>{
  try{
    const host='127.0.0.1:'+server.address().port;
    if(req.headers.host!==host||!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(403).end();return}
    const body=[];for await(const chunk of req)body.push(chunk);
    const request=new Request('http://'+host+req.url,{method:req.method,headers:req.headers,body:body.length?Buffer.concat(body):undefined});
    const r=await worker.fetch(request,env);
    res.writeHead(r.status,Object.fromEntries(r.headers.entries()));
    res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){console.error(e.name);res.writeHead(500).end()}
});
server.listen(0,'127.0.0.1',()=>{
  console.log(JSON.stringify({url:'http://127.0.0.1:'+server.address().port+'/',activation}));
});
setTimeout(()=>server.close(()=>process.exit()),60*60*1000).unref();
process.stdin.on('data',()=>server.close(()=>process.exit()));
