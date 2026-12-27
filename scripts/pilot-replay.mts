import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mock} from 'node:test';
const rows=readFileSync(process.argv[2],'utf8').trim().split('\n').map(s=>JSON.parse(s));
process.chdir(mkdtempSync(join(tmpdir(),'rescue-pilot-')));
mock.timers.enable({apis:['Date'],now:new Date('2026-01-05T08:00:00Z')});
const {start,message,view}=await import('../lib/flow.ts');
const counts:Record<string,number>={};
for(const x of rows){
 const actions:Record<string,string>={reattempt:'reattempt',address_update:'address',rto:'rto',prepaid:'payment-mode',opt_out:'opt-out'};
 const action=actions[x.gold.action];if(!action||x.language==='en')continue;
 const writes:{path:string,body:Record<string,string>}[]=[];
 globalThis.fetch=async(url,o)=>{
  mock.timers.tick(10000);
  const path=new URL(String(url)).pathname;
  if(path.endsWith('/ndr'))return Response.json({data:[{awb:x.conversation_id,ndr_id:x.conversation_id,reason_code:x.reason_code,address:{city:x.city},customer:{preferred_language:x.language}}]});
  if(path.includes('/pincodes/'))return Response.json({serviceable:path.endsWith('/'+x.gold.pincode)});
  if(o?.method==='POST'){writes.push({path,body:JSON.parse(String(o.body))});return Response.json({ok:true})}
  const body=writes.at(-1)?.body;
  return Response.json({address:body,next_attempt:body,status:'RTO_CONFIRMED',payment_mode:'PREPAID_PENDING',timeline:[{event:'PAYMENT_LINK_SENT'}]});
 };
 const id=await start(x.conversation_id,x.conversation_id);
 for(const t of x.customer_turns){mock.timers.tick(20000);const r=await message(id,t);assert.ok(r.messages.length);assert.equal((await view(id)).messages.at(-1)?.text,r.messages[0].text)}
 assert.equal(writes.length,1,x.conversation_id);assert.ok(writes[0].path.endsWith('/'+action),x.conversation_id);
 if(action==='address')for(const k of ['landmark','line1','pincode'])assert.equal(writes[0].body[k],x.gold[k]);
 if(action==='reattempt'){assert.equal(writes[0].body.slot,x.gold.slot);assert.equal(writes[0].body.date,'2026-01-0'+(5+x.gold.day_offset))}
 counts[x.language]=(counts[x.language]||0)+1;
}
console.log('Passing workflow replays:',counts);
