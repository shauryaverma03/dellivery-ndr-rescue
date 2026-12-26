export type Address={line1:string;landmark:string;city:string;pincode:string};
export function addressPrompt(a:Address){
 if(!a.line1||!/[0-9]/.test(a.line1)||!/[a-z\u0900-\u0bff]/i.test(a.line1))return 'What is the corrected house or flat number and street or building name?';
 if(!a.landmark)return 'What nearby landmark will help the courier find you?';
 if(!a.city)return 'Which city is this address in?';
 if(!/^[1-9]\d{5}$/.test(a.pincode))return 'Please enter the six-digit delivery pincode.';
 return '';
}
export function editAddress(previous:Address,input:string):Address|null {
 const a={...previous};
 let text=input.trim().replace(/^(?:the |my )?address is wrong[.!,:]?\s*(?:it is\s*)?/i,'');
 const pin=text.match(/\b(?:pin(?:code)?\s*[:=-]?\s*)(\d+)\b/i)||
   text.match(/(?:^|[,\s])(\d{4,8})[.!\s]*$/);
 if(pin){a.pincode=pin[1];text=text.slice(0,pin.index).replace(/[,;\s]+$/,'').trim()}
 const city=text.match(/(?:^|[,;]\s*)city\s*:\s*([^,;]+)/i);
 if(city){a.city=city[1].trim();text=text.replace(city[0],'').trim()}
 const landmark=text.match(/(?:^|[,;\s]+)(?:near\s+|landmark\s*[:=-]\s*)(.+)$/i);
 if(landmark){a.landmark=landmark[1].trim();text=text.slice(0,landmark.index).replace(/[,;\s]+$/,'').trim()}
 if(text){
  if(/^(?:address|line1)\s*:/i.test(text)||/\d/.test(text))a.line1=text.replace(/^(?:address|line1)\s*:\s*/i,'');
  else if(!pin&&!city&&!landmark&&a.line1&&!a.landmark)a.landmark=text;
  else if(!pin&&!city&&!landmark&&a.landmark&&!a.city)a.city=text;
  else if(!pin&&!city&&!landmark)return null;
 }
 return a;
}
