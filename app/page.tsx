'use client';
import {useCallback,useEffect,useRef,useState} from 'react';

type Chat = {
  conversation_id:string; state:string; awb:string; date:string; slot:string;
  address?:{line1:string;landmark:string;city:string;pincode:string};
  dates:string[]; messages:{role:string; text:string}[];
};
function formatDate(value:string, short=false) {
  return new Intl.DateTimeFormat('en-IN',{weekday:short?'short':'long',day:'numeric',month:short?'short':'long',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
}
const states:Record<string,string>={collect:'Choose a slot',confirm:'Awaiting confirmation',pending:'Verifying booking',done:'Reschedule confirmed'};

export default function Page(){
  const [chat,setChat]=useState<Chat>(),[draft,setDraft]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[mobileOpen,setMobileOpen]=useState(false);
  const lock=useRef(false),history=useRef<HTMLDivElement>(null),opener=useRef<HTMLButtonElement>(null),closer=useRef<HTMLButtonElement>(null);
  const request=useCallback(async(path:string,text?:string)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Could not load this shipment.');
      setChat(result);setDraft('');setEditing(false);
    }catch(e){setError(e instanceof Error?e.message:'Please try again.')}
    finally{lock.current=false;setBusy(false)}
  },[]);
  const endpoint=()=>new URLSearchParams(location.search).get('flow')==='address'?'/api/demo?flow=address':'/api/demo';
  useEffect(()=>{void request(endpoint())},[request]);
  function send(text:string){if(chat)void request('/api/demo/'+chat.conversation_id+'/messages',text)}
  function closeChat(){setMobileOpen(false);requestAnimationFrame(()=>opener.current?.focus())}
  useEffect(()=>{if(mobileOpen)closer.current?.focus()},[mobileOpen]);
  useEffect(()=>{if(history.current)history.current.scrollTop=history.current.scrollHeight},[chat,mobileOpen]);
  const state=chat?.state||'',done=state==='done',review=state==='confirm'&&!editing;
  const slot=chat?.date&&chat.slot?formatDate(chat.date)+' · '+chat.slot:'';
  const addr=chat?.address;
  return <div className={mobileOpen?'shell chat-open':'shell'}>
    <header className="mast"><span className="mark" aria-hidden="true">↗</span>Dellivery NDR Rescue<nav aria-label="Demo shipment"><a href="/">Reschedule</a><a href="/?flow=address">Address correction</a></nav></header>
    <main>
      <section className="overview" aria-labelledby="title">
        <div className="label">Shipment overview</div>
        <h1 id="title">{addr?(done?'Your address is updated':'Correct your delivery address'):done?'Your delivery is rescheduled':state==='pending'?'Verifying your delivery time':'Choose a new delivery time'}</h1>
        <p className="intro">{chat?.messages[0]?.text.split('. ')[0]||'Opening your shipment'}.</p>
        <div className="ticket">
          <div className="ticket-top"><div className="label">Shipment reference</div><div className="awb">{chat?.awb||'Loading…'}</div><div className="postmark" aria-hidden="true">↗</div></div>
          <div className="ticket-bottom"><div><div className="label">Shipment status</div><strong>{addr?({collect:'Collecting address',confirm:'Awaiting confirmation',pending:'Verifying update',done:'Address updated'}[state]||'Loading'):states[state]||'Loading'}</strong></div><div className="barcode" aria-hidden="true"/></div>
        </div>
        <h2>Shipment timeline</h2>
        <ol className="steps">
          <li className={chat?'active':''}>Delivery attempt recorded</li>
          <li className={(addr?state!=='collect':slot)?'active':''}>{addr?'Serviceable address reviewed':'Delivery time proposed'}{slot&&<small>{slot} (IST)</small>}</li>
          <li className={done?'active':''}>{addr?(state==='pending'?'Verifying address update':'Address update confirmed'):state==='pending'?'Waiting for booking verification':'Re-attempt confirmed'}</li>
        </ol>
        <button className="mobile-launch primary" ref={opener} onClick={()=>setMobileOpen(true)}>Chat about this delivery ↗</button>
      </section>
      <section className="chat" aria-label="Delivery assistance" onKeyDown={e=>{if(mobileOpen&&e.key==='Escape')closeChat()}}>
        <header className="chat-head"><span className="desk-icon" aria-hidden="true">↗</span><div><h2>Delivery assistance</h2><small>{addr?'Correct your delivery address':'Reschedule your shipment'}</small></div>
          <button ref={closer} className="close" onClick={closeChat} aria-label="Close chat">×</button></header>
        <div className="history" ref={history} role="log" aria-label="Conversation">
          {chat?.messages.map((m,i)=><div key={i} className={'bubble '+m.role}><small>{m.role==='agent'?'Delivery desk':'You'}</small>{m.text}</div>)}
        </div>
        <div className="controls">
          {error&&<p role="alert">{error} {!chat&&<button onClick={()=>request(endpoint())}>Retry</button>}</p>}
          {busy&&<small role="status">Checking shipment…</small>}
          {chat&&!done&&<>
            {addr?<div className="address-review">
              {state==='confirm'&&<div className="review"><small>Serviceable delivery address</small><strong>{addr.line1}<br/>Landmark: {addr.landmark}<br/>{addr.city} · {addr.pincode}</strong><button className="primary" disabled={busy} onClick={()=>send('confirm')}>Confirm address</button><p>To change a detail, send a correction below.</p></div>}
              {state==='pending'&&<button disabled={busy} onClick={()=>send('check')}>Check update status</button>}
            </div>:review?<div className="review"><small>Review delivery time</small><strong>{slot} (IST)</strong><button className="primary" disabled={busy} onClick={()=>send('confirm')}>Confirm delivery time</button><button disabled={busy} onClick={()=>setEditing(true)}>Change slot</button></div>:
            state==='pending'?<button disabled={busy} onClick={()=>send('check')}>Check booking status</button>:
            <><fieldset disabled={busy}><legend>Delivery day · IST</legend>{chat.dates.map(d=><button aria-pressed={d===chat.date} key={d} onClick={()=>send(d)}>{formatDate(d,true)}</button>)}</fieldset>
            <fieldset disabled={busy}><legend>Time of day</legend>{['morning','afternoon','evening'].map(s=><button aria-pressed={s===chat.slot} key={s} onClick={()=>send(s)}>{s}</button>)}</fieldset></>}
            <form onSubmit={e=>{e.preventDefault();if(draft.trim())send(draft.trim())}}><input aria-label="Your message" placeholder="Message the delivery desk…" value={draft} maxLength={500} onChange={e=>setDraft(e.target.value)}/><button className="primary" disabled={busy||!draft.trim()}>Send</button></form>
          </>}
          {done&&<strong className="success">✓ {addr?'Address updated':'Reschedule confirmed'}</strong>}
        </div>
      </section>
    </main>
  </div>
}
