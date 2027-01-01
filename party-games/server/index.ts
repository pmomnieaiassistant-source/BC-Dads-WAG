import postgres from "npm:postgres@3.4.7"
import {nanoid,customAlphabet} from "npm:nanoid@5"
import {z} from "npm:zod@3"
import {room,view,act,tick} from './gameEngine.ts'
export const schema=z.object({cmd:z.string().max(20),token:z.string().min(24).max(80),code:z.string().max(6).optional(),name:z.string().max(22).optional(),avatar:z.number().int().min(0).max(7).optional(),seq:z.number().optional(),g:z.number().optional(),id:z.string().max(32).optional(),value:z.string().max(400).optional(),kind:z.string().max(12).optional(),o:z.any().optional()})
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,idle_timeout:5})
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Cache-Control':'no-store'}
function send(data:any){return Response.json(data,{headers})}
const codegen=customAlphabet('ABCDEFGHJKMNPQRSTUVWXYZ23456789',6)
Deno.serve(async(req:Request)=>{
if(req.method==='OPTIONS')return new Response('ok',{headers})
 try{
 const raw=await req.text()
 if(raw.length>12000)return send({error:'Request too long.'})
 const parsed=schema.safeParse(JSON.parse(raw))
 if(!parsed.success)return send({error:'Check your name and room code.'})
 const x=parsed.data,code=x.cmd==='create'?codegen():x.code||''
 const name=x.name?.trim()
 const fresh=()=>({name:name!,avatar:x.avatar??0,wins:0,played:0,token:x.token,id:nanoid(10)})
 if(x.cmd==='create'){
 if(!name||![0,1,2].includes(x.g!))return send({error:'Choose a game and enter your name.'})
 const r=room(x.g!);r.ps.push(fresh())
await sql`delete from party_games.rooms where touched<now()-interval '24 hours'`
await sql`insert into party_games.rooms(code,state) values(${code},${JSON.stringify(r)})`
 return send({code,...view(r,r.ps[0])})
 }
const out:any=await sql.begin(async tr=>{
 const [row]=await tr`select state from party_games.rooms where code=${code} and touched>now()-interval '24 hours' for update`
  if(!row)return {error:'Room not found or expired.'}
 let r=JSON.parse(row.state)
 const locked=true
  let p=r.ps.find((q:any)=>q.token===x.token)
 if(!p&&x.cmd==='join'){
 if(r.phase!=='Lobby')return {error:'Game in progress. Join when the host returns to the lobby.'}
 if(!name||r.ps.some((q:any)=>q.name.toLowerCase()===name.toLowerCase()))return {error:'Pick a different name.'}
 if(r.ps.length>=25)return {error:'Party full.'}
 p=fresh();r.ps.push(p)
 }
 if(!p)return {error:'Seat not found. Join again.'}
 let advanced=locked&&tick(r)
 if(!advanced&&!['sync','join'].includes(x.cmd)){
 if(x.cmd==='voice'){
 if(p!==r.ps[0]||r.g!==2||!r.o.ai||r.voices[r.seq]||!['Morning','Briefing','Recap','Results'].includes(r.phase))return {error:'Narration unavailable.'}
 r.voices[r.seq]=true
 }else{try{act(r,p,x)}catch(e:any){return {error:e.message}}}
 }
 if(advanced||x.cmd!=='sync')await tr`update party_games.rooms set state=${JSON.stringify(r)},touched=now() where code=${code}`
  return {code,...view(r,p)}
 })
 if(x.cmd==='voice'&&out.o?.ai){
 try{
 const key=Deno.env.get('ANTHROPIC_API_KEY')
 if(!key)return send({line:''})
 const cap=await sql`insert into party_games.narration_usage as n(day,uses) values(current_date,1) on conflict(day) do update set uses=n.uses+1 where n.uses<50 returning uses`
 if(!cap.length)return send({line:''})
 const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':key,'anthropic-version':'2023-06-01','Content-Type':'application/json'},body:JSON.stringify({model:Deno.env.get('PARTY_MODEL')||'claude-haiku-5-5',max_tokens:100,messages:[{role:'user',content:'One witty atmospheric sentence under 20 words for a Mafia party game. No names, clues, actions or outcomes. Setting '+out.o.theme+' phase '+out.phase+' day '+out.round}]}),signal:AbortSignal.timeout(8500)})
 return send({line:(await res.json()).content?.[0]?.text||''})
 }catch{return send({line:''})}}
 return send(out)
 }catch{return send({error:'Room service unavailable. Please retry.'})}
})