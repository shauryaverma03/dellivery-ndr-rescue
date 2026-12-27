import {readFileSync} from 'node:fs';
import {interpret,detect,render} from '../lib/language.ts';
import {editAddress} from '../lib/address.ts';
import {parse} from '../lib/schedule.ts';
const counts:Record<string,number[]>={};
for(const line of readFileSync(process.argv[2],'utf8').trim().split('\n')){
 const x=JSON.parse(line),g=x.gold;
 if(x.language==='en'||!['opt_out','reattempt','address_update','rto','prepaid'].includes(g.action))continue;
 const turns=x.customer_turns.map(interpret),v=turns[0];let ok=true;
 if(g.action==='reattempt'){const p=parse(v,{date:'',slot:''},'2026-01-05');ok=p?.slot===g.slot&&p?.date===('2026-01-0'+(5+g.day_offset))}
 if(g.action==='address_update'){let a={line1:'',landmark:'',city:x.city,pincode:''};for(const t of turns.slice(0,-1))a=editAddress(a,t)||a;ok=a.line1===g.line1&&a.landmark===g.landmark&&a.pincode===g.pincode}
 if(g.action==='prepaid')ok=v==='pay online';
 if(g.action==='rto')ok=v==='request return';
 if(g.action==='opt_out')ok=v==='STOP';else ok=ok&&turns.at(-1)==='confirm';
 ok=ok&&detect(x.customer_turns[0],x.language)===x.language&&render('Which slot: morning, afternoon or evening?',x.language)!=='Which slot: morning, afternoon or evening?';
 const n=counts[x.language]??=[0,0];n[1]++;if(ok)n[0]++;else console.log('failed',x.conversation_id,g.action);
}
console.log(counts);if(Object.values(counts).some(([a,b])=>a!==b))process.exitCode=1;
