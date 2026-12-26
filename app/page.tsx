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
  const [flow,setFlow]=useState<'address'|'reschedule'>('reschedule');
  const dialog=useRef<HTMLDialogElement>(null);
  const endpoint=(kind=flow)=>kind==='address'?'/api/demo?flow=address':'/api/demo';
  function launch(kind=flow){
    if(busy)return;
    if(kind!==flow||!chat){setChat(undefined);setDraft('');void request(endpoint(kind))}
    setFlow(kind);setMobileOpen(true);dialog.current?.showModal();
  }
  useEffect(()=>{
    const kind=new URLSearchParams(location.search).get('flow');
    if(kind==='address'||kind==='reschedule'){setFlow(kind);setMobileOpen(true);dialog.current?.showModal();void request(kind==='address'?'/api/demo?flow=address':'/api/demo')}
  },[request]);
  function send(text:string){if(chat)void request('/api/demo/'+chat.conversation_id+'/messages',text)}
  function closeChat(){dialog.current?.close()}
  useEffect(()=>{if(history.current)history.current.scrollTop=history.current.scrollHeight},[chat,mobileOpen]);
  const state=chat?.state||'',done=state==='done',review=state==='confirm'&&!editing;
  const slot=chat?.date&&chat.slot?formatDate(chat.date)+' · '+chat.slot:'';
  const addr=chat?.address;
  return <div className="home">
    <header className="mast"><span className="mark" aria-hidden="true">↗</span>Dellivery NDR Rescue</header>
    <main className="landing">
      <section className="hero"><div className="label">Delivery assistance</div><h1>Missed a delivery?<br/><em>Let’s try again.</em></h1>
        <p>Choose a new delivery time or help the courier find your door. Review the details in chat before your shipment is updated.</p>
        <button className="primary" disabled={busy} onClick={()=>launch()}>Open delivery assistant ↗</button></section>
      <section aria-labelledby="features"><h2 id="features">How we can help</h2><div className="features">
        <article><h3>Choose a delivery slot</h3><p>Pick an available day and a morning, afternoon or evening attempt.</p><button disabled={busy} onClick={()=>launch('reschedule')}>Reschedule delivery →</button></article>
        <article><h3>Correct your address</h3><p>Share your house number, landmark and pincode. We check whether the courier serves your area.</p><button disabled={busy} onClick={()=>launch('address')}>Update address →</button></article>
        <article><h3>Manage messages</h3><p>Type STOP in either chat to opt out of further messages and reminders.</p></article>
      </div></section>
    </main>
    <button className="launcher primary" ref={opener} disabled={busy&&!mobileOpen} aria-haspopup="dialog" aria-expanded={mobileOpen} onClick={()=>launch()}>Need help? Chat with us ↗</button>
    <dialog ref={dialog} className="assistant-popup" aria-label="Delivery assistance" onClose={()=>setMobileOpen(false)}>
      <section className="popup-inner">
        <header className="chat-head"><span className="desk-icon" aria-hidden="true">↗</span><div><h2>Delivery assistance</h2><small>{flow==='address'?'Correct your delivery address':'Reschedule your shipment'}</small></div>
          <button ref={closer} className="close" onClick={closeChat} aria-label="Close chat">×</button></header>
        <div className="history" ref={history} role="log" aria-label="Conversation">
          {chat?.messages.map((m,i)=><div key={i} className={'bubble '+m.role}><small>{m.role==='agent'?'Delivery desk':'You'}</small>{m.text}</div>)}
        </div>
        <div className="controls">
          {error&&<p role="alert">{error} {!chat&&<button onClick={()=>request(endpoint())}>Retry</button>}</p>}
          {busy&&<small role="status">Checking shipment…</small>}
          {chat&&!done&&state!=='opted_out'&&<>
            {addr?<div className="address-review">
              {state==='confirm'&&<div className="review"><small>Serviceable delivery address</small><strong>{addr.line1}<br/>Landmark: {addr.landmark}<br/>{addr.city} · {addr.pincode}</strong><button className="primary" disabled={busy} onClick={()=>send('confirm')}>Confirm address</button><p>To change a detail, send a correction below.</p></div>}
              {state==='pending'&&<button disabled={busy} onClick={()=>send('check')}>Check update status</button>}
            </div>:review?<div className="review"><small>Review delivery time</small><strong>{slot} (IST)</strong><button className="primary" disabled={busy} onClick={()=>send('confirm')}>Confirm delivery time</button><button disabled={busy} onClick={()=>setEditing(true)}>Change slot</button></div>:
            state==='pending'?<button disabled={busy} onClick={()=>send('check')}>Check booking status</button>:
            <><fieldset disabled={busy}><legend>Delivery day · IST</legend>{chat.dates.map(d=><button aria-pressed={d===chat.date} key={d} onClick={()=>send(d)}>{formatDate(d,true)}</button>)}</fieldset>
            <fieldset disabled={busy}><legend>Time of day</legend>{['morning','afternoon','evening'].map(s=><button aria-pressed={s===chat.slot} key={s} onClick={()=>send(s)}>{s}</button>)}</fieldset></>}
            <form onSubmit={e=>{e.preventDefault();if(draft.trim())send(draft.trim())}}><input aria-label="Your message" placeholder="Message the delivery desk…" value={draft} maxLength={500} onChange={e=>setDraft(e.target.value)}/><button className="primary" disabled={busy||!draft.trim()}>Send</button></form>
          </>}
          {state==='opted_out'&&<strong className="success">Delivery messages turned off</strong>}
          {done&&<strong className="success">✓ {addr?'Address updated':'Reschedule confirmed'}</strong>}
        </div>
      </section>
    </dialog>
  </div>
}
