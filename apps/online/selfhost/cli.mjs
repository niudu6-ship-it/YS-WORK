import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { initialize, openWorkspace } from './storage.mjs';
import { makeServer, settings } from './http.mjs';

if (process.platform !== 'win32') process.umask(0o077);
const dir = resolve(process.env.YS_DATA_DIR || join(homedir(),'.ys-work','service'));
const [command, destination, ...extra] = process.argv.slice(2);
async function run() {
  if (!['init','start','backup'].includes(command) || extra.length || (command==='backup') !== !!destination)
    throw Error('用法为 node selfhost/cli.mjs init、start 或 backup <新目录>。');
  if (command === 'init') {
    const config = settings();
    initialize(dir,config.origin);
    console.log('空工作台已创建。启动服务后，请在本机私下打开此文件中的一次性链接。');
    console.log(join(dir,'activate.txt'));
    return;
  }
  if (command === 'backup') {
    const store = openWorkspace(dir);
    try {
      await store.snapshot(resolve(destination));
      console.log('数据库备份已校验。请另外妥善保存原 server.pepper，恢复时需要它。');
    } finally { store.close(); }
    return;
  }
  const config = settings();
  const store = openWorkspace(dir);
  const server = makeServer(store,config);
  server.once('error',error=>{
    console.error('服务启动失败。',error.code);
    store.close();
    process.exitCode=1;
  });
  server.listen(config.port,'127.0.0.1',()=>{
    console.log('服务仅监听本机 127.0.0.1 端口 '+config.port+'。工作台地址为 '+config.origin);
    console.log('当前数据目录为 '+dir);
  });
  const stop = () => server.close(()=>store.close());
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
}
run().catch(error=>{
  if (error.code === 'EEXIST') console.error('目标目录或文件已存在，已停止操作，原有文件未覆盖。');
  else console.error('操作未完成。',error.code || error.message);
  process.exitCode=1;
});
