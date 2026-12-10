// Run: node tests/program-refresh.test.js
const fs=require('fs'),assert=require('assert');
const src=fs.readFileSync(__dirname+'/../prog.js','utf8');
const code=src.slice(src.indexOf('  let loadingProgram='),src.indexOf('  // The same fingerprint'));
let calls=0, redraw=0, active=false, resolveApi;
const W=()=>({api:()=>{calls++;return new Promise(r=>resolveApi=r);},render:()=>{},myPid:()=> 'p1',workoutVisible:()=>false});
const OV=[{sid:'session',live:true,redraw:()=>redraw++}];
const d={activeElement:null,addEventListener:()=>{}};
const env=new Function('W','OV','document', 'FL','var ACT,ROOT=null,LOADED=false,cacheReady=false,programRevision=0,QUEUE=[],TABLES=["Sessions"],S={},SHARED=[],HIST={},SESSION_STRAIN=null,THREADS={},HAS_AI=false,ME="";function hydrateProgramCache(){} function programReady(){return LOADED||cacheReady;} function persist(){} function applyOp(){}'+code+';return {load,refreshVisible,setActive:v=>ACT=v,get:()=>HIST};') (W,OV,d,()=>({sessions:true}));
(async()=>{
const a=env.load(),b=env.load();assert.strictEqual(a,b);assert.equal(calls,1);
resolveApi({prog:{me:'p1',tables:{Sessions:[]},history:{session:[{lines:[{t:'Plank'},{t:'Sit-up'}]}]}}});await a;
assert.equal(redraw,1);assert.equal(env.get().session[0].lines.length,2);
await env.load(false);assert.equal(calls,1);
env.setActive(true);env.refreshVisible();assert.equal(calls,1);
console.log('Program refresh regression tests passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
