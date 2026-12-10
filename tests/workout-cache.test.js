// node tests/workout-cache.test.js
const assert=require('assert'),fs=require('fs');
const src=fs.readFileSync(__dirname+'/../prog.js','utf8');
const hydrate=src.slice(src.indexOf('  let cacheReady='),src.indexOf('  const byId ='));
const load=src.slice(src.indexOf('  let loadingProgram='),src.indexOf('  // The same fingerprint'));
const tab=src.slice(src.indexOf('  function workoutTab()'),src.indexOf('  // The Me tab'));
function harness(snapshot,pid='p1'){
 let calls=0,redraws=0,resolveApi,now=1000000;
 const w={myPid:()=>pid,api:()=>{calls++;return new Promise(r=>resolveApi=r);},render:()=>redraws++,workoutVisible:()=>true};
 const body="let ACT=null,ROOT=null,LOADED=false,programRevision=0,QUEUE=[],TABLES=['Sessions'],S={Sessions:[]},SHARED=[],HIST={},SESSION_STRAIN=null,THREADS={},HAS_AI=false,ME='';const cached=snapshot,W=()=>w,FL=()=>({sessions:true}),OV=[],A={};function persist(){} function applyOp(o){S[o.t].push(o.row);} function feedCard(){return '';} function ic(){return '';} function library(){return S.Sessions.concat(SHARED).map(s=>({s,v:s.id}));} function workoutSessionCard(x){return x.s.name;} function toast(){} function startPicker(){} "+hydrate+load+tab+";return {load,workoutTab,programReady,refreshVisible,addQueued:o=>QUEUE.push(o),advance:n=>Date.now=()=>n};";
 const env=new Function('snapshot','w','document','Date',body)(snapshot,w,{activeElement:null,addEventListener(){}},{now:()=>now});
 return {env,calls:()=>calls,redraws:()=>redraws,resolve:x=>resolveApi(x),time:n=>now=n};
}
(async()=>{
 const good={me:'p1',tables:{Sessions:[{id:'s1',name:'Cached kettlebell'}]},shared:[{id:'s2',name:'Shared core'}]};
 const a=harness(good);const first=a.env.workoutTab();assert(first.includes('Cached kettlebell'));assert(first.includes('Shared core'));assert(!first.includes('Loading sessions'));assert.equal(a.calls(),1);
 assert(a.env.workoutTab().includes('Cached kettlebell'));assert.equal(a.calls(),1);
 const pending=a.env.load(false);a.resolve({prog:{me:'p1',tables:{Sessions:[{id:'s3',name:'Fresh strength'}]},shared:[]}});await pending;
 assert(a.env.workoutTab().includes('Fresh strength'));assert(!a.env.workoutTab().includes('Cached kettlebell'));assert.equal(a.calls(),1);
 a.time(1100000);a.env.refreshVisible();assert.equal(a.calls(),2);const next=a.env.load(false);a.resolve(null);await next;assert(a.env.workoutTab().includes('Fresh strength'));assert.equal(a.calls(),2);
 const b=harness({...good,me:'another'});const firstOther=b.env.workoutTab();assert(!firstOther.includes('Cached kettlebell'));assert(firstOther.includes('Loading sessions'));let bp=b.env.load(false);b.resolve(null);await bp;assert(b.env.workoutTab().includes('Could not load sessions'));assert.equal(b.calls(),1);
 const c=harness(null);assert(c.env.workoutTab().includes('Loading sessions'));let cp=c.env.load(false);c.resolve({prog:{me:'p1',tables:{Sessions:[]},shared:[]}});await cp;assert(c.env.workoutTab().includes('No sessions yet'));
 console.log('Workout cache checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
