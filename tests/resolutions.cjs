// Run with node tests/resolutions.cjs from the repo root.
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const src=fs.readFileSync('apps-script/Code.gs','utf8');
new vm.Script(src);
const props=new Map(), alerts=[];
let today='2026-12-30';
const context={
  loadCtx_:()=>({today}),str_:String,
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  Utilities:{newBlob:s=>({getBytes:()=>Buffer.from(s)}),formatDate:()=>18},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
  pushQueue_:pid=>!!alerts.push(pid)
};
vm.createContext(context);
vm.runInContext(src.slice(src.indexOf('function dayNum_'),src.indexOf('function dowLabel_',src.indexOf('function dayNum_'))) +
  '\n'+src.slice(src.indexOf('function resolutionRead_')),context);
const call=(op,args={},pid='a')=>context.resolutionAPI_({pid},{op,...args});
const save=(op,args={})=>{
  const r=call('read');
  return call(op,{rev:r.tracker.rev,week:r.summary.week,...args});
};
assert.equal(call('read').summary.active,0);
assert.equal(call('read').summary.invite,true);
assert.equal(call('decline',{},'b').summary.status,'declined');
assert.equal(call('read',{},'b').summary.invite,false);
assert.equal(call('join',{},'b').summary.status,'declined');
assert.equal(call('add',{rev:1,week:'2026-12-27',lines:['Not authorized']},'b').ok,false);
assert.equal(call('join').summary.status,'joined');
assert.equal(call('read').summary.invite,false);
assert.equal(call('join').summary.rev,1);
assert.equal(call('decline').summary.status,'joined');
assert.equal(save('add',{lines:['Run','Read']}).summary.due,false);
assert.equal(call('read',{},'b').tracker.goals.length,0);
assert.equal(save('add',{lines:['run']}).ok,false);
today='2027-01-03';
assert.equal(call('read').summary.due,true);
const sync=()=>context.resolutionReminders_({today,people:[{pid:'a',active:true},{pid:'b',active:true}]});
sync();sync();assert.deepEqual(alerts,['a']);
const answer=(index,answer)=>save('answer',{index,answer});
assert.equal(answer(0,'N').summary.due,true);
assert.equal(answer(0,'Y').tracker.goals[0].log,'Y');
assert.equal(answer(1,'S').summary.due,false);
assert.equal(call('leave',{rev:0,week:today}).ok,false);
today='2027-01-17';
assert.equal(answer(0,'N').tracker.goals[0].log,'Y-N');
assert.equal(save('archive',{index:1}).summary.due,false);
assert.equal(save('leave').summary.active,0);
today='2027-01-24';sync();assert.equal(alerts.length,1);
assert.equal(call('read').summary.status,'left');
assert.equal(call('read').summary.invite,false);
assert.equal(call('join').summary.status,'left');
assert.equal(call('read').tracker.goals.length,0);
assert.equal(JSON.parse(props.get('resolution.a')).goals[0].log,'Y-N');
today='2028-01-01';
assert.equal(call('read',{},'c').summary.invite,false);
assert.equal(call('join',{},'c').ok,false);
console.log('Resolution checks passed');
