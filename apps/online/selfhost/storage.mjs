import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backup } from 'node:sqlite';
import { profileFor } from '../dist/selfhost/profile.mjs';
import { connect, database, digest, objects, schema, transaction } from './sqlite.mjs';

const filename = 'workbench.sqlite';
const keyfile = 'server.pepper';
const tokenfile = 'activate.txt';
const secret = () => randomBytes(32).toString('hex');
const writeNew = (path, text) => writeFileSync(path, text, {flag:'wx', mode:0o600});

function createPrivateDirectory(dir) {
  mkdirSync(dirname(dir), {recursive:true, mode:0o700});
  // Atomic creation also prevents accidental initialization over an existing instance.
  mkdirSync(dir, {mode:0o700});
  writeNew(join(dir,'.gitignore'), '*\n');
}

function emptyWorkspace() {
  return {
    sources:{}, receivableEdits:{}, newReceivables:[], deletedReceivables:{},
    notes:{}, shippingCategories:[], shipmentOwners:[], shipmentVehicles:[],
    projectSummaryFolders:[], projectSummaryAttachments:{}, projectLinks:{},
    procurement:{items:[], contacts:[], categories:[], productImages:{}},
    catalog:{}, images:{}, originalFiles:[]
  };
}

export function initialize(dir, origin) {
  createPrivateDirectory(dir);
  const pepper = secret();
  const activation = secret();
  const time = Date.now();
  writeNew(join(dir,keyfile), pepper+'\n');
  writeNew(join(dir,filename), '');
  const db = connect(join(dir,filename));
  try {
    transaction(db, () => {
      schema(db);
      db.prepare('INSERT INTO ys_instance VALUES(1,?)').run(digest(pepper));
      const bucket = objects(db);
      const refs = {};
      for (const [name, value] of Object.entries(emptyWorkspace())) {
        refs[name]='initial/'+name;
        bucket.put(refs[name],Buffer.from(JSON.stringify(value)));
      }
      const owner = profileFor({username:'admin',name:'管理员',role:'系统管理员'}, true);
      db.prepare('INSERT INTO ys_people(id,username,name,profile,active,updated) VALUES(?,?,?,?,1,?)')
        .run('admin',owner.username,owner.name,JSON.stringify(owner),time);
      db.prepare('INSERT INTO ys_state VALUES(1,1,?,?)').run(JSON.stringify(refs),time);
      db.prepare('INSERT INTO ys_setup VALUES(1,?,?)').run(digest(activation),time+7*86400000);
      db.prepare('INSERT INTO ys_history(who,at_ms,event,details) VALUES(?,?,?,?)')
        .run('admin',time,'创建空工作台','{}');
      writeNew(join(dir,tokenfile), origin+'/activate#activate='+activation+'\n');
    });
  } finally {
    db.close();
  }
}

export function openWorkspace(dir) {
  const path = join(dir,filename);
  if (!existsSync(path) || !statSync(path).size) throw Error('找不到已初始化的工作台，请核对数据目录。');
  const pepper = readFileSync(join(dir,keyfile),'utf8').trim();
  const db = connect(path);
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== 1)
      throw Error('数据库版本不匹配。');
    if (!/^[a-f0-9]{64}$/.test(pepper) ||
        db.prepare('SELECT key_check FROM ys_instance WHERE id=1').get()?.key_check !== digest(pepper))
      throw Error('登录密钥和数据库不匹配。');
    const state = db.prepare('SELECT refs FROM ys_state WHERE id=1').get();
    const refs = JSON.parse(state.refs);
    const bucket = objects(db);
    if (Object.keys(emptyWorkspace()).some(key => !refs[key]) || Object.values(refs).some(ref => !bucket.head(ref)))
      throw Error('数据或附件缺失，已停止启动。');
    const env = {DB:database(db), BUCKET:bucket, YS_PEPPER:pepper};
    function clearUsedLink() {
      if (!existsSync(join(dir,tokenfile))) return;
      if (!db.prepare('SELECT 1 FROM ys_setup WHERE id=1').get()) unlinkSync(join(dir,tokenfile));
    }
    clearUsedLink();
    return {
      env, clearUsedLink,
      close() { db.close(); },
      async snapshot(destination) {
        if (db.prepare('SELECT 1 FROM ys_setup WHERE id=1').get())
          throw Error('请先完成管理员激活再备份。');
        createPrivateDirectory(destination);
        const target = join(destination,filename);
        writeNew(target,'');
        await backup(db,target);
        const copy = connect(target);
        try {
          if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
            throw Error('备份完整性校验失败。');
          // Restoring a backup must never restore previously logged-in browsers.
          copy.exec('DELETE FROM ys_sessions; DELETE FROM ys_throttle;');
        } finally {
          copy.close();
        }
      }
    };
  } catch (err) {
    db.close();
    throw err;
  }
}
