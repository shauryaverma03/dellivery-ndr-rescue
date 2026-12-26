import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {valid,today,parse,offset} from '../lib/schedule.ts';
test('IST date rollover, Sunday and a changed slot',()=>{
 assert.equal(today(new Date('2026-12-25T19:00:00Z')),'2026-12-26');
 assert.equal(valid('2026-12-27','2026-12-26'),false);
 assert.equal(valid('2026-12-30','2026-12-26'),false);
 assert.deepEqual(parse('evening',{date:'2026-12-26',slot:'morning'}),{date:'2026-12-26',slot:'evening'});
});
test('only confirm writes; lost successful response reuses key; duplicate confirmation is harmless',async()=>{
 const cwd=process.cwd(), original=globalThis.fetch;
 process.chdir(mkdtempSync(join(tmpdir(),'rescue-test-')));
 try{
 const {start,message,view}=await import('../lib/flow.ts');
 const date=[0,1,2,3].map(n=>offset(today(),n)).find(d=>valid(d))!;
 const keys:string[]=[];
 globalThis.fetch=async(url,options)=>{
  if(String(url).includes('/ndr?'))return Response.json({data:[{awb:'demo',ndr_id:'ndr',reason_code:'CUSTOMER_NOT_REACHABLE'}]});
  if(options?.method==='POST'){
   keys.push(new Headers(options.headers).get('Idempotency-Key')!);
   if(keys.length===1)throw new Error('committed but response lost');
   return Response.json({ok:true});
  }
  return Response.json({next_attempt:{date,slot:'evening'}});
 };
 const id=await start('demo','test');
 await message(id,date+' morning');await message(id,'evening');assert.equal(keys.length,0);
 await message(id,'confirm');await message(id,'confirm');
 assert.equal(keys.length,2);assert.ok(keys[0]);assert.equal(keys[0],keys[1]);assert.equal(view(id).state,'done');
 }finally{globalThis.fetch=original;process.chdir(cwd)}
});

test('STOP blocks rescheduling, reminders and other chats for this tenant and recipient',async()=>{
 const original=globalThis.fetch;
 const {start,message,view,deliverReminder}=await import('../lib/flow.ts');
 const writes:string[]=[];
 globalThis.fetch=async(url,options)=>{
  if(options?.method==='POST'){writes.push(String(url));return Response.json({ok:true})}
  const awb=new URL(String(url)).searchParams.get('awb');
  return Response.json({data:[{awb,ndr_id:awb,reason_code:'CUSTOMER_NOT_REACHABLE',customer:{phone:'test-0000000000'}}]});
 };
 try{
  const id=await start('test-stop','stop-key');
  await message(id,'morning');
  assert.equal((await message(id,'STOP')).messages.length,1);
  const count=view(id).messages.length;
  for(const input of ['confirm','STOP','hello'])assert.deepEqual((await message(id,input)).messages,[]);
  assert.equal(deliverReminder(id),false);assert.equal(view(id).messages.length,count);
  const second=await start('test-stop-2','stop-key');
  assert.equal(view(second).state,'opted_out');assert.equal(view(second).messages.length,0);
  assert.equal(writes.length,1);assert.ok(writes[0].endsWith('/opt-out'));
 }finally{globalThis.fetch=original}
});
