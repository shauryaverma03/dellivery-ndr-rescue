import assert from 'node:assert/strict';
const root = new URL(process.argv[2]);
assert.equal(root.protocol,'https:');
const homepage = await fetch(root);
assert.ok(homepage.ok && (await homepage.text()).includes('Dellivery NDR Rescue'),'Public homepage unavailable');
console.log('Public homepage OK');
const key=process.env.EVAL_SMOKE_TMS_KEY;
const awb=process.env.EVAL_SMOKE_AWB;
assert.ok(key && awb,'Set EVAL_SMOKE_TMS_KEY and EVAL_SMOKE_AWB for a separate sandbox tenant');
async function post(path:string,body:object){
 const result=await fetch(new URL(path,root),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.ok(result.ok,path+' returned HTTP '+result.status);
 return result.json();
}
const first=await post('/api/eval/conversations',{awb,tms_api_key:key});
assert.ok(typeof first.conversation_id==='string'&&first.messages?.some((x:{text:string})=>typeof x.text==='string'));
console.log('Start conversation endpoint OK');
const turn=await post('/api/eval/conversations/'+encodeURIComponent(first.conversation_id)+'/messages',{text:'morning'});
assert.ok(turn.messages?.some((x:{text:string})=>typeof x.text==='string'));
console.log('Send message endpoint OK; no booking confirmation sent');
