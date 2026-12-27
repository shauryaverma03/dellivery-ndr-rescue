import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {createClient,type InValue} from '@libsql/client/web';
const schema=`CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,tenant TEXT,ndr TEXT,awb TEXT,credential TEXT,state TEXT,date TEXT,slot TEXT,action TEXT, UNIQUE(tenant,ndr));
CREATE TABLE IF NOT EXISTS msgs(seq INTEGER PRIMARY KEY,id TEXT,role TEXT,text TEXT);
CREATE TABLE IF NOT EXISTS addresses(id TEXT PRIMARY KEY,draft TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sent_reminders(id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS contacts(id TEXT PRIMARY KEY, recipient TEXT);
CREATE TABLE IF NOT EXISTS stops(id TEXT PRIMARY KEY, operation TEXT NOT NULL, synced INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS langs(id TEXT PRIMARY KEY, lang TEXT);
CREATE TABLE IF NOT EXISTS limits(tenant TEXT PRIMARY KEY,next INTEGER);`;
let local:DatabaseSync|undefined;
let remote:ReturnType<typeof createClient>|undefined;
let ready:Promise<unknown>|undefined;
function client(){
 const token=process.env.TURSO_AUTH_TOKEN;
 if(!token)throw new Error('TURSO_AUTH_TOKEN is required');
 remote??=createClient({url:process.env.TURSO_DATABASE_URL!,authToken:token});
 return remote;
}
async function execute(sql:string,args:InValue[],mode:'get'|'all'|'run'){
 if(process.env.TURSO_DATABASE_URL){
  const db=client();
  ready??=db.batch(schema.split(';').filter(q=>q.trim()),'write').catch(e=>{ready=undefined;throw e});
  await ready;
  const result=await db.execute({sql,args});
  return {rows:result.rows,changes:result.rowsAffected};
 }
 if(process.env.VERCEL)throw new Error('Configure Turso for this deployment');
 if(!local){
  mkdirSync('.data',{recursive:true,mode:0o700});
  local=new DatabaseSync('.data/rescue.sqlite');
  local.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+schema);
 }
 const stmt=local.prepare(sql);
 const values=args as Parameters<typeof stmt.run>;
 return mode==='run'?{rows:[],changes:Number(stmt.run(...values).changes)}:{rows:stmt.all(...values),changes:0};
}
export async function getRow(sql:string,...args:InValue[]){return (await execute(sql,args,'get')).rows[0]}
export async function rows(sql:string,...args:InValue[]){return (await execute(sql,args,'all')).rows}
export async function run(sql:string,...args:InValue[]){return execute(sql,args,'run')}
