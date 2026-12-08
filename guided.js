/* Continuous workout execution. Pure planning and clock functions; usable in browser and Node. */
(function(root){
  'use strict';
  const num=(n,d=0)=>Number.isFinite(+n)?+n:d;
  const positive=n=>Number.isFinite(+n)&&+n>0?+n:null;
  const limit=(n,d=1)=>Math.max(1,Math.min(360,Math.floor(positive(n)||d)));
  const sideName=(s)=>/\b(?:left|lt)\b/i.test(s)?'Left':/\b(?:right|rt)\b/i.test(s)?'Right':'';
  function cycle(c){
    const steps=c.steps||[], slots=steps.map(s=>s.slot).filter(s=>s!=null);
    if(slots.some(s=>typeof s==='number'))return Math.max(1,...slots.filter(s=>typeof s==='number'));
    if(slots.some(s=>s==='odd'||s==='even'))return 2;
    if(c.format==='intervals')return Math.max(1,steps.length);
    return 1;
  }
  function slotSteps(c,k){
    const steps=c.steps||[], slots=steps.filter(s=>s.slot!=null);
    if(!slots.length)return c.format==='intervals'&&steps.length>1?[steps[(k-1)%steps.length]]:steps;
    const n=cycle(c),hit=steps.filter(s=>s.slot===(k%2?'odd':'even')||(typeof s.slot==='number'&&s.slot===(k-1)%n+1));
    return hit.length?hit:steps.filter(s=>s.slot==null);
  }
  function single(st,opts){
    const s=st||{},name=s.name||opts.name||'Movement';
    const explicit=sideName(name), each=!!(s.side||s.sideEach||opts.sideEach);
    const timed=positive(opts.duration), isStretch=/stretch|mobility|hold/i.test(name)&&! /bilateral|both sides|child.s pose/i.test(name);
    const uni=!explicit&&(each||! /alternating|alternate|dead bug|mountain climber|walking lunges/i.test(name)&&(opts.unilateral&&opts.unilateral(s)||/\b(?:single|one|1)[ -]?(?:arm|leg)\b|\bside plank\b/i.test(name)||isStretch&&/hip flexor|hamstring|quad|calf|glute|piriformis|ankle|lat stretch/i.test(name)));
    const switchHalf=!!(s.switchHalf||/switch|change sides/i.test([s.desc].concat(s.notes||[]).join(' '))||isStretch&&uni);
    const reps=opts.reps!=null?String(opts.reps):s.reps!=null?String(s.reps):'';
    const make=(side,duration)=>({kind:'work',name,steps:[s],dur:duration,reps,side:side||'',set:opts.set,cell:opts.cell,round:opts.round,load:opts.load||null,desc:opts.desc||s.desc||'',target:s.amount&&s.amount.sec==null?s.amount.raw:'',notes:(opts.notes||[]).concat(s.notes||[]),countable:true,fixed:!!opts.fixed});
    if(explicit)return [make(explicit,timed)];
    if(each&&!timed)return [make('Right',null),make('Left',null)];
    if(timed&&each&&s.sideEach&&!opts.fixed)return [make('Right',timed),make('Left',timed)];
    if(timed&&(each||switchHalf)&&timed>=2){
      const half=Math.floor(timed/2);return [make('Right',half),make('Left',timed-half)];
    }
    return [make(uni?(opts.round%2===0?'Right':'Left'):'',timed)];
  }
  function compile(c,opts={}){
    const steps=c.steps||[],format=c.format,bonus=!!opts.bonus,segments=[];
    const rest=(d,cell,round,open=false,fixed=false)=>{if(open||positive(d))segments.push({kind:'rest',name:'Rest',dur:open?null:+d,steps:[],cell,round,countable:false,fixed});};
    let cells=1,cols=1,repeatable=false;
    const add=(st,o)=>segments.push(...single(st,Object.assign({unilateral:opts.unilateral},o)));
    const grouped=(name,ss,dur,cell,round,extra={})=>segments.push(Object.assign({kind:'work',name,steps:ss,dur:positive(dur),cell,round,countable:true,reps:'',side:''},extra));
    if(format==='straight'){
      const st=steps[0]||{name:c.title||'Movement'},sets=Array.isArray(st.sets)&&st.sets.length?st.sets:[{kind:'work',reps:st.reps,amount:st.amount,load:st.load}];
      cells=sets.length;
      sets.forEach((set,i)=>{
        const notes=[st.tempo||c.tempo?'Tempo '+(st.tempo||c.tempo):'',set.rpe?'RPE '+set.rpe:'',set.rir!=null?'RIR '+set.rir:'',set.cluster?'Clusters of '+set.cluster:'',set.drops?'Drop sets: '+set.drops.map(d=>d.reps+' @ '+(d.load&&d.load.raw||'')).join(' → '):'',st.alts?'Options: '+st.alts.join(' → '):''].filter(Boolean);
        const d=positive(set.amount&&set.amount.sec);
        add(st,{duration:d,reps:set.reps,set:i,cell:i,round:i,load:set.load||st.load,sideEach:set.side,notes});
        if(i<sets.length-1)rest(set.kind==='mini'?(set.rest||5):set.rest!=null?set.rest:c.rest!=null?c.rest:st.rest!=null?st.rest:d?0:opts.restDefault==null?90:opts.restDefault,i,i);
      });
    }else if(['circuit','superset','complex'].includes(format)){
      const n=bonus?1:limit(c.rounds), ss=steps.length?steps:[{name:c.title||'Circuit'}];
      cols=ss.length;cells=n*cols;repeatable=!bonus?limit(c.rounds)>1:true;
      for(let r=0;r<n;r++)ss.forEach((st,i)=>{
        const cell=r*cols+i, round=(opts.roundOffset||0)+r;
        if(st.parts&&st.parts.length)grouped(st.name||'Complex',st.parts,st.amount&&st.amount.sec,cell,round,{load:st.load||c.load,notes:st.notes||[]});
        else add(st,{duration:st.amount&&st.amount.sec,cell,round,load:st.load||c.load});
        if(i<cols-1&&st.rest!=null)rest(st.rest,cell,round);
        if(i===cols-1&&r<n-1)rest(c.rest,cell,round);
      });
    }else if(format==='emom'||format==='intervals'){
      cols=cycle(c);const n=bonus?cols:limit(c.rounds);cells=n;
      repeatable=!c.pyramid&&n>0&&(n%cols===0||bonus);
      for(let i=0;i<n;i++){
        const ss=slotSteps(c,i+1),round=(opts.roundOffset||0)+Math.floor(i/cols);
        const work=format==='emom'?{sec:c.every}:c.pyramid?(c.works||[])[i]:c.work;
        const d=positive(work&&work.sec);
        if(format==='emom'){
          const st=ss.length===1?ss[0]:null,oneSide=st&&positive(st.amount&&st.amount.sec),explicit=oneSide*(st&&st.sideEach?2:1);
          if(st&&explicit&&d&&explicit<d){
            add(st,{duration:explicit,cell:i,round,load:st.load||c.load,fixed:true});
            if(st.reps)segments.filter(x=>x.cell===i&&x.kind==='work').forEach(x=>x.earlyRest=true);
            rest(d-explicit,i,round,false,true);
          }else if(st){
            add(st,{duration:d,cell:i,round,load:st.load||c.load,fixed:true});
            // In an EMOM, finishing reps early means rest until the next fixed slot.
            if(st.reps)segments.filter(x=>x.cell===i&&x.kind==='work').forEach(x=>{if(x.dur!=null)x.earlyRest=true;});
          }else grouped(ss.length?'EMOM':'Unassigned EMOM slot',ss,d,i,round,{earlyRest:ss.some(x=>x.reps),grouped:true,fixed:true});
        }else{
          if(ss.length===1){add(ss[0],{duration:d,cell:i,round,load:ss[0].load||c.load,fixed:true});if(ss[0].reps&&d)segments.filter(x=>x.cell===i&&x.kind==='work').forEach(x=>x.earlyRest=true);}
          else grouped(c.title||'Interval',ss,d,i,round,{target:work&&work.raw||'',fixed:!!d,earlyRest:!!d&&ss.some(x=>x.reps),grouped:true});
          if(i<n-1)rest(c.restEqWork?d:c.rest,i,round,c.restOpen);
        }
        const last=segments.filter(x=>x.cell===i&&x.kind==='work').slice(-1)[0];
        if(last&&work&&work.sec==null&&work.raw)last.target=work.raw;
      }
    }else if(format==='steady'){
      const st=steps[0]||{name:c.title||'Steady'};
      add(st,{duration:c.amount&&c.amount.sec,cell:0,round:0,desc:c.target||'',load:st.load});
      if(c.amount&&c.amount.sec==null)segments[0].target=c.amount.raw||'';
    }else if(format==='deathby'){
      cells=60;for(let i=0;i<60;i++)grouped(c.title||'Death by',steps,60,i,i,{reps:String(i+1),earlyRest:true,deathby:true,fixed:true});
    }else if(format==='amrap'||format==='test'||format==='fortime'||format==='rft'||format==='ladder'){
      grouped(c.title||format,steps,c.dur||c.cap,0,0,{counter:format==='amrap'||format==='rft',roundGoal:format==='rft'?c.rounds:null,scheme:format==='ladder'?c.scheme:null,manualFinish:format!=='amrap',grouped:true});
    }else{
      grouped(c.title||'Workout',steps,null,0,0,{grouped:true,manualFinish:true});
    }
    if(!segments.length)grouped(c.title||'Workout',steps,null,0,0,{manualFinish:true});
    return {segments,cells,cols,repeatable,format};
  }
  // Bonus rounds are for repeatable resistance work, not preparatory or recovery phases.
  function bonusEligible(phase,card){
    const label=String(phase||'').toLowerCase().replace(/[-_]/g,' ');
    if(/\bwarm\s*up\b|\bcool\s*down\b|\bactivation\b|\bmobility\b|\bstretch(?:ing)?\b|\brecovery\b|\bprep(?:aration)?\b/.test(label))return false;
    if(/\bstrength\b|\bresistance\b|\bhypertrophy\b|\bweights?\b|\bpower\b/.test(label))return true;
    const steps=(card&&card.steps)||[];
    const strength=/\b(?:kettlebell|kb|dumbbell|db|barbell|deadlift|squat|lunge|press|pull[ -]?up|push[ -]?up|chin[ -]?up|swing|clean|snatch|thruster|dip|curl|sit[ -]?up|plank|suitcase|farmer|carry|triceps|leg raise|hip thrust|good morning)\b/i;
    return steps.some(s=>[s].concat(s.parts||[]).some(m=>{
      const n=String(m.name||'');
      return !/\bstretch\b|\bmobility\b|\browing machine\b|\bcal row\b|\brower\b/i.test(n)&&
        (strength.test(n)||/\b(?:lb|kg|bw|tm)\b/i.test(String(m.load&&m.load.raw||'')));
    }));
  }
  function elapsed(g,now){return Math.max(0,(g.pausedAt!=null?g.pausedAt:now)-g.at);}
  function position(g,now){
    const s=g.plan.segments[g.step];if(!s)return {done:true};
    const el=elapsed(g,now),d=s.dur==null?null:s.dur*1000;
    return {segment:s,elapsed:el,remaining:d==null?null:Math.max(0,d-el),expired:d!=null&&el>=d};
  }
  function begin(plan,now){return {plan,step:0,at:now,pausedAt:null,completed:[],early:false,counter:0};}
  function advance(g,now,reason='timer'){
    const p=position(g,now);if(p.done)return null;
    const s=p.segment;
    // Retain the deadline for early EMOM completion, but record the rep confirmation once.
    if(g.pausedAt!=null)return null;
    if(!g.early&&p.remaining>0&&((reason==='complete'&&s.earlyRest)||(reason==='skip'&&s.fixed))){
      g.early=true;g.earlyReason=reason;return {segment:s,reason,elapsed:p.elapsed,early:true};
    }
    if(g.early&&reason!=='timer')return null;
    if(reason==='timer'&&!p.expired)return null;
    if(g.pausedAt!=null&&reason==='timer')return null;
    const event={segment:s,reason:g.early?(g.earlyReason==='skip'?'skipped-timer':'confirmed-timer'):reason,elapsed:reason==='timer'&&s.dur!=null?s.dur*1000:p.elapsed,early:false,alreadyConfirmed:g.early};
    const nextAt=reason==='timer'&&s.dur!=null?g.at+s.dur*1000:now;
    const next=g.plan.segments[g.step+1];
    if(!next||next.cell!==s.cell){if(!g.completed.includes(s.cell))g.completed.push(s.cell);}
    g.step++;g.at=nextAt;g.pausedAt=null;g.early=false;g.earlyReason=null;
    return event;
  }
  function pause(g,now){if(g.pausedAt==null)g.pausedAt=now;else{g.at+=now-g.pausedAt;g.pausedAt=null;}}
  const api={compile,cycle,slotSteps,position,begin,advance,pause,bonusEligible};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WAGGuide=api;
})(typeof window!=='undefined'?window:this);
