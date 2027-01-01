import React,{useState,useEffect,useRef} from "react"
import {Dices,ArrowUpRight,ArrowLeft,ArrowRight,Users,Clock3,Copy,Share2,Eye,EyeOff,Crown,Volume2,ChevronRight,Plus,Check,BookOpen,DoorOpen} from 'lucide-react'
import s from './_index.module.css'
const titles=['Secret Agent','Imposter','Mafia'], colors=['#ffca48','#ff8269','#b7a0fa'],ink='#16171a'
function Art({i}:{i:number}){
return <svg aria-hidden viewBox="0 0 300 220" fill={ink}>
<circle cx="154" cy="117" r="96" fill="#fff9d5" opacity=".44"/>
{i===0?<><g stroke={ink} fill="none" opacity=".42"><circle cx="144" cy="115" r="106"/><circle cx="144" cy="115" r="79"/><path d="M144 0v220M0 115h300"/></g>
<g transform="rotate(-9 150 100)"><path d="M82 85L98 29Q103 21 130 31L179 22Q194 18 198 34L216 85ZM34 87Q148 75 265 89L228 98H67Z"/><path d="M90 69L210 65L214 77L86 80Z" fill={colors[i]}/><path d="M98 96h108l-10 42-45 48-48-48Z"/><path fill={colors[i]} d="M99 102l49 12 56-12-15 20-22 2-17-8-12 8-26-2Z"/><path d="M0 229l76-58-19-48 65 28 28 48 31-48 69-29-21 48 71 36v58H0Z"/><path fill={colors[i]} d="M70 170l72 47-47-46 19 4-47-38 29 35ZM233 173l-74 44 48-46-19 4 48-38-28 35Z"/></g><path d="M257 40h31m-15-15v30M35 147h20m-10-10v20" stroke={ink} strokeWidth="3"/></>:i===1?<><g transform="rotate(13 153 116)"><path d="M57 167Q57 41 154 41T251 167L253 250H49Z"/><path fill={colors[i]} d="M70 113q32-22 84 6 52-28 84-6l-15 49q-36 22-69-7-34 29-69 7Z"/><path d="M94 126l46 14q-32 23-46-14m122 0-47 14q32 23 47-14"/><path stroke={colors[i]} strokeWidth="4" d="M134 181q28 18 53-7" fill="none"/></g><path d="M28 77l6-20 6 20 18 6-18 5-6 20-6-20-18-5ZM240 45l6-21 6 21 18 6-18 5-6 20-6-20-18-5Z"/></>:<><path opacity=".4" d="M0 220V96h24V74h18V41h6v33h14v55h34V99h39v121M211 220V96h13V43h13V16h4v27h15v84h15V75h29v145"/>
<path d="M24 230l26-48 54-27 9-23-20-46 12-51 30-14 42 3 28 21 1 23-16-5 6 35 15 20-13 4-1 22-9 10-23-1 12 12 41 16 49 49Z"/><path fill={colors[i]} d="M104 149l50 33 12 39-50-45ZM179 177l18 46-14-5-17-36ZM168 90l24 3-14 6Z"/><circle cx="135" cy="202" r="8" fill="#faf6eb"/><path d="M200 133l46-10" stroke={ink} strokeWidth="5"/><path d="M249 122Q281 94 261 64T286 8" stroke="#fff9d5" strokeWidth="5" fill="none"/></>}
</svg>}
function Logo(){return <div className={s.brand}><Dices size={32} strokeWidth={2.5}/> Party Games</div>}
function Home({open}:{open:(i:number)=>void}){return <>
<header><Logo/><button className={s.join} onClick={()=>open(-1)}>Join a party <ArrowUpRight size={18}/></button></header>
<div className={s.intro}><h1>Pick a game<span>.</span></h1><p>Host a party and invite friends with a link.</p></div>
<div className={s.deck}>{titles.map((t,i)=><button key={i} style={{background:colors[i]}} onClick={()=>open(i)}>
<div className={s.art}><Art i={i}/></div>
<div className={s.copy}><strong>{t}</strong>
<div className={s.meta}><Users size={15}/>{[5,3,6][i]}–25 <Clock3 size={15}/>{['10–25','3–15','15–45'][i]} min</div>
<p>{['Expose the agents before they pick you off.','Give a clue, spot the bluff and catch the odd one out.','Survive the night. Put the Mafia on trial.'][i]}</p></div>
<b><ArrowRight/></b></button>)}</div>
<footer>One phone per player <span>•</span> No accounts needed</footer></>}
import {QRCodeSVG} from 'qrcode.react'
async function api(data:any){const res=await fetch('https://qwamevditxxxnlndyfih.supabase.co/functions/v1/party-games',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(16000)});const x=await res.json();if(x.error||!res.ok)throw Error(x.error||'Network problem');return x}
import {defaults, modes,categories,recommend,rules} from './server/gameRules'
const icons=['🦊','🐼','🐯','🦁','🐙','🐸','🐺','🐧']
const info:any={Agent:'Blend in without the word. If accused, guess it. Choose a target with your team after each round.',Mole:'Feed agents subtle clues. You win with them, but the vote alone exposes you.',Civilian:'Look for hidden players. Share your suspicions in person.',Detective:'Use your private check to learn someone’s allegiance.',Doctor:'Protect one person each night. You can save yourself, but cannot repeat a target.',Mafia:'Choose a victim with your team. Win when Mafia equal or outnumber the town.',Imposter:'Bluff your way through the clues. Avoid the vote.',Twin:'Your twin is on your side.',Jester:'Get accused twice to win independently.',Player:'Your word may be the decoy. Listen for differences.'}
function Config({d,send}:any){
 const {g,o,ps}=d
 const change=(key:string,val:any)=>send('settings',{g,o:{...o,[key]:val}})
 function sel(key:string,label:string,values:any[],desc=''){
 return <label className={s.field}>{label}<select value={o[key]} onChange={e=>change(key,typeof o[key]==='number'?Number(e.target.value):e.target.value)}>{values.map(x=><option key={x} value={x}>{x||'Auto · '+recommend(g,ps.length)}</option>)}</select>{desc&&<small>{desc}</small>}</label>}
 function toggle(k:string,t:string,desc=''){return <label className={s.between}><span>{t}{desc&&<small>{desc}</small>}</span><input type="checkbox" checked={!!o[k]} onChange={e=>change(k,e.target.checked)}/></label>}
 return <div className={s.stack}>
 <div className={s.tabs}>{titles.map((x,i)=><button key={i} aria-pressed={g===i} onClick={()=>send('settings',{g:i,o:{...defaults,chat:i!==1}})}>{x}</button>)}</div>
 <p className={s.soft}>{rules(g,o)}</p>
 {g===1&&sel('mode','How to play',modes)}
 {sel('count',['Agents','Imposters','Mafia members'][g],[0,1,2,3,4,5,6,7,8,9,10])}
 {g===0&&<>{sel('mole','Mole',['None','Assigned','Recruitable'],o.mole==='Recruitable'?'Once per game, recruit a regular civilian instead of eliminating someone. The vote alone exposes the Mole.':o.mole==='Assigned'?'The Mole knows the word and the agents. Being accused exposes them.':'')}{o.mole==='Assigned'&&toggle('aware','Agents know the Mole')}{o.mole!=='None'&&toggle('secret','Keep Mole mode secret from guests')}</>}
 {g!==2&&<>{sel('category','Word category',categories)}{o.category==='Custom'&&<Draft name="Word list" key={o.custom} initial={o.custom} limit={2000} hint="Comma-separated words. Use pairs for Decoy, e.g. lake/sea, cat/dog" save={(v:string)=>change('custom',v)}/>}</>}
 {g===1&&o.mode==='Double Bluff'&&sel('rounds','Rounds',[3,5,7])}
 {g===1&&o.mode==='Classic'&&toggle('last','Final guess')}
 {g!==1&&sel('night','Night length (seconds)',[30,45,60,90,120])}
 {g===2&&<>{sel('theme','Narration setting',['Ski lodge','Chicago','Cruise ship','New England'])}{toggle('ai','AI scene setting','Optional on host playback. Uses the shared Anthropic API. No names or wills sent.')}{toggle('trial','Defense and majority verdict','Off uses a single plurality vote.')}{toggle('reveal','Reveal roles on elimination')}</>}
 <details><summary>Advanced options</summary><div className={s.stack}>
 {toggle('mystery','Random hidden team size','From one up to the selected count. The app keeps the total secret.')}
 {g!==2&&sel('format','Clue format',['One word','Act it out','Sound effects','One sentence','Drawing','Random'])}
 {o.mode!=='Decoy'&&toggle('chat',g===1?'Imposters know each other':'Private team chat at night')}
 {g!==2&&<>{o.mode!=='Decoy'&&<>{toggle('hint','Give hidden players the category')}{toggle('detective','Detective','One private investigation per game.')}{toggle('twins','Twins','Two civilians know each other.')}{o.mode==='Double Bluff'&&toggle('jester','Jester','Win personally by being accused twice. Best in Double Bluff.')}{toggle('lovers','Lovers','Two players share their fate if eliminated.')}</>}
 {toggle('judge','Judge','A public player settles ties, even after elimination.')}{toggle('mime','Mime','One random player must act out a clue each round.')}{toggle('ghost','Ghost vote','Eliminated civilians share one vote. No secret words.')}</>}
 </div></details></div>
}
function Draft({name,initial,limit,hint,save}:any){
 const [v,set]=useState(initial||'')
 return <div className={s.stack}><label className={s.field}>{name}<textarea maxLength={limit} value={v} placeholder={hint} onChange={e=>set(e.target.value)}/></label>
 <button className={s.btn} disabled={v===(initial||'')} onClick={()=>save(v)}>{v===(initial||'')?(v?'Saved':'Nothing saved'):'Save '+name.toLowerCase()}</button></div>
}
function Invite({code}:any){
 const url=location.origin+location.pathname+'?room='+code
 const [done,mark]=useState('')
 const msg='Join my Party Games room '+code+(url?' '+url:'')
 return <div className={s.panel}><div className={s.between}><div><small>ROOM CODE</small><h2>{code}</h2></div>{url&&<QRCodeSVG value={url} size={94} marginSize={3}/>}</div>
 <div className={s.row}><button className={s.main} onClick={async()=>{try{if(navigator.share)await navigator.share({text:msg});else{await navigator.clipboard.writeText(msg);mark('Invite copied')}}catch{mark('Copy the room code above.')}}}><Share2 size={18}/> Invite friends</button>
 <button className={s.btn} onClick={async()=>{try{await navigator.clipboard.writeText(msg);mark('Copied')}catch{mark('Copy the room code above.')}}}><Copy size={18}/> Copy</button></div>
 {done&&<small>{done}</small>}</div>
}
function Narrate({d,auth}:any){
 let {phase,round,o,message,won}=d
 const [line,set]=useState(''),[busy,wait]=useState(false)
 const intro=phase==='Briefing'?'The Mafia are among you. Everyone, check your role.':phase==='Morning'?'Day '+round+' begins.':phase==='Results'?'The game is over.':'The town has voted.'
 const places:any={'Ski lodge':'At the ski lodge, a log snaps in the fireplace.','New England':'Fog rolls into the harbor.','Chicago':'A train rattles over the streets of Chicago.','Cruise ship':'The captain switches on the intercom.'}
 const speech=(line||places[o.theme])+' '+intro+' '+message+(won?' '+won+' win.':'')
 useEffect(()=>()=>window.speechSynthesis?.cancel(),[])
 return <div className={s.stack}>
 {line&&<p>{line}</p>}
 {o.ai&&!line&&<button className={s.btn} disabled={busy} onClick={async()=>{wait(true);let a=await api({...auth,seq:d.seq,cmd:'voice'}).catch(()=>null);set(a?.line||'A hush falls over the room.');wait(false)}}>{busy?'Writing…':'Generate AI introduction'}</button>}
 {'speechSynthesis' in window&&<div className={s.row}><button className={s.btn} onClick={()=>{speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(speech))}}><Volume2 size={18}/> Read aloud</button><button className={s.btn} onClick={()=>speechSynthesis.cancel()}>Stop</button></div>}</div>
}
function Play({d,send,auth,host}:any){
 const {phase:f,me:m,ps,round,g,o,accused,first,options}=d
 const [show,reveal]=useState(false),[txt,set]=useState(''),[chat,say]=useState(''),[kind,choose]=useState('Pick')
 const [time,clock]=useState(0)
 useEffect(()=>{let hide=()=>reveal(false);document.addEventListener('visibilitychange',hide);window.addEventListener('blur',hide);return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('blur',hide)}},[])
 useEffect(()=>{if(!d.end)return;const start=Date.now(),total=d.end-d.now;clock(total);let t=setInterval(()=>clock(Math.max(0,total-(Date.now()-start))),250);return()=>clearInterval(t)},[d.now])
 const name=(id:string)=>ps.find((p:any)=>p.id===id)?.name
 const night=['Operation','Night'].includes(f)
 const next:any={Briefing:g===2?'Begin night':'Start clues',Clues:'Start voting',Morning:'Open discussion',Discussion:'Start voting',Defense:'Start verdict',Recap:g===2?'Begin next night':'Next round'}
 function list(ids:string[],cmd:string,sel?:string){return <div className={s.grid}>{ps.filter((p:any)=>ids.includes(p.id)).map((p:any)=><button className={s.btn} key={p.id} aria-pressed={sel===p.id} onClick={()=>{if(cmd!=='check'||confirm('Use your only investigation on '+p.name+'?'))send(cmd,{id:p.id,kind})}}>{icons[p.avatar]} {p.name}{sel===p.id&&<Check size={16}/>}</button>)}</div>}
 const privatePanel=!m.dead&&<><button className={s.btn} aria-expanded={show} onClick={()=>reveal(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}{show?'Conceal':'View private card'}</button>
 {show&&<div className={s.panel}><small>ONLY YOU · {name(m.id)}</small><h2>{m.role}</h2>{m.recruited&&<b>You were recruited. Help the agents.</b>}
 {m.word&&<h3>Word · {m.word}</h3>}{m.hint&&<p>Category · {m.hint}</p>}
 <p>{info[m.role]}</p>
 {m.role==='Jester'&&<p>Accusations · {m.hits} / 2</p>}
 {m.allies.length>0&&<p>Allies · {m.allies.join(', ')}</p>}
 {m.love&&<p>Linked to {name(m.love)}. If one goes out, both go out.</p>}
 {m.records?.map((t:string)=><b key={t}>{t}</b>)}
 {f==='Clues'&&m.role==='Detective'&&!m.records?.length&&<><b>Investigate once</b>{list(ps.filter((p:any)=>!p.dead&&p.id!==m.id).map((p:any)=>p.id),'check')}</>}
 </div>}</>
 if(f==='Results')return <div className={s.stack}><div className={s.panel}><small>FINAL RESULT</small><h2>{d.won} win</h2>{d.message&&<p>{d.message}</p>}{d.outcome.word&&<b>Word · {d.outcome.word} {d.outcome.other&&' / Decoy · '+d.outcome.other}</b>}
 {ps.map((p:any)=><div className={s.between} key={p.id}><span>{icons[p.avatar]} {p.name}</span><b>{p.role} {p.winner?'★':''}</b></div>)}
 {ps.some((p:any)=>p.stats)&&<><b>Accurate suspicions</b>{ps.filter((p:any)=>p.stats).map((p:any)=><div key={p.id}>{p.name} · {p.stats}</div>)}</>}
 {host&&g===2&&<Narrate d={d} auth={auth}/>}</div>
 {host&&<><button className={s.main} onClick={()=>send('again')}>Rematch</button><button className={s.btn} onClick={()=>send('lobby')}>Switch games / lobby</button></>}
 {d.outcome.history.map((t:string,i:number)=><p key={i}>{t}</p>)}</div>
 return <div className={s.stack}>
 <div className={s.between}><h2>{f==='Operation'?'Lights out':f==='Vote'&&d.runoff?'Runoff':f}</h2>{night&&<h3>{Math.ceil(time/1000)}s</h3>}</div>
 {m.dead&&<p className={s.soft}>You’re out. Watch quietly.{m.ghost?' You share one ghost vote.':''}</p>}
 {f==='Briefing'&&<p>{rules(g,o)} {g===1&&o.mode==='Double Bluff'?'Survive '+o.rounds+' rounds to win as an imposter. ':''}Check your card privately, then tell the host you’re ready.</p>}
 {f==='Clues'&&<><p><b>{name(first)}</b> starts. Go clockwise, one fresh clue each. Format · {d.format}. {d.mime&&name(d.mime)+' must mime instead.'}</p>{d.format==='Drawing'&&!m.dead&&<Sketch/>}</>}
 {['Briefing','Clues','Morning','Discussion','Recap','Answer'].includes(f)&&privatePanel}
 {f==='Morning'&&<p>Check your card for any new intelligence.</p>}
 {['Morning','Recap','Operation'].includes(f)&&d.message&&<div className={s.panel}>{d.message}</div>}
 {host&&g===2&&['Morning','Recap','Briefing'].includes(f)&&<Narrate d={d} auth={auth}/>}
 {night&&!m.dead&&<>
 <p className={s.soft}>Everyone acts at once. Open your private card to choose. Your last selection counts when time runs out.</p>{privatePanel}
 {show&&<>
 <b>{m.plans?'Select a target':g===2&&m.role==='Doctor'?'Protect someone':g===2&&m.role==='Detective'?'Investigate someone':'Record a private suspicion'}</b>
 {m.recruits.length>0&&<div className={s.tabs}>{['Pick','Recruit'].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>choose(k)}>{k==='Pick'?'Eliminate':'Recruit Mole'}</button>)}</div>}
 {list(kind==='Recruit'?m.recruits:m.choices,'target',m.action?.startsWith(kind+':')?m.action.split(':')[1]:'')}
 {m.plans&&<div className={s.panel}><b>Team choices</b><small>Most votes wins. Ties draw lots.</small>{m.plans.map(([n,v]:any)=><p key={n}>{n} · {v?(v.startsWith('Recruit')?'Recruit ':'Eliminate ')+name(v.split(':')[1]):'Deciding'}</p>)}
 {m.chat&&<><b>Private chat</b>{m.chat.slice(-6).map((t:string,i:number)=><small key={i}>{t}</small>)}<form className={s.row} onSubmit={e=>{e.preventDefault();if(chat.trim())send('chat',{value:chat});say('')}}><input value={chat} maxLength={160} placeholder="Message team" onChange={e=>say(e.target.value)}/><button className={s.btn}>Send</button></form></>}</div>}
 </>}
 {g===2&&<Draft name="Last will and testament" initial={m.will} limit={360} hint="Your exact words will be shared if you’re eliminated." save={(value:string)=>send('will',{value})}/>}
 </>}
 {f==='Discussion'&&<p>Discuss your suspicions in person. {o.trial?'Nominate one player to put on trial.':'The most votes eliminates a player.'}</p>}
 {f==='Defense'&&<p>Give <b>{name(accused)}</b> a chance to defend themselves before voting.</p>}
 {['Vote','Verdict','Tie break'].includes(f)&&<>
 {f==='Tie break'?<><p>{name(d.judge)} decides the tie.</p>{m.id===d.judge&&list(options,'vote')}</>:<>
 <p>{f==='Vote'?'Who do you suspect?':'Should '+name(accused)+' be eliminated? A majority of survivors must vote guilty.'}</p>
 {(!m.dead||m.ghost)&&(f==='Verdict'?<div className={s.tabs}>{['Guilty','Spare'].map(id=><button key={id} aria-pressed={m.vote===id} onClick={()=>send('vote',{id})}>{id}</button>)}</div>:list(options.filter((x:string)=>x!==m.id),'vote',m.vote))}
 <small>{d.submitted} votes received {m.vote&&' · Your vote is in'}</small>
 {host&&d.submitted>0&&<button className={s.btn} onClick={()=>confirm('Close voting now and count only submitted votes?')&&send('next')}>Close vote early</button>}
 </>}</>}
 {f==='Answer'&&<><p><b>{name(accused)}</b> must say the word aloud and enter it on their phone.</p>
 {m.id===accused&&<form className={s.stack} onSubmit={e=>{e.preventDefault();if(txt.trim()&&confirm('Lock in “'+txt.trim()+'”?'))send('answer',{value:txt})}}><input value={txt} autoComplete="off" maxLength={80} placeholder="Your answer" onChange={e=>set(e.target.value)}/><button className={s.main}>Lock in answer</button></form>}</>}
 {next[f]&&(host?<button className={s.main} onClick={()=>send('next')}>{next[f]} <ArrowRight size={19}/></button>:<small>Waiting for {ps[0].name} to advance.</small>)}
 </div>
}
function getToken(){let t=localStorage.getItem('pgKey');if(!t){t=crypto.randomUUID();localStorage.setItem('pgKey',t)}return t}
export default function Page(){
 const initial=new URLSearchParams(location.search).get('room')?.toUpperCase()||''
 const [screen,open]=useState(initial?-1:-2),[name,setName]=useState(localStorage.getItem('pgName')||''),[avatar,setAvatar]=useState(Number(localStorage.getItem('pgAvatar')||0)),[code,setCode]=useState(initial),[d,set]=useState<any>(null),[err,error]=useState(''),[busy,wait]=useState(false),[resume,save]=useState(localStorage.getItem('pgRoom')||'')
 const token=getToken(),lock=useRef(false),rev=useRef(0)
 const g=d?.g??screen,host=d&&d.me.id===d.ps[0].id,lobby=d?.phase==='Lobby',min=[5,3,6][g]
 const home=()=>{rev.current++;set(null);open(-2);history.replaceState({},'',location.pathname);error('')}
 const forget=()=>{localStorage.removeItem('pgRoom');save('');home()}
 async function send(cmd:string,extra:any={}){
 if(lock.current)return
 let poll=cmd==='sync'
 if(!poll){lock.current=true;wait(true);error('')}
 let v=++rev.current
 try{
 const result=await api({token,cmd,code:d?.code||code,seq:d?.seq,...extra})
 if(v!==rev.current)return
 if(cmd==='leave'){forget();return}
 if(cmd==='create'||cmd==='join'||result.seq!==d?.seq)window.scrollTo({top:0,behavior:'instant' as any})
 localStorage.setItem('pgRoom',result.code);save(result.code);set(result)
 if(poll)error(e=>e==='Reconnecting…'?'':e)
 }catch(e:any){
 if(v!==rev.current)return
 if(/Seat not found|expired/.test(e.message)){forget();error(e.message)}
 else error(poll?'Reconnecting…':e.message||'Try again.')
 }finally{if(!poll){wait(false);lock.current=false}}
 }
 useEffect(()=>{if(!d)return;let running=false
 const sync=async()=>{if(running||document.hidden)return;running=true;await send('sync');running=false}
 const t=setInterval(sync,lobby?2300:1500)
 document.addEventListener('visibilitychange',sync)
 return()=>{clearInterval(t);document.removeEventListener('visibilitychange',sync)}
 },[d?.code,d?.seq])
 const back=()=>{if(!d){home();return}if(confirm('Return to the home screen? Your seat stays reserved.'))home()}
 const inGame=d&&!lobby
 return <main className={s.app} style={{'--a':colors[g]||colors[0]} as any}>
 {err&&<button className={s.error} onClick={()=>error('')}>{err} ×</button>}
 {!d&&screen===-2?<>{resume&&<button className={s.resume} onClick={()=>send('resume',{code:resume})}>Rejoin {resume} →</button>}<Home open={open}/></>:<>
 <header><button className={s.row} onClick={back}><ArrowLeft size={20}/>{d?'Home':'Back'}</button><Logo/></header>
 <div className={s.inner} aria-busy={busy}>
 {!d?<form className={s.stack} onSubmit={e=>{e.preventDefault();localStorage.setItem('pgName',name);localStorage.setItem('pgAvatar',String(avatar));send(screen===-1?'join':'create',{name,avatar,g:screen,code})}}>
 {g>=0&&<div className={s.banner} style={{background:colors[g]}}><Art i={g}/></div>}
 <h2>{titles[g]||'Join a party'}</h2>
 {g>=0?<p className={s.soft}>{rules(g,defaults)}</p>:<label className={s.field}>Room code<input required maxLength={6} minLength={6} value={code} autoCapitalize="characters" placeholder="ABC123" onChange={e=>setCode(e.target.value.toUpperCase().trim())}/></label>}
 <label className={s.field}>Your name<input required maxLength={22} autoComplete="given-name" value={name} placeholder="Enter a display name" onChange={e=>setName(e.target.value)}/></label>
 <div className={s.faces}>{icons.map((ic,i)=><button key={i} type="button" aria-pressed={avatar===i} onClick={()=>setAvatar(i)}>{ic}</button>)}</div>
 <button className={s.main} disabled={busy}>{g<0?'Join party':'Create party'} <ArrowRight size={20}/></button>
 </form>:<div className={s.stack}>
 <div className={s.between}><b className={s.kicker}>{titles[g]} · {lobby?'Lobby':(g===2?'Day ':'Round ')+d.round}</b><small>{d.code}</small></div>
 {lobby?<><Invite code={d.code}/>{host?<Config d={d} send={send}/>:<p>{rules(g,d.o)} Waiting for {d.ps[0].name} to start.</p>}
 {host&&<button disabled={busy||d.ps.length<min} className={s.main} onClick={()=>send('start',{o:d.o})}>{d.ps.length<min?'Need '+(min-d.ps.length)+' more to start':'Start '+titles[g]}</button>}</>:<Play key={d.seq} d={d} auth={{token,code:d.code}} host={host} send={send}/>}
 <details open={lobby||undefined} key={String(lobby)}><summary>Players · {d.ps.filter((p:any)=>!p.dead).length} / {d.ps.length}</summary>
 {d.ps.map((p:any,i:number)=><div className={s.player} key={p.id}><span>{icons[p.avatar]} {p.name} {i===0&&<Crown size={15}/>} {d.me.id===p.id&&'(you)'} {d.judge===p.id&&'· Judge'} {p.dead&&'· Out '+(p.role||'')}</span><small>{p.wins}W / {p.played}</small>
 {i>0&&host&&<><button onClick={()=>confirm('Make '+p.name+' host?')&&send('transfer',{id:p.id})}>Host</button>{lobby&&<button onClick={()=>confirm('Remove '+p.name+'?')&&send('kick',{id:p.id})}>Remove</button>}</>}</div>)}</details>
 {inGame&&<><details><summary>Game history</summary>{d.log.length?d.log.map((t:string,i:number)=><p className={s.entry} key={i}>{t}</p>):<p>Nothing yet.</p>}</details><details><summary>How to play</summary><p>{rules(g,d.o)}</p>{g===1&&d.o.mode==='Double Bluff'&&<p>Survive {d.o.rounds} rounds as an imposter to win.</p>}<p>Vote privately. Ties go to the Judge if enabled, otherwise to a runoff and then a random draw.</p></details></>}
 {lobby&&!host&&<button className={s.btn} onClick={()=>send('leave')}>Leave party</button>}
 {host&&inGame&&d.phase!=='Results'&&<button className={s.soft} onClick={()=>confirm('End this game for everyone without scoring?')&&send('lobby')}>End game</button>}
 </div>}</div></>}
 </main>
}
function Sketch(){
 const ref=useRef<HTMLCanvasElement>(null)
 function draw(e:React.PointerEvent<HTMLCanvasElement>){
 const c=e.currentTarget,b=c.getBoundingClientRect(),ctx=c.getContext('2d')!,x=(e.clientX-b.left)*c.width/b.width,y=(e.clientY-b.top)*c.height/b.height
 if(e.type==='pointerdown'){c.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(x,y)}
 else if(c.hasPointerCapture(e.pointerId)){ctx.lineWidth=6;ctx.lineCap='round';ctx.lineTo(x,y);ctx.stroke()}
 }
 return <><small>Sketch your clue, then show your phone to the group.</small><canvas ref={ref} width={640} height={440} style={{width:'100%',background:'ivory',touchAction:'none',borderRadius:15}} onPointerDown={draw} onPointerMove={draw}/><button className={s.btn} onClick={()=>ref.current?.getContext('2d')?.clearRect(0,0,640,440)}>Clear sketch</button></>
}

import './base.css'
import {createRoot} from 'react-dom/client'
createRoot(document.getElementById('root')!).render(<Page/>)