import {defaults, recommend, categories, modes} from './gameRules.ts'
type P={id:string,name:string,token:string,avatar:number,wins:number,played:number,[k:string]:any}
type R={ps:P[],[k:string]:any}
const bank:any={
 Food:'Pizza/Burger,Taco/Burrito,Salad/Soup,Cheese/Butter,Sushi/Dumpling,Coffee/Tea,Popcorn/Pretzel,Chocolate/Caramel,Lemon/Lime,Toast/Bagel,Pancake/Waffle,Brownie/Cookie,Pasta/Rice,Donut/Muffin,Peach/Plum,Milkshake/Smoothie',
 Places:'Paris/Rome,Pool/Beach,Airport/Station,Zoo/Aquarium,Library/Bookstore,Museum/Gallery,Bakery/Cafe,School/College,Hotel/Cabin,Hawaii/Bahamas,Hospital/Pharmacy,Gym/Stadium,Desert/Island,Boston/Chicago,Kitchen/Dining room,Castle/Palace',
 Sports:'Skiing/Snowboarding,Baseball/Softball,Tennis/Pickleball,Golf/Croquet,Football/Rugby,Boxing/Wrestling,Surfing/Sailing,Running/Cycling,Swimming/Diving,Bowling/Billiards,Hockey/Lacrosse,Archery/Darts,Kayak/Canoe,Skating/Sledding,Basketball/Volleyball,Marathon/Triathlon',
 Everyday:'Fork/Spoon,Mirror/Window,Glasses/Goggles,Toaster/Oven,Fridge/Freezer,Train/Bus,Watch/Clock,Socks/Gloves,Truck/Van,Pencil/Pen,Drums/Guitar,Scissors/Knife,Pillow/Blanket,Soap/Shampoo,Desk/Table,Couch/Chair',
 Nature:'Volcano/Mountain,River/Lake,Ocean/Pond,Sun/Moon,Rain/Snow,Thunder/Lightning,Cloud/Fog,Cat/Dog,Shark/Dolphin,Lion/Tiger,Bee/Wasp,Penguin/Puffin,Frog/Toad,Forest/Jungle,Oak/Pine,Turtle/Snail'}
const pick=(a:any[])=>a[Math.floor(Math.random()*a.length)]
function mix(a:any[]){let b=a.slice();for(let i=b.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b}
function need(ok:any,msg='That action is no longer available.'){if(!ok)throw Error(msg)}
const alive=(r:R)=>r.ps.filter(p=>!p.dead),bad=(p:P)=>['Agent','Imposter','Mafia'].includes(p.role),team=(p:P)=>bad(p)||p.role==='Mole'
const find=(r:R,id:string)=>r.ps.find(p=>p.id===id)!
const say=(r:R,t:string)=>{r.log.unshift('R'+r.round+' · '+t)}
function phase(r:R,x:string,seconds=0){r.phase=x;r.seq++;r.end=seconds?Date.now()+seconds*1000:0;r.ps.forEach(p=>{delete p.vote;delete p.action})}
function clean(p:P){const {id,name,token,avatar,wins,played}=p;return {id,name,token,avatar,wins,played}}
export function room(g:number):R{return {ps:[],g,o:{...defaults,chat:g!==1},seq:0,phase:'Lobby',round:0,log:[],used:[],history:[],chat:[]}}
function setup(r:R,data:any){
 const o:any={...defaults}
 for(let k of Object.keys(o))if(typeof data[k]===typeof o[k])o[k]=data[k]
 need(['Random','One word','Act it out','Sound effects','One sentence','Drawing'].includes(o.format)&&modes.includes(o.mode)&&categories.includes(o.category)&&['None','Assigned','Recruitable'].includes(o.mole)&&[3,5,7].includes(o.rounds)&&[30,45,60,90,120].includes(o.night)&&['Ski lodge','Chicago','Cruise ship','New England'].includes(o.theme)&&Number.isInteger(o.count)&&o.count>=0&&o.count<=10&&o.custom.length<=2000,'Check your settings.')
 r.o=o
}
function start(r:R){
 let {g,o}=r,n=r.ps.length
 need(n>=[5,3,6][g],'Invite more players first.')
 let count=o.count||recommend(g,n)
 if(o.mystery)count=1+Math.floor(Math.random()*Math.min(Math.floor((n-1)/2),count))
 need(2*count<n,'Hidden players must be in the minority.')
 let deck=Array(count).fill(['Agent','Imposter','Mafia'][g])
 if(g===2)deck.push('Doctor','Detective')
 if(g===0&&o.mole==='Assigned')deck.push('Mole')
 if(g!==2){
 if(o.detective&&o.mode!=='Decoy')deck.push('Detective')
 if(o.twins&&o.mode!=='Decoy')deck.push('Twin','Twin')
 if(o.jester&&o.mode==='Double Bluff')deck.push('Jester')
 }
 need(deck.length+(g===0&&o.mole==='Recruitable'?1:0)<=n,'Too many special roles. Disable a role or add players.')
 Object.assign(r,{log:[],history:[],chat:[],round:1,recruited:false,won:'',message:'',judge:null,accused:null,scores:[],voices:{}})
 r.ps=r.ps.map(clean)
 let a=mix(r.ps)
 a.forEach((p,i)=>{p.role=deck[i]||'Civilian';p.records=[];p.will='';p.hits=0})
 if(g!==2&&o.judge)r.judge=pick(a).id
 if(g!==2&&o.lovers&&o.mode!=='Decoy'){let [p,q]=mix(a);p.love=q.id;q.love=p.id}
 if(g!==2)deal(r)
 phase(r,'Briefing')
}
function deal(r:R){
 const o=r.o
 if(!(r.round>1&&o.mode==='Elimination'&&r.g===1)){
 let pool:{cat:string,pair:string}[]=[]
 for(let cat of o.category==='Mixed'?Object.keys(bank):[o.category]){
 let words=cat==='Custom'?o.custom.split(/[,\n]/):bank[cat].split(',')
 for(let pair of words)if(pair.trim()&&pair.length<80)pool.push({cat,pair:pair.trim()})
 }
 if(o.mode==='Decoy')pool=pool.filter(x=>x.pair.split('/').every(y=>y.trim())&&x.pair.includes('/'))
 need(pool.length,'Enter words, or word pairs like ski/skate for Decoy.')
 let fresh=pool.filter(x=>!r.used.includes(x.pair))
 if(!fresh.length){r.used=r.used.slice(-1);fresh=pool.filter(x=>!r.used.includes(x.pair))}
 let {pair,cat}=pick(fresh.length?fresh:pool)
 r.used.push(pair);r.used=r.used.slice(-100)
 let words=pair.split('/').map((x:string)=>x.trim()).filter(Boolean)
 need(words.length,'Enter a valid word.')
 if(o.mode==='Decoy'&&Math.random()<.5)words.reverse()
 r.word=words[0];r.other=words[1]||'';r.cat=cat
 }
 r.format=o.format==='Random'?pick(['One word','Act it out','Sound effects','One sentence','Drawing']):o.format
 let a=alive(r);r.first=pick(a.filter(p=>p.id!==r.first).length?a.filter(p=>p.id!==r.first):a).id;r.mime=o.mime&&r.format==='One word'?pick(a).id:null
}
function death(r:R,p:P){
 if(p.dead)return
 p.dead=true
 let t=p.name+' was eliminated'+(r.g!==2||r.o.reveal?' ('+p.role+')':'')+'.'
 if(r.g===2&&p.will)t+=' Last will of '+p.name+' — “'+p.will+'”'
 say(r,t);r.message+=' '+t
 if(p.love)death(r,find(r,p.love))
}
function win(r:R,evil:boolean){
 if(r.phase==='Results')return
 r.won=evil?['Secret Agents','Imposters','Mafia'][r.g]:r.g===2?'Town':'Civilians'
 for(let p of r.ps){p.played++;p.winner=p.role==='Jester'?p.hits>=2:team(p)===evil;if(p.winner)p.wins++}
 phase(r,'Results')
}
function check(r:R){
 let a=alive(r),n=a.filter(bad).length
 if(!n)win(r,false)
 else if(r.g===1&&r.o.mode==='Double Bluff'){if(r.round>=r.o.rounds)win(r,true)}
 else if(n*2>=a.length)win(r,true)
 return r.phase==='Results'
}
function after(r:R){if(!check(r))phase(r,r.g===0?'Operation':'Recap',r.g===0?r.o.night:0)}
function nominate(r:R,p:P){
 r.accused=p.id;p.hits++
 say(r,p.name+' was accused.')
 r.message=''
 if(r.g===2){
 if(r.o.trial)phase(r,'Defense')
 else{death(r,p);after(r)}
 }else if(r.g===1&&['Classic','Decoy','Elimination'].includes(r.o.mode)){
 if(r.o.mode==='Elimination'){death(r,p);after(r)}
 else if(r.o.mode==='Classic'&&bad(p)&&r.o.last)phase(r,'Answer')
 else win(r,!bad(p))
 }else if(p.role==='Mole'){death(r,p);after(r)}
 else phase(r,'Answer')
}
function ballot(r:R,ids?:string[]){
 r.options=ids||alive(r).map(p=>p.id);r.runoff=!!ids;phase(r,'Vote')
}
function tops(ids:string[]){let m=new Map<string,number>();ids.forEach(id=>m.set(id,(m.get(id)||0)+1));return [...m.keys()].filter(id=>m.get(id)===Math.max(...m.values()))}
function tally(r:R){
 let a=alive(r), votes=a.filter(p=>p.vote).map(p=>p.vote)
 let ghosts=r.o.ghost&&r.g!==2?r.ps.filter(p=>p.dead&&!team(p)&&p.vote):[]
 if(ghosts.length)votes.push(pick(tops(ghosts.map(p=>p.vote))))
 need(votes.length,'Wait for at least one vote.')
 let trial=r.phase==='Verdict'
 say(r,a.filter(p=>p.vote).map(p=>p.name+' → '+(trial?p.vote:find(r,p.vote).name)).join(', ')+(ghosts.length?' · Ghosts → '+find(r,votes.at(-1)).name:''))
 if(trial){
 let p=find(r,r.accused)
 if(votes.filter(v=>v==='Guilty').length>a.length/2)death(r,p)
 else{r.message=p.name+' was spared.';say(r,r.message)}
 after(r);return
 }
 let t=tops(votes)
 if(t.length>1&&r.judge){r.options=t;phase(r,'Tie break')}
 else if(t.length>1&&!r.runoff)ballot(r,t)
 else{if(t.length>1)say(r,'Runoff tied. Drawing lots.');nominate(r,find(r,pick(t)))}
}
function aware(r:R){return r.o.aware||r.recruited}
function targets(r:R,p:P,kind:string){
 return alive(r).filter(q=>{
 if(p.dead)return false
 if(bad(p))return kind==='Recruit'?q.role==='Civilian':!bad(q)&&!(q.role==='Mole'&&aware(r))
 if(p.role==='Doctor')return q.id!==p.last
 return p!==q
 })
}
function resolve(r:R){
 let a=alive(r),actions=a.filter(bad).map(p=>p.action).filter(Boolean)
 let vote=pick(tops(actions)),[k,id]=(vote||'').split(':'),q=find(r,id)
 let doc=a.find(p=>p.role==='Doctor'),det=a.find(p=>p.role==='Detective')
 r.message=''
 for(let p of a)if(p.suspect&&p.action){p.attempts=(p.attempts||0)+1;p.correct=(p.correct||0)+Number(bad(find(r,p.suspect)))}
 if(r.g===2){
 if(det?.action){let t=find(r,det.action.split(':')[1]);det.records.push('Night '+r.round+' · '+t.name+' — '+(bad(t)?'Mafia':'Town'))}
 if(doc)doc.last=doc.action?.split(':')[1]||''
 r.history.push('Night '+r.round+' · Mafia chose '+(q?.name||'nobody')+'. Doctor protected '+(find(r,doc?.last)?.name||'nobody')+'.')
 if(q&&doc?.last!==id)death(r,q)
 else{r.message='Everyone survived the night.';say(r,r.message)}
 if(!check(r))phase(r,'Morning')
 }else{
 if(k==='Recruit'&&q){q.role='Mole';q.recruited=true;r.recruited=true;r.history.push('Round '+r.round+' · '+q.name+' became the Mole.')}
 else if(q){r.history.push('Round '+r.round+' · Agents targeted '+q.name+'.');death(r,q)}
 if(!r.message){r.message='Nobody was eliminated.';say(r,r.message)}
 if(!check(r))phase(r,'Recap')
 }
}
export function tick(r:R){if(r.end&&r.end<=Date.now()){resolve(r);return true}return false}
function canChat(r:R,p:P){return r.o.chat&&!p.dead&&bad(p)&&['Night','Operation'].includes(r.phase)}
function canGhost(r:R,p:P){return r.o.ghost&&p.dead&&!team(p)&&r.g!==2&&r.phase==='Vote'}
function canRecruit(r:R,p:P){return r.phase==='Operation'&&bad(p)&&!p.dead&&r.o.mole==='Recruitable'&&!r.recruited}
export function act(r:R,p:P,x:any){
 let h=p===r.ps[0],f=r.phase,o=r.o,t=find(r,x.id),a=alive(r),val=String(x.value??'').trim()
 need(x.seq===r.seq,'The room has moved on. Refreshing…')
 if(x.cmd==='transfer'&&h&&t){r.ps=[t,...r.ps.filter(q=>q!==t)];return}
 if(x.cmd==='lobby'&&h){let next={...room(r.g),ps:r.ps.map(clean),o,used:r.used,seq:r.seq+1};for(let k of Object.keys(r))delete r[k];Object.assign(r,next);return}
 if(f==='Lobby'&&h){
 if(x.cmd==='settings'){need([0,1,2].includes(x.g));setup(r,x.o);r.g=x.g;return}
 if(x.cmd==='start'){setup(r,x.o);start(r);return}
 if(x.cmd==='kick'&&t&&p!==t){r.ps=r.ps.filter(q=>q!==t);return}
 }
 if(f==='Lobby'&&x.cmd==='leave'&&r.ps.length>1){r.ps=r.ps.filter(q=>q!==p);return}
 if(f==='Results'&&x.cmd==='again'&&h){start(r);return}
 if(x.cmd==='next'&&h){
 if(f==='Briefing'){phase(r,r.g===2?'Night':'Clues',r.g===2?o.night:0);return}
 if(f==='Morning'){phase(r,'Discussion');return}
 if(['Clues','Discussion'].includes(f)){ballot(r);return}
 if(f==='Defense'){phase(r,'Verdict');return}
 if(['Vote','Verdict'].includes(f)){tally(r);return}
 if(f==='Recap'){r.round++;r.message='';r.accused=null;if(r.g!==2)deal(r);phase(r,r.g===2?'Night':'Clues',r.g===2?o.night:0);return}
 }
 if(f==='Tie break'&&p.id===r.judge&&x.cmd==='vote'&&r.options.includes(x.id)){nominate(r,t);return}
 if(x.cmd==='vote'&&['Vote','Verdict'].includes(f)&&(!p.dead||canGhost(r,p))){
 need(f==='Vote'?r.options.includes(x.id)&&p!==t:['Guilty','Spare'].includes(x.id))
 p.vote=x.id
 if(a.every(q=>q.vote)&&!r.ps.some(q=>canGhost(r,q)&&!q.vote))tally(r)
 return
 }
 if(x.cmd==='answer'&&f==='Answer'&&(p.id===r.accused)){
 let q=find(r,r.accused);let normalize=(w:string)=>w.toLowerCase().normalize('NFKC').replace(/[\s.,'’!?-]/g,'')||w.trim()
 let yes=normalize(val)===normalize(r.word)&&!!val
 if(!bad(q))need(yes,'Check the spelling on your card and try again.')
 r.message=q.name+(yes?' stated the correct word.':' missed the word.')+' The word was '+r.word+'.';say(r,r.message)
 r.history.push('Round '+r.round+' · '+q.name+(bad(q)?' (hidden)':'')+' answered “'+val.slice(0,80)+'” for '+r.word+'.')
 if(o.mode==='Classic'&&r.g===1)win(r,yes)
 else{if(!yes)death(r,q);after(r)}
 return
 }
 need(!p.dead)
 if(f==='Clues'&&p.role==='Detective'&&!p.records.length&&x.cmd==='check'&&t&&t!==p&&!t.dead){p.records.push(t.name+' — '+(bad(t)?'Hidden player':'Not a hidden player'));return}
 if(f==='Night'&&x.cmd==='will'){p.will=val.slice(0,360);return}
 if(canChat(r,p)&&x.cmd==='chat'&&val){r.chat.push(p.name+' · '+val.slice(0,160));r.chat=r.chat.slice(-18);return}
 if(['Operation','Night'].includes(f)&&x.cmd==='target'&&t){
 let k=x.kind==='Recruit'?'Recruit':'Pick'
 need(k!=='Recruit'||canRecruit(r,p))
 need(targets(r,p,k).includes(t),'Choose another player.')
 p.action=k+':'+t.id
 if(!bad(p)&&!(r.g===2&&['Doctor','Detective'].includes(p.role)))p.suspect=t.id
 return
 }
 need(false)
}
export function view(r:R,p:P){
 p=find(r,p.id)||p
 let f=r.phase,over=f==='Results',o=r.o,night=['Night','Operation'].includes(f),live=f!=='Lobby',decoy=o.mode==='Decoy'&&r.g===1
 let allies=r.ps.filter(q=>q!==p&&((bad(q)&&((bad(p)&&(r.g!==1||o.chat)&&!decoy)||p.role==='Mole'))||(bad(p)&&aware(r)&&q.role==='Mole')||(p.role==='Twin'&&q.role==='Twin')))
 let word=!p.dead&&r.g!==2&&(['Briefing','Clues'].includes(f)||f==='Answer'&&r.accused===p.id)&&(!bad(p)||decoy)
 return {g:r.g,format:r.format,o:{...o,count:o.mystery&&(!live&&p!==r.ps[0]||live)?0:o.count,custom:!live&&r.ps[0]===p?o.custom:'',mole:o.secret&&(live||p!==r.ps[0])?'Hidden':o.mole},phase:f,seq:r.seq,round:r.round,end:r.end,now:Date.now(),first:r.first,mime:r.mime,judge:r.judge,accused:r.accused,log:r.log.slice(0,100),message:r.message,runoff:r.runoff,options:r.options,won:r.won,
 outcome:over?{history:r.history,word:r.g!==2?r.word:'',other:decoy?r.other:''}:null,
 ps:r.ps.map(q=>({name:q.name,id:q.id,avatar:q.avatar,wins:q.wins,played:q.played,dead:q.dead,winner:q.winner,stats:over&&q.attempts?q.correct+'/'+q.attempts:undefined,hits:over?q.hits:undefined,role:over||q.dead&&(r.g!==2||o.reveal)?q.role:undefined})),
 submitted:['Verdict','Vote'].includes(f)?r.ps.filter(q=>q.vote).length:0,
 me:{id:p.id,role:decoy&&!over?'Player':p.role,dead:p.dead,recruited:p.recruited,will:p.will,records:p.records,vote:p.vote,love:p.love,hits:p.hits,action:p.action,ghost:canGhost(r,p),word:word?(bad(p)?r.other:r.word):'',hint:bad(p)&&o.hint&&r.g!==2&&!decoy?r.cat:'',allies:allies.map(q=>q.name+' ('+q.role+')'),
 choices:night?targets(r,p,'Pick').map(q=>q.id):[],recruits:canRecruit(r,p)?targets(r,p,'Recruit').map(q=>q.id):[],
 plans:night&&bad(p)&&!p.dead?alive(r).filter(bad).map(q=>[q.name,q.action]):null,chat:canChat(r,p)?r.chat:null}}
}
