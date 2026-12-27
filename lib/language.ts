// Normalization is limited to delivery vocabulary; address values retain their script.
export type Language='en'|'hi'|'hinglish'|'ta';
export function detect(text:string,prior:Language):Language {
 if(/[\u0b80-\u0bff]/.test(text))return 'ta';
 if(/[\u0900-\u097f]/.test(text))return 'hi';
 if(/\b(kal|parso[n]?|aaj|subah|dopahar|shaam|haan|han|nahi|nahin|hai|karo|bhej|ghar|kya|chahiye|lunga|hoon|paas|kaun|batao|rakho|bhejna)\b/i.test(text))return 'hinglish';
 return prior;
}
export function interpret(raw:string):string {
 const t=raw.trim().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-2406)).replace(/[௦-௯]/g,c=>String(c.charCodeAt(0)-3046));
 const s=t.toLowerCase().replace(/[।.!?]+$/,'').trim();
 if(/^(stop bhejna band karo|(?:मैसेज|संदेश) (?:भेजना )?बंद करो|செய்தி அனுப்பாதீர்கள்|செய்திகளை நிறுத்துங்கள்)$/.test(s))return 'STOP';
 if(/^(हाँ|हां|जी हाँ|सही है|पुष्टि करें|ஆம்|ஆமாம்|சரி|உறுதிசெய்|haan|han|sahi hai)(?:[, ]+(?:सही है|சரி|sahi hai))?$/.test(s))return 'confirm';
 if(/^(नहीं|नही|नहीं चाहिए|வேண்டாம்|இல்லை|nahi|nahin)$/.test(s))return 'no';
 if(/^(पार्सल रख[ेंो]+|பார்சல் வேண்டும்|parcel rakho)$/.test(s))return 'Keep shipment';
 if(/^(नकद रखो|नकद भुगतान|ரொக்கமாக செலுத்துகிறேன்|cash rakho)$/.test(s))return 'Keep COD';
 if(/^(जाँचें|जांचें|சரிபார்க்கவும்|check karo)$/.test(s))return 'check';
 if(/(?:वापस ले जाइए|रद्द कीजिए|திருப்பி அனுப்புங்கள்|ரத்து செய்யுங்கள்|wapas le jao|cancel karo)$/.test(s))return 'request return';
 if(/(?:ऑनलाइन भुगतान कर सकता हूँ|ஆன்லைனில் செலுத்தலாமா|online pay kar sakta hoon kya|upi link bhej do, abhi pay karta hoon|online pay karna hai|ऑनलाइन भुगतान|ஆன்லைனில் செலுத்த வேண்டும்)$/.test(s))return 'pay online';
 const pin=t.match(/^(?:sorry|माफ़ कीजिए|மன்னிக்கவும்)[, ]+(\d{4,8})(?: hai| है)?[।.!]?$/i);
 if(pin)return pin[1];
 const address=t.replace(/^(?:address galat hai|ghar ka number missing tha|पता गलत है|முகவரி தவறு)[।.!,:]?\s*/i,'')
 .replace(/(?:पिन\s*कोड|பின்கோடு|அஞ்சல் குறியீடு)/gi,'pincode')
 .replace(/([^,;]+?)\s+(?:ke paas|के पास|அருகில்)(?=\s*[,;]|$)/gi,' near $1')
 .replace(/(?:landmark|लैंडमार्क|அடையாளம்)\s*[:：]?\s+/i,'landmark: ')
 .replace(/^(?:शहर|நகரம்)\s*:/,'city:').replace(/^(?:पता|முகவரி)\s*:/,'address:');
 if(address!==t)return address;
 // Strip familiar conversational framing, then require the entire remaining slot to parse.
 const schedule=s.replace(/^(?:main ghar pe nahi tha|sorry phone band tha|haan chahiye|हाँ चाहिए|माफ़ कीजिए, फ़ोन बंद था|ஆம் வேண்டும்|மன்னிக்கவும், போன் எடுக்கவில்லை)[।., ]+/i,'')
 .replace(/(?: theek hai| ko bhej do| mein aa jao bhaiya| में आ जाइए| को भेज दीजिए| वारுங்கள்| வாருங்கள்| அனுப்புங்கள்)$/,'')
 .replace(/नாளை/g,'நாளை').replace(/நாளை மறுநாள்|परसों|\bparson?\b/g,'day after tomorrow')
 .replace(/நாளை|कल|\bkal\b/g,'tomorrow').replace(/இன்று|आज|\baaj\b/g,'today')
 .replace(/காலை|सुबह|\bsubah\b/g,'morning').replace(/மதியம்|दोपहर|\bdo?pahar\b/g,'afternoon')
 .replace(/மாலை|शाम|\bshaam\b/g,'evening');
 if(/^(?:(?:day after tomorrow|tomorrow|today|\d{4}-\d\d-\d\d)\s*)?(?:morning|afternoon|evening)?$/.test(schedule)&&schedule)return schedule;
 return t;
}
type Trio=[string,string,string];
const lines:[RegExp,...Trio][]=[
 [/^We missed|^You requested another|^Please give a day|^Which delivery date|^What delivery day/, 'किस दिन और किस समय डिलीवरी चाहिए?', 'Delivery kis din aur kis time chahiye?', 'எந்த நாளில், எந்த நேரத்தில் டெலிவரி வேண்டும்?'],
 [/^Which slot/, 'सुबह, दोपहर या शाम?', 'Subah, dopahar ya shaam?', 'காலை, மதியம் அல்லது மாலை?'],
 [/^Please choose today|^That date/, 'आज से अगले तीन दिनों तक कोई दिन चुनें। रविवार को डिलीवरी नहीं होती।','Aaj se agle teen din tak koi din chunein. Sunday ko delivery nahi hoti.','இன்று முதல் அடுத்த மூன்று நாட்களுக்குள் ஒரு நாளைத் தேர்ந்தெடுக்கவும். ஞாயிறு கிடையாது.'],
 [/^The courier reported an address/, 'सही मकान नंबर, सड़क, पास की पहचान और छह अंकों का पिनकोड बताइए।','Sahi house number, street, landmark aur 6-digit pincode batayein.','சரியான வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம் மற்றும் ஆறு இலக்க பின்கோடைத் தெரிவிக்கவும்.'],
 [/^What is the corrected|^Please enter a house/, 'मकान नंबर और सड़क या इमारत का नाम बताइए।','House number aur street ya building ka naam batayein.','வீட்டு எண்ணையும் தெரு அல்லது கட்டிடத்தின் பெயரையும் சொல்லுங்கள்.'],
 [/^What nearby/, 'पास की कोई पहचान बताइए।','Paas ka landmark batayein.','அருகிலுள்ள அடையாளம் என்ன?'],
 [/^Which city/, 'शहर का नाम क्या है?','City ka naam kya hai?','நகரத்தின் பெயர் என்ன?'],
 [/^Please enter the six/, 'छह अंकों का पिनकोड भेजिए।','6-digit pincode bhejein.','ஆறு இலக்க பின்கோடை அனுப்பவும்.'],
 [/^The courier cannot serve/, 'इस पिनकोड में डिलीवरी उपलब्ध नहीं है। दूसरा पता और पिनकोड दें।','Is pincode par delivery nahi hoti. Doosra address aur pincode dein.','இந்த பின்கோடிற்கு டெலிவரி இல்லை. வேறு முகவரியையும் பின்கோடையும் தரவும்.'],
 [/^Your corrected|^Your address is already/, 'सही पता डिलीवरी सिस्टम में दर्ज है।','Sahi address delivery system mein save hai.','திருத்திய முகவரி டெலிவரி அமைப்பில் பதிவாகியுள்ளது.'],
 [/^The courier recorded|^Would you like to keep/, 'कूरियर ने पार्सल लेने से इनकार दर्ज किया है। पार्सल रखना है या वापस भेजना है?','Courier ne refusal record kiya hai. Parcel rakhna hai ya wapas bhejna hai?','பார்சலை ஏற்கவில்லை எனக் கூரியர் பதிவு செய்துள்ளார். பார்சல் வேண்டுமா அல்லது திருப்பி அனுப்ப வேண்டுமா?'],
 [/^Return this|^Please choose “Confirm return/, 'पार्सल भेजने वाले को वापस भेजें? पुष्टि के लिए “हाँ” या रखने के लिए “नहीं” लिखें।','Parcel sender ko wapas bhejein? Confirm karne ke liye haan, rakhne ke liye nahi likhein.','பார்சலை அனுப்பியவருக்குத் திருப்பி அனுப்பலாமா? உறுதிப்படுத்த “ஆம்”, வைத்துக்கொள்ள “இல்லை” என எழுதவும்.'],
 [/^Thank you for confirming|^The shipment is already marked/, 'पार्सल की वापसी दर्ज हो गई है।','Parcel ka return record ho gaya hai.','பார்சலைத் திருப்பி அனுப்பக் கோரிக்கை பதிவாகியுள்ளது.'],
 [/^Your parcel is still/, 'पार्सल की वापसी रद्द है। डिलीवरी की जानकारी बताइए।','Parcel active hai. Delivery ki details batayein.','பார்சல் திருப்பி அனுப்பப்படாது. டெலிவரி விவரங்களைத் தெரிவிக்கவும்.'],
 [/^The courier reported that cash|^Would you like to pay/, 'नकद उपलब्ध नहीं था। ऑनलाइन भुगतान करना चाहेंगे या नकद भुगतान रखना है?','Cash available nahi tha. Online pay karna hai ya COD rakhna hai?','ரொக்கம் இல்லை எனப் பதிவாகியுள்ளது. ஆன்லைனில் செலுத்த வேண்டுமா அல்லது ரொக்கமாகச் செலுத்த விரும்புகிறீர்களா?'],
 [/^Switch this|^Please confirm the switch/, 'ऑनलाइन भुगतान पर बदलें? डिलीवरी सिस्टम भुगतान लिंक भेजेगा। “हाँ” या “नहीं” लिखें।','Online payment par switch karein? Delivery system payment link bhejega. Haan ya nahi likhein.','ஆன்லைன் கட்டணத்திற்கு மாற்றலாமா? டெலிவரி அமைப்பு கட்டண இணைப்பை அனுப்பும். “ஆம்” அல்லது “இல்லை” என எழுதவும்.'],
 [/^The delivery system has sent|^The payment link has already/, 'डिलीवरी सिस्टम ने भुगतान लिंक भेज दिया है। भुगतान उस लिंक से पूरा करें।','Delivery system ne payment link bhej diya hai. Us link se payment karein.','டெலிவரி அமைப்பு கட்டண இணைப்பை அனுப்பியுள்ளது. அதன் மூலம் கட்டணத்தைச் செலுத்தவும்.'],
 [/^Cash on delivery/, 'नकद भुगतान का विकल्प बना रहेगा।','COD hi rahega.','ரொக்கமாகச் செலுத்தும் முறை தொடரும்.'],
 [/^You are opted out/, 'आपके अनुरोध पर संदेश बंद कर दिए हैं। आगे कोई संदेश या रिमाइंडर नहीं भेजेंगे।','Messages band kar diye hain. Ab koi message ya reminder nahi bhejenge.','உங்கள் கோரிக்கையின்படி செய்திகள் நிறுத்தப்பட்டன. இனி செய்திகளோ நினைவூட்டல்களோ அனுப்பப்படாது.'],
 [/^Do you still need/, 'क्या आपको डिलीवरी में अभी भी मदद चाहिए?','Delivery mein ab bhi madad chahiye?','டெலிவரிக்கு இன்னும் உதவி வேண்டுமா?'],
 [/pending verification|awaiting verification|temporarily unavailable/, 'जाँच अभी पूरी नहीं हुई है। दोबारा जाँचने के लिए “जाँचें” लिखें।','Verification abhi pending hai. Dobara check karne ke liye “check” likhein.','சரிபார்ப்பு இன்னும் முடியவில்லை. மீண்டும் முயல “சரிபார்க்கவும்” என எழுதவும்.'],
 [/^Please complete|^The address changed/, 'पुष्टि से पहले पूरा सही पता जाँचें।','Confirm karne se pehle poora address check karein.','உறுதிப்படுத்தும் முன் முழு முகவரியையும் சரிபார்க்கவும்.'],
 [/^Your re-attempt has already/, 'अगली डिलीवरी की पुष्टि हो चुकी है।','Delivery pehle hi confirm ho gayi hai.','அடுத்த டெலிவரி உறுதிப்படுத்தப்பட்டது.']
];
export function render(text:string,l:Language):string{
 if(l==='en')return text;
 const i=l==='hi'?0:l==='hinglish'?1:2;
 const date=text.match(/\d{4}-\d{2}-\d{2}/)?.[0];
 const slots:Record<string,Trio>={morning:['सुबह','subah','காலை'],afternoon:['दोपहर','dopahar','மதியம்'],evening:['शाम','shaam','மாலை']};
 const slot=text.match(/\b(morning|afternoon|evening)\b/)?.[0];
 if(date&&slot&&/^(Schedule delivery|Confirmed\.|Your confirmed re-attempt)/.test(text)){
 const when=date+' · '+slots[slot][i];
 return (text.startsWith('Schedule')?['इस समय डिलीवरी की पुष्टि करें?','Is time par delivery confirm karein?','இந்த நேரத்தில் டெலிவரியை உறுதிப்படுத்தலாமா?']:['डिलीवरी की पुष्टि हो गई है।','Delivery confirm ho gayi hai.','டெலிவரி உறுதிப்படுத்தப்பட்டது.'])[i]+' '+when;
 }
 if(text.startsWith('Please confirm this corrected address:')){
 const parts=text.split('\n');return [['सही पता जाँचें:','Sahi address check karein:','திருத்திய முகவரியைச் சரிபார்க்கவும்:'][i],...parts.slice(1,-1).map(v=>v.replace(/^Landmark:/,['पहचान:','Landmark:','அடையாளம்:'][i])),['पुष्टि के लिए “हाँ” लिखें या सुधार भेजें।','Confirm karne ke liye haan likhein ya correction bhejein.','உறுதிப்படுத்த “ஆம்” என எழுதவும் அல்லது திருத்தத்தை அனுப்பவும்.'][i]].join('\n');
 }
 const found=lines.find(([pattern])=>pattern.test(text));return found?String(found[1+i]):['कृपया डिलीवरी का विवरण दोबारा बताइए।','Delivery ki details dobara batayein.','டெலிவரி விவரங்களை மீண்டும் தெரிவிக்கவும்.'][i];
}
