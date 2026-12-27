import {start,view,message} from './flow';
type Context={params:Promise<{id:string}>};
function fail(e:unknown){return Response.json({error:e instanceof Error?e.message:'Request failed'},{status:400})}
export function begin(evaluation:boolean){return async(req:Request)=>{
 if(evaluation&&process.env.ENABLE_EVAL!=='true')return new Response(null,{status:404});
 try{const b=evaluation?await req.json():{};
 const demoShipments:Record<string,string|undefined>={address:process.env.ADDRESS_AWB,return:process.env.RETURN_AWB,prepaid:process.env.PREPAID_AWB,reschedule:process.env.DEMO_AWB};
 const demoFlow=new URL(req.url).searchParams.get('flow')||'reschedule';
 const id=await start(evaluation?b.awb:demoShipments[demoFlow],evaluation?b.tms_api_key:process.env.TMS_API_KEY);
 const data=await view(id);return Response.json(evaluation?{conversation_id:id,messages:data.state==='opted_out'?[]:data.messages.filter(m=>m.role==='agent').slice(0,1).map(m=>({text:m.text}))}:data);
 }catch(e){return fail(e)}
}}
export function turn(evaluation:boolean){return async(req:Request,ctx:Context)=>{
 if(evaluation&&process.env.ENABLE_EVAL!=='true')return new Response(null,{status:404});
 try{const {id}=await ctx.params;const b=await req.json();if(typeof b.text!=='string')throw new Error('Text required');
 const result=await message(id,b.text);return Response.json(evaluation?result:await view(id));
 }catch(e){return fail(e)}
}}
