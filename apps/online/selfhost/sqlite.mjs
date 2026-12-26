// Adapt the SQL and object interfaces used by the existing Worker to one SQLite file.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function connect(filename) {
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;');
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

export function schema(db) {
  db.exec(readFileSync(new URL('../drizzle/0000_online.sql', import.meta.url), 'utf8'));
  db.exec(`
    CREATE TABLE ys_objects (name TEXT PRIMARY KEY, body BLOB NOT NULL) STRICT;
    CREATE TABLE ys_instance (id INTEGER PRIMARY KEY CHECK(id=1), key_check TEXT NOT NULL) STRICT;
    PRAGMA user_version = 1;
  `);
}

export function database(db) {
  function prepare(query, params = []) {
    return {
      bind(...args) { return prepare(query, args); },
      first() { return db.prepare(query).get(...params) ?? null; },
      all() { return {results: db.prepare(query).all(...params)}; },
      run() { return db.prepare(query).run(...params); }
    };
  }
  return {
    prepare,
    batch(statements) { return transaction(db, () => statements.map(s => s.all())); },
    close() { db.close(); }
  };
}

export function objects(db) {
  const head = db.prepare('SELECT length(body) AS size FROM ys_objects WHERE name=?');
  const get = db.prepare('SELECT body FROM ys_objects WHERE name=?');
  const slice = db.prepare('SELECT substr(body,?,?) AS body FROM ys_objects WHERE name=?');
  const put = db.prepare('INSERT INTO ys_objects(name,body) VALUES (?,?)');
  return {
    head(name) { return head.get(name) ?? null; },
    put(name, data, options) {
      const bytes = Buffer.from(data);
      if (options?.sha256 && digest(bytes) !== options.sha256) throw Error('文件校验失败。');
      put.run(name, bytes);
      return {size:bytes.length};
    },
    get(name, options) {
      const range = options?.range;
      const row = range ? slice.get(range.offset + 1, range.length, name) : get.get(name);
      if (!row) return null;
      const {body} = row;
      return {
        body, size:body.byteLength,
        arrayBuffer:async () => body.slice().buffer,
        json:async () => JSON.parse(Buffer.from(body).toString('utf8'))
      };
    }
  };
}
