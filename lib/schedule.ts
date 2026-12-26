export function today(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' }).format(now);
}
export function offset(day:string, n:number) {
  const d = new Date(day+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function valid(date:string, base=today()) {
  return [0,1,2,3].some(n=>offset(base,n)===date) && new Date(date+'T12:00:00Z').getUTCDay()!==0;
}
export function parse(text:string, prior:{date:string,slot:string}, base=today()) {
  const s=text.toLowerCase().trim().replace(/[.!?]+$/,'');
  const match=s.match(/^(?:please |actually |make it |deliver |try |on )*(?:(day after tomorrow|tomorrow|today|\d{4}-\d{2}-\d{2})\s*)?(?:(?:in the |in |the )?(morning|afternoon|evening))?(?: please)?$/);
  if (!match || !(match[1]||match[2])) return null;
  const dates:Record<string,number>={'today':0,'tomorrow':1,'day after tomorrow':2};
  return {date:match[1]?(match[1] in dates?offset(base,dates[match[1]]):match[1]):prior.date,slot:match[2]||prior.slot};
}
