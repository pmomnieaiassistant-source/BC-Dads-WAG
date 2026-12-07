// Run: node tests/training-feed.test.js
const fs=require('fs'),assert=require('assert');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const program=read('apps-script/Program.gs');
const records=[{id:'s1',tbl:'Sessions',data:{text:'# Workout'}},{id:'w1',tbl:'Workouts',data:{status:'done',name:'Workout',sessionId:'s1',summary:[]}},{id:'w2',tbl:'Workouts',data:{status:'done',sessionId:'deleted'}},{id:'w3',tbl:'Workouts',data:{status:'active',sessionId:'s1'}}].map(r=>({...r,owner:'p1',data:JSON.stringify(r.data)}));
const map=new Function('readTable_','TAB','str_',program+';return progFeedMap_();')(()=>records,{PROG:'Program'},v=>String(v||''));
assert.equal(map.w1.sessionId,'s1');assert.equal(map.w2.sessionId,'');assert(!map.w3);
const html=read('index.html'),src=html.slice(html.indexOf('  function progHTML('),html.indexOf('  // Photos on workout posts:'));
const render=(p,access)=>new Function('S','ui','window','esc',src+';return progHTML;')({me:{sessions:access,prog:false}},{open:{}},{WAGProg:{}},String)({id:'w1',prog:p});
assert(render(map.w1,true).includes('Do this workout'));
assert(!render(map.w1,false).includes('Do this workout'));
assert(!render(map.w2,true).includes('Do this workout'));
assert(html.includes("it.progId || it.prog ? 'IN-APP TRAINING' : 'LOGGED'"));
assert(read('prog.js').includes('openFeedSession'));
assert(read('sw.js').includes("'guided.js'"));
console.log('Training feed replay tests passed');
