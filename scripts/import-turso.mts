import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client/web';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const path = process.argv[2];
const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: authToken, APP_DATA_KEY } = process.env;
if (!path || !url || !authToken || !APP_DATA_KEY) throw new Error('Provide a snapshot path and private Turso credentials and app key.');
const key = Buffer.from(APP_DATA_KEY, 'base64');
assert.ok(key.length === 32 && timingSafeEqual(key, readFileSync(join(dirname(path), 'local.key'))), 'Use the snapshot’s original app key.');
const source = new DatabaseSync(path, {readOnly:true});
assert.equal(source.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
const cloud = createClient({url,authToken});
try {
 const tables = source.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
 const existing = await cloud.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
 if (existing.rows.length) throw new Error('Import requires an empty database. Existing data was left intact.');
 const dataset = tables.map(t => {
  const name = String(t.name);
  assert.match(name,/^[a-z_]+$/);
  const data = source.prepare('SELECT * FROM '+name+' ORDER BY rowid').all();
  return {name,sql:String(t.sql),data};
 });
 await cloud.batch(dataset.flatMap(({name,sql,data})=>[
  sql,
  ...data.map(row=>{
   const args=Object.values(row);
   return {sql:'INSERT INTO '+name+' VALUES ('+args.map(()=>'?').join(',')+')',args};
  })
 ]),'write');
 for(const {name,data} of dataset){
  const result=await cloud.execute('SELECT * FROM '+name+' ORDER BY rowid');
  const normalize=(records:object[])=>records.map(row=>Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b))));
  assert.ok(JSON.stringify(normalize(result.rows))===JSON.stringify(normalize(data)), 'Row verification failed for '+name);
  console.log(name+': '+data.length+' rows verified');
 }
} finally {
 cloud.close();
 source.close();
}
