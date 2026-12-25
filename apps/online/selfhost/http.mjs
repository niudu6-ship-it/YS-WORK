import { createServer } from 'node:http';
import { isIP } from 'node:net';
import worker from '../dist/server/index.js';

export function settings(env = process.env) {
  const port = Number(env.YS_PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('YS_PORT 端口无效。');
  const origin = env.YS_ORIGIN || 'http://localhost:'+port;
  const url = new URL(origin);
  const local = origin === 'http://localhost:'+port || origin === 'http://127.0.0.1:'+port;
  if (origin !== url.origin || (!local && url.protocol !== 'https:'))
    throw Error('YS_ORIGIN 仅接受本机地址或完整 HTTPS 站点地址，不能包含路径、凭据或参数。');
  return {origin, host:url.host, port, local};
}

function reject(res, status) {
  res.writeHead(status, {'Cache-Control':'no-store','Connection':'close','Content-Type':'text/plain; charset=utf-8'});
  res.end('请求未被接受。');
}

export function makeServer(store, config) {
  let pending = 0;
  const server = createServer({maxHeaderSize:16384, requestTimeout:30000, headersTimeout:10000}, async (req,res) => {
    if (req.headers.host !== config.host || !/^\/(?!\/)/.test(req.url) || req.url.includes('\\')) return reject(res,400);
    if (!['GET','HEAD','POST'].includes(req.method)) return reject(res,405);
    if (req.headers.origin && req.headers.origin !== config.origin) return reject(res,403);
    let client = req.socket.remoteAddress;
    if (!config.local) {
      // Only the local HTTPS reverse proxy should set these two headers.
      client = req.headers['x-forwarded-for'];
      if (req.headers['x-forwarded-proto'] !== 'https' || !isIP(client || '')) return reject(res,400);
    }
    if (pending >= 32) return reject(res,503);
    pending++;
    try {
      const url = new URL(req.url,config.origin);
      if (url.origin !== config.origin) return reject(res,400);
      const headers = new Headers({'cf-connecting-ip':client});
      for (const name of ['cookie','content-type','origin','x-ys-action','x-ys-actor']) {
        if (req.headers[name] !== undefined) headers.set(name,req.headers[name]);
      }
      let body;
      if (req.method === 'POST') {
        const size = url.pathname === '/api/change' ? 16*1024*1024 : 32768;
        if (Number(req.headers['content-length']) > size) return reject(res,413);
        const parts = [];
        let bytes = 0;
        for await (const part of req) {
          bytes += part.length;
          if (bytes > size) return reject(res,413);
          parts.push(part);
        }
        body = Buffer.concat(parts);
        headers.set('content-length',String(bytes));
      }
      const request = new Request(url,{method:req.method,headers,body});
      const result = await worker.fetch(request,store.env);
      if (req.method === 'POST' && url.pathname === '/api/activate' && result.ok) {
        try { store.clearUsedLink(); } catch { console.warn('请手动移除已失效的 activate.txt。'); }
      }
      const output = Object.fromEntries(result.headers);
      if (result.headers.has('set-cookie')) output['set-cookie'] = result.headers.getSetCookie();
      const data = req.method==='HEAD' ? undefined : Buffer.from(await result.arrayBuffer());
      res.writeHead(result.status,output);
      res.end(data);
    } catch (error) {
      if (!res.headersSent && !res.destroyed) reject(res,500);
      else res.destroy();
      // Never log URLs, cookies, passwords, activation codes or business payloads.
      console.error('工作台请求处理失败。',error.name);
    } finally {
      pending--;
    }
  });
  return server;
}
