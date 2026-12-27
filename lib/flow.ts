import {detect,interpret,render,type Language} from './language.ts';
import {getRow,rows,run} from './database.ts';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes,randomUUID,createCipheriv,createDecipheriv,createHash,createHmac} from 'node:crypto';
import {today,valid,parse,offset} from './schedule.ts';
import {addressPrompt,editAddress,type Address} from './address.ts';
let localSecret:Buffer|undefined;
function encryptionKey(){
 if(process.env.TURSO_DATABASE_URL){
  const key=Buffer.from(process.env.APP_DATA_KEY||'','base64');
  if(key.length!==32)throw new Error('APP_DATA_KEY must contain the original 32-byte key');
  return key;
 }
 if(localSecret)return localSecret;
 localSecret=readLocalKey();
 return localSecret;
}
function readLocalKey(){
const dir='.data';
mkdirSync(dir,{recursive:true,mode:0o700});
const keyPath=dir+'/local.key';
try {writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600})} catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
return readFileSync(keyPath);
}
function seal(s:string){const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',encryptionKey(),iv);return Buffer.concat([iv,c.update(s,'utf8'),c.final(),c.getAuthTag()]).toString('base64')}
function open(s:string){const b=Buffer.from(s,'base64'),c=createDecipheriv('aes-256-gcm',encryptionKey(),b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString()}
type Chat={id:string,awb:string,credential:string,state:string,date:string,slot:string,action:string};
const get=async(id:string)=>(await getRow('SELECT * FROM chats WHERE id=?',id)) as Chat|undefined;
export async function mayContact(id:string){
 return Boolean(await get(id)) && !(await getRow(`SELECT 1 FROM stops WHERE id=? OR id IN
 (SELECT a.id FROM contacts a JOIN contacts b ON a.recipient=b.recipient WHERE b.id=?) LIMIT 1`,id,id));
}
const lang=async(id:string)=>((await getRow('SELECT lang FROM langs WHERE id=?',id))?.lang||'en') as Language;
async function msg(id:string,role:string,text:string){
 if(!await mayContact(id))return;
 if(role==='agent')text=text.startsWith('enc:')?'enc:'+seal(render(open(text.slice(4)),await lang(id))):render(text,await lang(id));
 (await run('INSERT INTO msgs(id,role,text) VALUES(?,?,?)',id,role,text));
}
// Used by reminder delivery; scheduling idle conversations is a later milestone.
export async function deliverReminder(id:string){
 const c=await get(id);
 if(!c||!['collect','confirm'].includes(c.state)||!await mayContact(id))return false;
 if(!(await run('INSERT OR IGNORE INTO sent_reminders VALUES(?)',id)).changes)return false;
 await msg(id,'agent','Do you still need help with this delivery?');
 return true;
}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
export async function tms(key:string,path:string,body?:object,action?:string){
 for(let i=0;i<5;i++){
  const now=Date.now();
  const row=(await getRow('INSERT INTO limits VALUES(?,?) ON CONFLICT(tenant) DO UPDATE SET next=max(next,?)+2100 RETURNING next',hash(key),now+2100,now));
  await wait(Math.max(0,Number(row!.next)-2100-now));
  let r:Response;
  try{r=await fetch('https://d2fx6o52qv8n2b.cloudfront.net'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(action?{'Idempotency-Key':action}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000),cache:'no-store'})}
  catch{await wait(300*2**i);continue}
  if(r.ok)return await r.json();
  if(r.status!==429 && r.status<500)throw new Error('TMS rejected request ('+r.status+')');
  await wait(Math.max(300*2**i+Math.random()*200,(Number(r.headers.get('Retry-After'))||0)*1000));
 }
 throw new Error('TMS temporarily unavailable');
}
export async function start(awb:string,key:string){
 if(!awb||!key||awb.length>100||key.length>500)throw new Error('Shipment and sandbox key required');
 const tenant=hash(key);
 const existing=(await getRow('SELECT id FROM chats WHERE tenant=? AND awb=?',tenant,awb));
 if(existing&&(await getRow('SELECT id FROM contacts WHERE id=?',existing.id)))return String(existing.id);
 const page=await tms(key,'/v1/ndr?status=open&awb='+encodeURIComponent(awb));
 const n=page.data?.find((v:{awb:string})=>v.awb===awb);
 if(existing){
  if(n)await trackContact(String(existing.id),tenant,n.customer?.phone,awb);
  return String(existing.id);
 }
 if(!n)throw new Error('Open NDR not found');
 if(!['CUSTOMER_NOT_REACHABLE','FUTURE_DELIVERY_REQUESTED','ADDRESS_ISSUE','CUSTOMER_REFUSED','COD_NOT_READY'].includes(n.reason_code))throw new Error('Select an address-issue, unreachable or future-delivery shipment');
 const id=randomUUID();
 const inserted=(await run("INSERT OR IGNORE INTO chats VALUES(?,?,?,?,?,'collect','','','')",id,tenant,n.ndr_id,awb,seal(key)));
 if(!inserted.changes)return String((await getRow('SELECT id FROM chats WHERE tenant=? AND ndr=?',tenant,n.ndr_id))!.id);
 (await run('INSERT OR REPLACE INTO langs VALUES(?,?)',id,['hi','ta','hinglish'].includes(n.customer?.preferred_language)?n.customer.preferred_language:'en'));
 await trackContact(id,tenant,n.customer?.phone,awb);
 if(n.reason_code==='COD_NOT_READY'){
  (await run("UPDATE chats SET state='prepaid_offer' WHERE id=?",id));
  await msg(id,'agent','The courier reported that cash was unavailable. Would you like to switch to online payment? You can also keep cash on delivery.');
  return id;
 }
 if(n.reason_code==='CUSTOMER_REFUSED'){
  (await run("UPDATE chats SET state='return_offer' WHERE id=?",id));
  await msg(id,'agent','The courier recorded a refusal. If you or someone in your household wants this parcel, choose “Keep shipment”. Otherwise, choose “Request return” and I’ll ask you to confirm.');
  return id;
 }
 if(n.reason_code==='ADDRESS_ISSUE'){
  const draft:Address={line1:'',landmark:'',pincode:'',city:n.address?.city||''};
  (await run('INSERT INTO addresses VALUES(?,?)',id,seal(JSON.stringify(draft))));
  await msg(id,'agent','The courier reported an address issue. Please share your corrected flat or house number and street, a nearby landmark, and your six-digit pincode.');
  return id;
 }
 await msg(id,'agent',(n.reason_code==='CUSTOMER_NOT_REACHABLE'?'We missed you on our delivery attempt.':'You requested another delivery attempt.')+' What day and slot work for you?');
 return id;
}
async function trackContact(id:string,tenant:string,phone:unknown,awb:string){
 const identity=String(phone||'').replace(/[^0-9]/g,'').slice(-10)||awb;
 const recipient=createHmac('sha256',encryptionKey()).update(tenant+':'+identity).digest('hex');
 (await run('INSERT OR IGNORE INTO contacts VALUES(?,?)',id,recipient));
}
export async function view(id:string){
 const c=await get(id);if(!c)throw new Error('Conversation not found');
 const row=(await getRow('SELECT draft FROM addresses WHERE id=?',id));
 const address=row?JSON.parse(open(String(row.draft))):undefined;
 const messages=(await rows('SELECT role,text FROM msgs WHERE id=? ORDER BY seq',id)).map(m=>({role:String(m.role),text:String(m.text).startsWith('enc:')?open(String(m.text).slice(4)):m.text}));
 return {address,conversation_id:id,state:await mayContact(id)?c.state:'opted_out',awb:c.awb,date:c.date,slot:c.slot,messages,dates:[0,1,2,3].map(n=>offset(today(),n)).filter(d=>valid(d))};
}
export async function message(id:string,text:string){
 const c=await get(id); if(!c)throw new Error('Conversation not found');
 if(!text.trim()||text.length>500)throw new Error('Use a short message');
 const language=detect(text,await lang(id));
 (await run('INSERT OR REPLACE INTO langs VALUES(?,?)',id,language));
 text=interpret(text);
 const silent={messages:[] as {text:string}[]};
 const stopped=/^(?:stop|unsubscribe|stop (?:messaging|contacting) me)[.!\s]*$/i.test(text.trim());
 if(stopped||!await mayContact(id)){
  const first=stopped&&await mayContact(id);
  if(first){
   await msg(id,'customer','STOP');
   (await run('INSERT INTO stops(id,operation) VALUES(?,?)',id,randomUUID()));
  }
  const stop=(await getRow('SELECT operation,synced FROM stops WHERE id=?',id));
  if(stop&&!stop.synced){
   await tms(open(c.credential),'/v1/shipments/'+encodeURIComponent(c.awb)+'/opt-out',{},String(stop.operation));
   const ack=render('You are opted out. You will receive no further delivery messages or reminders.',language);
   if((await run('UPDATE stops SET synced=1 WHERE id=? AND synced=0',id)).changes){
    (await run("INSERT INTO msgs(id,role,text) VALUES(?,'agent',?)",id,ack));
    return {messages:[{text:ack}]};
   }
  }
  return silent;
 }
 const result=await activeTurn(c,text);
 return await mayContact(id)?{messages:result.messages.map(m=>({text:render(m.text,language)}))}:silent;
}
async function activeTurn(c:Chat,text:string){
 const id=c.id;
 const normalized=text.trim().toLowerCase().replace(/[’]/g,"'").replace(/[.!]+$/,'');
 const requestingReturn=/^(request return|return (it|this parcel)|cancel (it|my order)|i (never ordered this|didn't order this)([.,] cancel it)?|i don't want it anymore,? return it)$/.test(normalized);
 if(c.state.startsWith('return_')||(requestingReturn&&['collect','confirm'].includes(c.state))){
  return returnTurn(c,normalized,requestingReturn);
 }
 const requestsPrepaid=/^(?:switch to prepaid|pay online|(?:i did not have cash[.] )?can i pay online(?: instead)?[?]?|send me a (?:upi|payment) link(?:, i will pay now)?)$/.test(normalized);
 if(c.state.startsWith('prepaid_')||(requestsPrepaid&&['collect','confirm'].includes(c.state))){
  return prepaidTurn(c,normalized,requestsPrepaid);
 }
 const addr=(await getRow('SELECT draft FROM addresses WHERE id=?',id));
 if(addr)return addressTurn(c,text,String(addr.draft));
 const reply=async(t:string)=>{await msg(id,'agent',t);return {messages:[{text:t}]}};
 if(c.state==='done')return {messages:[{text:'Your confirmed re-attempt is already scheduled for '+c.date+' '+c.slot+'.'}]};
 const confirm=/^(yes|confirm|yes[, ]+confirm|yes[, ]+correct)[.! ]*$/i.test(text.trim());
 const proposal=parse(text,c);
 // Store only recognized scheduling details. Free text may contain personal information.
 await msg(id,'customer',confirm?'Confirm':proposal?[proposal.date,proposal.slot].filter(Boolean).join(' '):'[Other message]');
 if(c.state==='pending'||(confirm&&c.state==='confirm')){
  if(c.state!=='pending'&&!valid(c.date)){(await run("UPDATE chats SET state='collect',date='' WHERE id=?",id));return reply('That date is no longer available. Please select another day.')}
  const action=c.state==='pending'?c.action:randomUUID();
  (await run("UPDATE chats SET state='pending',action=? WHERE id=?",action,id));
  const path='/v1/shipments/'+encodeURIComponent(c.awb),key=open(c.credential);
  try{
   await tms(key,path+'/reattempt',{date:c.date,slot:c.slot,note:'Customer confirmed via chat'},action);
   const shipment=await tms(key,path);
   if(shipment.next_attempt?.date!==c.date||shipment.next_attempt?.slot!==c.slot)throw new Error('Awaiting verification');
  }catch{return reply('Your booking is pending verification. Send “check” to retry verification.')}
  if((await run("UPDATE chats SET state='done' WHERE id=? AND state='pending'",id)).changes)return reply('Confirmed. Your delivery re-attempt is scheduled for '+c.date+' in the '+c.slot+'.');
  return {messages:[{text:'Your re-attempt has already been confirmed.'}]};
 }
 if(!proposal)return reply('Please give a day and slot, for example “tomorrow afternoon”, or use the date buttons. To accept the current proposal, type “confirm”.');
 if(proposal.date&&!valid(proposal.date)){
  (await run("UPDATE chats SET state='collect',date='',slot=? WHERE id=?",proposal.slot,id));
  return reply('Please choose today or one of the next three days, excluding Sundays.');
 }
 const {date,slot}=proposal,ready=Boolean(date&&slot);
 (await run('UPDATE chats SET state=?,date=?,slot=? WHERE id=?',ready?'confirm':'collect',date,slot,id));
 return reply(ready?'Schedule delivery for '+date+' in the '+slot+'? Reply “confirm” or choose another slot.':date?'Which slot: morning, afternoon or evening?':'Which delivery date works for you?');
}

async function addressTurn(c:Chat,text:string,stored:string){
 const draft:Address=JSON.parse(open(stored));
 const key=open(c.credential),path='/v1/shipments/'+encodeURIComponent(c.awb);
 const reply=async(text:string)=>{await msg(c.id,'agent','enc:'+seal(text));return {messages:[{text}]}};
 if(c.state==='done')return {messages:[{text:'Your corrected address is already saved.'}]};
 await msg(c.id,'customer','enc:'+seal(text));
 const confirms=/^(?:yes|confirm(?: address)?|yes,? correct)[!. ]*$/i.test(text.trim());
 if(c.state==='pending'||(confirms&&c.state==='confirm')){
  const action=c.state==='pending'?c.action:randomUUID();
  (await run("UPDATE chats SET state='pending',action=? WHERE id=?",action,c.id));
  try{
   await tms(key,path+'/address',draft,action);
   const shipment=await tms(key,path);
   if(!Object.entries(draft).every(([field,value])=>shipment.address?.[field]===value))throw new Error('Verification pending');
  }catch{return reply('Your address update is pending verification. Send “check” to retry.')}
  (await run("UPDATE chats SET state='done' WHERE id=?",c.id));
  return reply('Your corrected delivery address has been verified in the transport system.');
 }
 if(confirms)return reply('Please complete and review the address before confirming.');
 const retry=/^(?:check|retry)$/i.test(text.trim());
 const next=retry?draft:editAddress(draft,text);
 if(!next){
  (await run("UPDATE chats SET state='collect' WHERE id=?",c.id));
  return reply('Please enter a house number and street, or label your change, for example “Landmark: library”. Send “check” to review the current details.');
 }
 const version=seal(JSON.stringify(next));
 (await run('UPDATE addresses SET draft=? WHERE id=?',version,c.id));
 (await run("UPDATE chats SET state='collect' WHERE id=?",c.id));
 const missing=addressPrompt(next);
 if(missing)return reply(missing);
 let pin;
 try{pin=await tms(key,'/v1/pincodes/'+next.pincode)}
 catch{return reply('The pincode check is temporarily unavailable. Your draft is saved. Send “check” to retry.')}
 const current=(await getRow('SELECT draft FROM addresses WHERE id=?',c.id));
 if(current?.draft!==version)return {messages:[{text:'The address changed during verification. Please review the latest details.'}]};
 if(pin.serviceable!==true)return reply('The courier cannot serve this pincode. Please provide a serviceable delivery address and pincode.');
 (await run("UPDATE chats SET state='confirm' WHERE id=?",c.id));
 return reply('Please confirm this corrected address:\n'+next.line1+'\nLandmark: '+next.landmark+'\n'+next.city+' · '+next.pincode+'\nReply “confirm” to update the shipment, or send a correction.');
}

async function returnTurn(c:Chat,input:string,requestingReturn:boolean){
 const reply=async(text:string)=>{await msg(c.id,'agent',text);return {messages:[{text}]}};
 if(c.state==='return_done')return {messages:[{text:'The shipment is already marked for return.'}]};
 const keep=/^(keep shipment|keep it|i want the parcel|no|do not return it|don't return it)$/.test(input);
 const confirm=/^(confirm return|confirm|yes|yes,? correct)$/.test(input);
 await msg(c.id,'customer',keep?'Keep shipment':requestingReturn?'Request return':confirm?'Confirm':'[Other message]');
 if(c.state!=='return_pending'&&keep){
  (await run("UPDATE chats SET state='collect',date='',slot='',action='' WHERE id=?",c.id));
  const address=(await getRow('SELECT id FROM addresses WHERE id=?',c.id));
  return reply('Your parcel is still active. '+(address?'Please review your address details again.':'What delivery day and slot work for you?'));
 }
 if(c.state==='return_pending'||(c.state==='return_review'&&confirm)){
  const action=c.state==='return_pending'?c.action:randomUUID();
  (await run("UPDATE chats SET state='return_pending',action=? WHERE id=?",action,c.id));
  const path='/v1/shipments/'+encodeURIComponent(c.awb);
  try{
   const key=open(c.credential);
   await tms(key,path+'/rto',{reason:'Customer confirmed return in chat'},action);
   const shipment=await tms(key,path);
   if(!/RTO|RETURN/i.test(shipment.status))throw new Error('Awaiting return verification');
  }catch{return reply('Your return request is awaiting verification. Send “check” to retry.')}
  (await run("UPDATE chats SET state='return_done' WHERE id=?",c.id));
  return reply('Thank you for confirming. The shipment is marked for return to the sender.');
 }
 if(requestingReturn){
  (await run("UPDATE chats SET state='return_review' WHERE id=?",c.id));
  return reply('Return this parcel to the sender? Choose “Confirm return” to proceed or “Keep shipment” to continue delivery.');
 }
 return reply(c.state==='return_review'?'Please choose “Confirm return” or “Keep shipment”.':'Would you like to keep this shipment or request a return?');
}

async function prepaidTurn(c:Chat,input:string,requested:boolean){
 const reply=async(text:string)=>{await msg(c.id,'agent',text);return {messages:[{text}]}};
 if(c.state==='prepaid_done')return {messages:[{text:'The payment link has already been sent for this shipment.'}]};
 const confirm=/^(?:confirm prepaid|confirm|yes|yes,? correct)$/.test(input);
 const decline=/^(?:no|no thanks|keep cod|keep cash on delivery|pay cash)$/.test(input);
 await msg(c.id,'customer',decline?'Keep COD':requested?'Pay online':confirm?'Confirm':'[Other message]');
 if(c.state==='prepaid_pending'||(c.state==='prepaid_review'&&confirm)){
  const operation=c.state==='prepaid_pending'?c.action:randomUUID();
  (await run("UPDATE chats SET state='prepaid_pending',action=? WHERE id=?",operation,c.id));
  const path='/v1/shipments/'+encodeURIComponent(c.awb), key=open(c.credential);
  try{
   await tms(key,path+'/payment-mode',{mode:'prepaid'},operation);
   const shipment=await tms(key,path);
   const linkSent=shipment.timeline?.some((entry:{event:string})=>entry.event==='PAYMENT_LINK_SENT');
   if(!linkSent||!['PREPAID_PENDING','PREPAID'].includes(String(shipment.payment_mode).toUpperCase()))throw new Error('Verification pending');
  }catch{return reply('The payment-mode change is awaiting verification. Send “check” to retry.')}
  (await run("UPDATE chats SET state='prepaid_done' WHERE id=?",c.id));
  return reply('The delivery system has sent your payment link. Use it to complete payment.');
 }
 if(decline){
  (await run("UPDATE chats SET state='collect',action='',date='',slot='' WHERE id=?",c.id));
  return reply('Cash on delivery is unchanged. You can request another attempt or ask to pay online later.');
 }
 if(requested||(c.state==='prepaid_offer'&&confirm)){
  (await run("UPDATE chats SET state='prepaid_review' WHERE id=?",c.id));
  return reply('Switch this shipment from cash on delivery to prepaid and have the delivery system send a payment link? Choose “Confirm prepaid” or “Keep COD”.');
 }
 return reply(c.state==='prepaid_review'?'Please confirm the switch to prepaid or choose “Keep COD”.':'Would you like to pay online or keep cash on delivery?');
}
