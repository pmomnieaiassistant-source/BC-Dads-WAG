// BC Dads WAG: workout programs, ported from the MH Lift app.
// Sessions (one designed workout, in the session text format read by parser.js), Blocks (a reusable week), a Planner,
// and the guided workout runner (sets with a rest timer, rounds, and full-screen timers for EMOM, intervals, AMRAP...).
// Everything here is drawn in its own overlays (scoped by the .pg class in prog.css) and uses its own click handlers
// (data-pa / data-pv), so it never touches the rest of the app. index.html gives it window.WAG (api, toast, render, logWorkout).
// Shown only to people allowed by Settings > program_who (S.me.prog from the server).
(function () {
  'use strict';
  const W = () => window.WAG;

  // ---------- small helpers ----------
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const today = () => ymd(new Date());
  const dow = s => (pd(s).getDay() + 6) % 7;
  const mondayOf = s => addDays(s, -dow(s));
  const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], DFULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const fmtD = s => pd(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const fmtMD = s => pd(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const fmtNum = s => { const d = pd(s); return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`; };
  const relDay = s => s === today() ? 'Today' : s === addDays(today(), -1) ? 'Yesterday' : s === addDays(today(), 1) ? 'Tomorrow' : fmtD(s);
  const mmss = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('pg_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pg_' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('pg_' + k); } catch (e) {} }
  };
  const toast = m => W().toast(m);

  const ICONS = {
    note: '<path d="M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8M16 3l5 5-8 8-5 1 1-5z"/>', flag: '<path d="M5 21V4m0 1c6-5 9 4 15 0v11c-6 4-9-5-15 0"/>', trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    chev: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>', pause: '<path d="M7.5 5v14M16.5 5v14"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'
  };
  const ic = (n, s = 22, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;
  const stars = (n, act) => `<span class="stars">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= (n || 0) ? 'on' : ''}" ${act ? `data-pa="${act}" data-pv="${i}"` : ''}>${ic('star', act ? 24 : 14, 0).replace('fill="none"', 'fill="currentColor"')}</span>`).join('')}</span>`;

  // ---------- data (the person's own tables, everyone's public sessions, who did each one last) ----------
  const TABLES = ['Sessions', 'Blocks', 'PlanWeeks', 'PlanDays', 'Workouts', 'Maxes', 'Settings'];
  const S = {}; TABLES.forEach(t => S[t] = []);
  // SHARED: everyone else's sessions (all public, one shared copy each). HIST: who did each session, when. THREADS: each session's comments.
  let SHARED = [], HIST = {}, SESSION_STRAIN = null, THREADS = {}, HAS_AI = false, LOADED = false, ME = '';
  const cached = LS.get('data', null);
  let cacheReady=false, cacheChecked=false;
  function hydrateProgramCache(){
    const pid=W()&&W().myPid&&W().myPid();
    if(!pid||cacheChecked)return;
    cacheChecked=true;
    if(!cached||cached.me!==pid||!cached.tables||!Array.isArray(cached.tables.Sessions)||!Array.isArray(cached.shared))return;
    TABLES.forEach(t=>S[t]=Array.isArray(cached.tables[t])?cached.tables[t]:[]);
    SHARED=cached.shared;HIST=cached.hist||{};SESSION_STRAIN=cached.strainStats||null;THREADS=cached.threads||{};HAS_AI=!!cached.ai;ME=pid;cacheReady=true;
    // Restore unsent local edits on top of the saved snapshot.
    QUEUE.forEach(applyOp);
  }
  function programReady(){
    const pid=W()&&W().myPid&&W().myPid();
    return !!(pid&&ME===pid&&(cacheReady||LOADED));
  }

  const byId = (t, id) => S[t].find(r => r.id === id);
  function applyOp(o) {
    const arr = S[o.t];
    if (o.del != null) { const i = arr.findIndex(r => r.id === o.del); if (i >= 0) arr.splice(i, 1); return; }
    const i = arr.findIndex(r => r.id === o.row.id);
    if (i >= 0) arr[i] = o.row; else arr.push(o.row);
  }
  let saveT = 0;
  const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => LS.set('data', { tables: S, shared: SHARED, hist: HIST, strainStats: SESSION_STRAIN, threads: THREADS, ai: HAS_AI, me: ME }), 200); };
  let QUEUE = LS.get('queue', []), programRevision = 0;
  /** Rows [{t, row}] or [{t, del: id}]: applied here at once, then saved to the Sheet in the background, in order. */
  function write(ops, skipExercise = false) {
    ops = [].concat(ops).filter(Boolean);
    if(ops.length)programRevision++;
    ops.forEach(o => { if (o.row) o.row = Object.assign({}, o.row, { updated: Date.now() }); applyOp(o); });
    persist(); render();
    QUEUE.push(...ops); LS.set('queue', QUEUE);
    const result=flush();
    if(!skipExercise){const rows=ops.filter(o=>o.t==='Sessions'&&o.row).map(o=>o.row);if(rows.length)result.then(r=>{if(r&&r.ok&&!r.refused.some(x=>x.t==='Sessions'))queueExerciseLinks(rows).catch(()=>{});});}
    return result;
  }
  // Resolves { ok, refused: [{t, id, error}] }. A change the server refuses is dropped from the queue (and reported);
  // a network failure keeps the queue and tries again in 15 seconds.
  let flushing = null;
  function flush() {
    if (flushing) return flushing;
    if (!QUEUE.length) return Promise.resolve({ ok: true, refused: [] });
    flushing = (async () => {
      const refused = [];
      try {
        while (QUEUE.length) {
          const batch = QUEUE.slice(0, 40);
          const j = await W().api('progWrite', { ops: JSON.stringify(batch) }, true);
          if (!j) { setTimeout(flush, 15000); return { ok: false, refused }; }
          QUEUE.splice(0, batch.length); LS.set('queue', QUEUE);
          refused.push(...(j.refused || []));
        }
        if (refused.length) load();   // put back what the server kept
        return { ok: true, refused };
      } finally { flushing = null; }
    })();
    return flushing;
  }
  let loadingProgram=null, lastProgramLoad=0, lastProgramAttempt=0, refreshPending=false, programLoadFailed=false;
  function load(force=true) {
    hydrateProgramCache();
    const pid=W()&&W().myPid&&W().myPid();
    if(!pid||!FL().sessions&&!FL().program)return Promise.resolve(false);
    if(loadingProgram)return loadingProgram;
    if(!force&&((LOADED&&Date.now()-lastProgramLoad<90000)||(lastProgramAttempt&&Date.now()-lastProgramAttempt<15000)))return Promise.resolve(programReady());
    lastProgramAttempt=Date.now();programLoadFailed=false;
    loadingProgram=(async()=>{
      // Finish local writes first; don't replace an optimistic edit with a stale server snapshot.
      if(QUEUE.length){const r=await flush();if(!r.ok||QUEUE.length)return false;}
      const rev=programRevision, j=await W().api('progState',{},true);
      if(!j||!j.prog){programLoadFailed=true;return false;}
      if(j.prog.me!==pid||W().myPid()!==pid||rev!==programRevision)return false;
      const p=j.prog;
      TABLES.forEach(t=>S[t]=p.tables[t]||[]);
      SHARED=p.shared||[];HIST=p.history||{};SESSION_STRAIN=p.strainStats||null;THREADS=p.threads||{};HAS_AI=!!p.hasAi;ME=p.me||'';
      QUEUE.forEach(applyOp);
      LOADED=true;cacheReady=true;lastProgramLoad=Date.now();persist();refreshProgramViews();return true;
    })().catch(()=>{programLoadFailed=true;return false;}).finally(()=>{loadingProgram=null;if(programLoadFailed&&!programReady()&&W().workoutVisible())W().render();});
    return loadingProgram;
  }
  function refreshProgramViews(){
    if(ACT||OV.some(o=>o.act)){refreshPending=true;return;}
    const active=document.activeElement;
    if(active&&ROOT&&ROOT.contains(active)&&/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)){refreshPending=true;return;}
    refreshPending=false;
    // Only data views redraw automatically, not an editor, confirmation or exercise guide.
    OV.forEach(o=>{if(o.live&&(o.prog||o.sid||o.picker))o.redraw();});
    if(!OV.length&&W())W().render();
  }
  function refreshVisible(){
    if(ACT||!(W().workoutVisible()||OV.some(o=>o.prog||o.sid||o.picker)))return;
    if(FL().sessions||FL().program)load(false);
  }
  document.addEventListener('focusout',()=>{if(refreshPending)setTimeout(refreshProgramViews,0);});
  // The same fingerprint the server uses: one session, whoever saved it.
  function sessionKey(text) {
    const s = String(text || '').toLowerCase().replace(/\/\/.*$/mg, '').replace(/\s+/g, ' ').trim();
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  const setting = (k, d) => { const r = byId('Settings', k); return r && r.value != null ? r.value : d; };
  const UNIT = () => setting('unit', 'lb');

  // ---------- sessions ----------
  const parseCache = new Map();
  function parsed(ses) {
    const key = ses.text || '';
    if (!parseCache.has(key)) { const r = window.MHParse.parse(key); parseCache.set(key, r.sessions[0] || { name: '', phases: [], tags: [], notes: [], warnings: [] }); }
    return parseCache.get(key);
  }
  const nCards = p => { const n = allCards(p).length; return n + ' card' + (n === 1 ? '' : 's'); };
  const allCards = p => p.phases.flatMap((ph, pi) => ph.cards.map((c, ci) => ({ c, pi, ci, key: pi + '.' + ci, phase: ph.name })));
  // Any session in the group (yours or someone else's): there is one shared copy of each.

  // Shared exercise catalog; image bytes only arrive when opening an individual guide.
  let EX_INDEX=[], EX_LOADED=false, EX_LOADING=null, EX_CHAIN=Promise.resolve();
  const EX_CARDS=new Map(), EX_PENDING=new Map();
  const exKey=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  function exLookup(name) {
    const k=exKey(name);
    return EX_INDEX.find(x=>x.id===name||exKey(x.name)===k||(x.aliases||[]).some(a=>exKey(a)===k));
  }
  function sessionExercises(p) {
    const names=new Map();
    function visit(st) {
      if(st.parts&&st.parts.length){st.parts.forEach(visit);return;}
      const n=String(st.name||'').trim();
      if(n&&exKey(n)&&!/^(rest|recover|recovery|break|complex)$/i.test(n))names.set(exKey(n),n);
    }
    allCards(p).forEach(({c})=>(c.steps||[]).forEach(visit));
    return [...names.values()];
  }
  function sessionMeta(x) {
    const m={};
    if(+x.difficulty>=1&&+x.difficulty<=5)m.difficulty=Math.round(+x.difficulty);
    if(['strength','conditioning','mobility','hybrid'].includes(x.category))m.category=x.category;
    if(['easy','moderate','hard'].includes(x.intensity))m.intensity=x.intensity;
    if(Array.isArray(x.equipment))m.equipment=x.equipment.slice(0,8);
    if(Array.isArray(x.muscles))m.muscles=x.muscles.slice(0,8);
    return m;
  }
  function loadExerciseIndex(force=false) {
    if(EX_LOADING)return EX_LOADING;
    if(EX_LOADED&&!force)return Promise.resolve(true);
    EX_LOADING=W().api('progExerciseIndex',{},true).then(j=>{
      if(!j||!Array.isArray(j.index))return false;
      EX_INDEX=j.index;EX_LOADED=true;return true;
    }).finally(()=>{EX_LOADING=null;});
    return EX_LOADING;
  }
  function queueExerciseLinks(rows) {
    EX_CHAIN=EX_CHAIN.catch(()=>{}).then(async()=>{
      if(!await loadExerciseIndex())return false;
      const targets=rows.filter(r=>{const cur=byId('Sessions',r.id);return cur&&cur.text===r.text;});
      const names=new Map();
      targets.forEach(r=>sessionExercises(parsed(r)).forEach(n=>{if(!exLookup(n))names.set(exKey(n),n);}));
      const missing=[...names.values()];let ok=true;
      for(let i=0;i<missing.length;i+=40){
        const j=await W().api('progExerciseResolve',{names:missing.slice(i,i+40)},true);
        if(!j||!Array.isArray(j.index)){ok=false;continue;}EX_INDEX=j.index;
      }
      const ops=[];
      targets.forEach(r=>{
        const cur=byId('Sessions',r.id);if(!cur||cur.text!==r.text)return;
        const refs=Object.create(null);
        sessionExercises(parsed(cur)).forEach(n=>{const x=exLookup(n);if(x)refs[exKey(n)]=x.id;});
        if(JSON.stringify(cur.exerciseRefs||{})!==JSON.stringify(refs))ops.push({t:'Sessions',row:Object.assign({},cur,{exerciseRefs:refs})});
      });
      if(ops.length){const result=await write(ops,true);ok=ok&&!!(result&&result.ok&&!result.refused.length);}
      return ok;
    });
    return EX_CHAIN;
  }
  function exerciseRef(name,refs){
    if(!name||/^(rest|recover|recovery|break|complex)$/i.test(name))return '';
    const key=exKey(name),hit=exLookup(name);
    if(refs&&refs[key])return refs[key];
    const saved=S.Sessions.concat(SHARED).find(x=>x.exerciseRefs&&x.exerciseRefs[key]);
    return hit?hit.id:saved?saved.exerciseRefs[key]:name;
  }
  function guideBtn(name) {
    const ref=exerciseRef(name);if(!ref)return '';
    return '<button class="ex-help" data-pa="exGuide" data-pv="'+esc(ref)+'" aria-label="How to do '+esc(name)+'" title="Exercise guide">?</button>';
  }
  function stepGuide(st){return st.parts&&st.parts.length?st.parts.map(p=>guideBtn(p.name)).join(''):guideBtn(st.name);}
  function cardGuides(c){return (c.steps||[]).map(stepGuide).join('');}
  // Original, simple reference drawings (side-view, not a substitute for coaching).
  const EX_DRAW={
    goblet:['53,40 52,80 50,110 50,140 67,140|52,80 59,110 59,140 76,140|53,45 42,65 65,59','163,64 141,100 183,106 176,140 193,140|141,100 175,111 168,140 184,140|163,69 153,87 177,74'],
    swing:['57,64 31,91 58,111 52,140 70,140|31,91 48,115 45,140 61,140|57,64 49,89 25,111','159,40 159,83 157,111 157,140 175,140|159,83 165,112 165,140 182,140|159,45 179,49 201,52'],
    pushup:['69,82 34,103 17,117 4,140 14,140|69,82 69,111 69,140 85,140','183,112 145,119 125,128 114,140 124,140|183,112 165,125 180,140 197,140'],
    plank:['99,86 52,99 24,114 7,140 20,140|99,86 99,140 122,140'],
    lunge:['53,40 53,81 52,110 52,140 68,140|53,81 58,110 58,140 76,140|53,45 43,72 43,92','159,61 159,101 190,104 190,140 207,140|159,101 127,134 111,140 101,140|159,66 147,88 147,104']
  };
  const EX_HEAD={goblet:[[53,28],[163,52]],swing:[[63,55],[159,28]],pushup:[[80,72],[195,106]],plank:[[111,76]],lunge:[[53,28],[159,49]]};
  const EX_BELL={goblet:[[67,58],[180,74]],swing:[[24,117],[206,60]]};
  const EX_LABEL={goblet:['Stand','Squat'],swing:['Hinge','Stand tall'],pushup:['High plank','Lower'],plank:['Hold'],lunge:['Stand','Step back']};
  function exerciseDiagram(kind){
    if(!Object.prototype.hasOwnProperty.call(EX_DRAW,kind))return '';
    const ps=EX_DRAW[kind], width=ps.length===1?136:220;
    return '<svg class="ex-diagram" viewBox="0 0 '+width+' 164" role="img" aria-label="Simplified movement diagram"><rect width="100%" height="100%" rx="10" fill="#e3efcd"/><path d="M4 141H'+(width-4)+'" stroke="#82936c" stroke-width="1.5"/>'+ps.map((p,i)=>{
      const h=EX_HEAD[kind][i],k=EX_BELL[kind]&&EX_BELL[kind][i];
      return p.split('|').map(l=>'<polyline points="'+l+'" fill="none" stroke="#283320" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>').join('')+'<circle cx="'+h[0]+'" cy="'+h[1]+'" r="10" fill="#283320"/>'+(k?'<circle cx="'+k[0]+'" cy="'+k[1]+'" r="7" fill="#6a8627"/><path d="M'+(k[0]-4)+' '+(k[1]-5)+'v-7h8v7" stroke="#6a8627" stroke-width="3" fill="none"/>':'')+'<text x="'+(ps.length===1?68:i*110+55)+'" y="156" text-anchor="middle" font-size="9" fill="#283320" font-weight="600">'+EX_LABEL[kind][i]+'</text>';
    }).join('')+'</svg>';
  }
  function exerciseGuideHtml(st){
    if(st.error)return '<h2>'+esc(st.name)+'</h2><p class="muted">'+esc(st.error)+'</p><button class="btn block" data-pa="exRetry">Try again</button>';
    if(!st.card)return '<h2>'+esc(st.name)+'</h2><p class="muted">Loading exercise guide…</p>';
    const x=st.card, image=typeof st.image==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(st.image)?st.image:'';
    return '<div class="ex-guide"><div class="row"><div class="grow"><div class="tiny">Exercise guide</div><h2>'+esc(x.name)+'</h2></div><button class="ibtn" data-pa="closeOv" aria-label="Close guide">'+ic('close',20)+'</button></div>'+
      (image?'<img class="ex-image" alt="Exercise reference picture" src="'+esc(image)+'">':exerciseDiagram(x.illustration))+
      '<div class="chips wrap">'+[x.equipment,x.category,x.difficulty?'Difficulty '+x.difficulty+'/5':'',x.unilateral?'Each side':''].filter(Boolean).map(t=>'<span class="chip">'+esc(t)+'</span>').join('')+'</div>'+
      (x.status==='draft'?'<div class="ex-note">AI-generated draft · not yet reviewed</div>':'')+
      (x.description?'<div class="ex-label">How to perform</div><p>'+esc(x.description)+'</p>':'<p>No verified description yet.</p>')+
      ((x.cues||[]).length?'<div class="ex-label">Technique cues</div><ul>'+x.cues.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':'')+
      ((x.muscles||[]).length?'<div class="ex-label">Muscles</div><p>'+esc(x.muscles.join(' · '))+'</p>':'')+
      (!image&&!x.illustration?'<p class="ex-note">Illustration not yet added.</p>':'')+
      (FL().admin?'<div class="btns"><button class="btn gray sm" data-pa="exUpload">'+(image?'Replace image':'Add image')+'</button><button class="btn gray sm" data-pa="exReview">Edit / review</button></div>':'')+'</div>';
  }
  function rememberGuide(o,j){
    Object.assign(o.ex,{card:j.card,image:j.image||'',error:''});
    const entry={card:j.card,image:j.image||''};
    EX_CARDS.set(j.card.id,entry);EX_CARDS.set(o.ex.name,entry);
    if(OV.includes(o))o.redraw();
  }
  function validGuideImage(image){return typeof image==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)?image:'';}
  // Same promise/cache for automatic previews and manually opened guides.
  function requestGuide(key,force=false){
    if(!key)return Promise.resolve(null);
    if(!force&&EX_CARDS.has(key))return Promise.resolve(EX_CARDS.get(key));
    if(EX_PENDING.has(key))return EX_PENDING.get(key);
    const job=Promise.resolve().then(()=>W().api('progExerciseCard',{name:key},true)).then(j=>{
      if(!j||!j.card)return null;
      const entry={card:j.card,image:validGuideImage(j.image)};
      EX_CARDS.set(key,entry);EX_CARDS.set(j.card.id,entry);
      return entry;
    }).catch(()=>null).finally(()=>{if(EX_PENDING.get(key)===job)EX_PENDING.delete(key);});
    EX_PENDING.set(key,job);return job;
  }
  async function fetchGuide(o,force=false){
    const st=o.ex,hit=exLookup(st.name),key=hit?hit.id:st.name;
    if(!force&&EX_CARDS.has(key)){Object.assign(st,EX_CARDS.get(key),{error:''});if(OV.includes(o))o.redraw();return;}
    st.error='';st.card=null;if(OV.includes(o))o.redraw();
    const j=await requestGuide(key,force);
    if(!OV.includes(o))return;
    if(!j||!j.card){st.error='Guide unavailable. Check your connection or exercise backend.';o.redraw();return;}
    rememberGuide(o,j);
  }
  function openExerciseGuide(name){
    if(W()&&W().trackUsage)W().trackUsage('features.exercise_guide');
    const st={name,card:null,image:'',error:''},o=openOv({kind:'exercise-guide-sheet',render:()=>exerciseGuideHtml(st)});
    o.ex=st;fetchGuide(o);
  }
  function pickGuideImage(){
    return new Promise((resolve,reject)=>{
      const inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.hidden=true;
      inp.oncancel=()=>{inp.remove();resolve(null);};
      inp.onchange=()=>{
        const f=inp.files&&inp.files[0];inp.remove();if(!f)return resolve(null);
        const url=URL.createObjectURL(f),img=new Image();
        img.onload=()=>{try{
          const c=document.createElement('canvas'),k=Math.min(1,420/Math.max(img.naturalWidth,img.naturalHeight));
          c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
          const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
          let q=.8,d=c.toDataURL('image/jpeg',q);while(d.length>40000&&q>.2){q-=.1;d=c.toDataURL('image/jpeg',q);}
          if(d.length>40000)throw Error('Choose a smaller image.');resolve(d);
        }catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};
        img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Could not open this image.'));};img.src=url;
      };
      document.body.appendChild(inp);inp.click();
    });
  }
  function exerciseLibrary(){
    const st={q:'',loading:true,error:false};
    const o=openOv({full:true,render:()=>{
      const q=exKey(st.q),rows=EX_INDEX.filter(x=>!q||exKey([x.name,x.equipment,x.category].concat(x.aliases||[],x.muscles||[]).join(' ')).includes(q));
      return '<div class="fbar"><button class="ibtn" data-pa="closeOv" aria-label="Back">'+ic('back')+'</button><div class="t">Exercise library</div><span style="width:40px"></span></div><div class="fbody"><input id="pgExQ" placeholder="Search movements, equipment, muscles" value="'+esc(st.q)+'"><div class="hint">One shared card per exercise. Images load only when you open a guide.</div><button class="btn gray block sm" data-pa="exBackfill">Link my existing workouts</button>'+
      (st.loading?'<p class="muted">Loading…</p>':st.error?'<p class="muted">Exercise library unavailable. Close and try again.</p>':rows.map(x=>'<button class="menu-item" data-pa="exGuide" data-pv="'+esc(x.id)+'"><span class="grow"><b>'+esc(x.name)+'</b><div class="small muted">'+esc([x.equipment,x.category,x.difficulty?'Difficulty '+x.difficulty+'/5':'',x.status==='draft'?'Draft':'',x.status==='pending'?'Needs guide':''].filter(Boolean).join(' · '))+'</div></span>'+ic('chev',18)+'</button>').join('')||'<div class="empty">No matching exercises.</div>')+'</div>';
    },after:o=>{const i=o.box.querySelector('#pgExQ');if(i)i.oninput=()=>{st.q=i.value;const pos=i.selectionStart;o.redraw();const n=o.box.querySelector('#pgExQ');n.focus();n.setSelectionRange(pos,pos);};}});
    o.exLib=st;loadExerciseIndex(true).then(ok=>{st.loading=false;st.error=!ok;if(OV.includes(o))o.redraw();});
  }

  const sesById = id => byId('Sessions', id) || SHARED.find(s => s.id === id);
  const isMine = id => !!byId('Sessions', id);
  /** "Last done by Momnie on 11/28/26" (anyone in the group), or "Not done yet". */
  function strainValue(v){
    if(v==null||String(v).trim()==='')return null;
    const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=21?n:null;
  }
  function sessionStrain(id){
    // Older cached snapshots lack all-history stats. Show a recent-history estimate only when available.
    let sum=0,count=0,recent=false;
    if(SESSION_STRAIN!==null){
      const a=SESSION_STRAIN[id];
      if(a&&Number.isInteger(a.count)&&a.count>0&&Number.isFinite(a.sum)&&a.sum>=0&&a.sum<=a.count*21+1e-8){sum=a.sum;count=a.count;}
    }else{
      const rows=HIST[id]||[],seen=new Set();
      rows.forEach(w=>{const n=strainValue(w.strain);if(n===null||!w.id||seen.has(w.id))return;seen.add(w.id);sum+=n;count++;});
      recent=rows.length>=40;
    }
    return count?{average:(sum/count).toFixed(1),count,recent}:null;
  }
  function sessionStrainLabel(s){
    const a=sessionStrain(s.id);
    return a?(a.recent?'Recent avg strain ':'Avg strain ')+a.average:'';
  }
  function sessionStrainDetail(id){
    const a=sessionStrain(id);
    if(!a)return '<div class="small muted" style="margin-top:9px">Average strain: no WHOOP readings yet</div>';
    return '<div class="small" style="margin-top:9px;color:var(--lime);font-weight:700">'+(a.recent?'Recent average strain':'Average strain')+' '+a.average+' <span class="muted" style="font-weight:500">· '+a.count+' measured workout'+(a.count===1?'':'s')+'</span></div>';
  }
  function lastBy(ses) {
    const h = (HIST[ses.id] || [])[0];
    return h ? `Last done by <b>${esc(h.name)}</b> on ${fmtNum(h.date)}` : 'Not done yet';
  }
  // "Done 4 times · McQuade, Boudreau, Paul" for the session cards
  function doneBy(ses) {
    const h = HIST[ses.id] || []; if (h.length < 2) return '';
    const names = [...new Set(h.map(x => x.name))];
    return `<div class="small muted" style="margin-top:2px">Done ${h.length} times · ${esc(names.slice(0, 4).join(', '))}${names.length > 4 ? ` +${names.length - 4}` : ''}</div>`;
  }
  // A short plain summary for lists ("Kettlebell EMOM + circuit"): the one written for the session, or one worked out from it.
  const FMT_WORD = { straight: 'strength', superset: 'supersets', circuit: 'circuit', complex: 'complex', emom: 'EMOM', amrap: 'AMRAP', fortime: 'for time', rft: 'for time',
    intervals: 'intervals', ladder: 'ladder', deathby: 'death by', steady: 'cardio', test: 'test' };
  function autoSummary(p) {
    const cards = allCards(p).map(x => x.c);
    if (!cards.length) return 'Workout';
    const txt = cards.map(c => [c.title].concat((c.steps || []).map(s => (s.name || '') + ' ' + (s.raw || ''))).join(' ')).join(' ').toLowerCase();
    const fm = [...new Set(cards.map(c => FMT_WORD[c.format]).filter(Boolean))];
    const kits = [[/barbell|back squat|front squat|bench|deadlift|overhead press|power clean|thruster|\bbb\b/, 'barbell'], [/kettlebell|\bkb\b|swing|turkish/, 'kettlebell'], [/dumbbell|\bdb\b/, 'dumbbell']]
      .filter(k => k[0].test(txt)).map(k => k[1]).slice(0, 2);
    const kit = kits.length ? kits.join(' + ') : fm.every(f => f === 'cardio' || f === 'intervals') ? '' : !/@/.test(txt) ? 'bodyweight' : '';
    const words = fm.slice(0, 2).join(' + ') + (fm.length > 2 ? ' + more' : '');
    const out = (kit ? kit + ' ' : '') + (words || 'workout');
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  const summaryOf = (s, p) => cap1((s.summary || '').trim() || autoSummary(p || parsed(s)));
  /** "Basic kettlebell routine | ~30 min" */
  // Minutes: the AI's estimate saved with the session, else worked out from the sets and timers.
  const minsOf = (s, p) => +s.minutes > 0 ? +s.minutes : estMin(p || parsed(s));
  const sesMeta = (s, p) => { p = p || parsed(s); return [esc(summaryOf(s,p)), '~'+minsOf(s,p)+' min',s.difficulty?'Difficulty '+esc(s.difficulty)+'/5':''].filter(Boolean).join(' · '); };
  /** Card details from the AI (name, summary, minutes, tags) for session text already in the format. Null without the AI. */
  async function describe(text) {
    if (!HAS_AI) return null;
    const j = await W().api('progImport', { text, describe: true }, true);
    if (!j || j.noAi) { if (j && j.noAi) HAS_AI = false; return null; }
    return j.sessions || null;
  }
  function estMin(p) {
    let sec = 0;
    allCards(p).forEach(({ c }) => {
      const st = c.steps || [], rest = c.rest != null ? c.rest : 75;
      switch (c.format) {
        case 'straight': sec += Math.max(1, (st[0] && st[0].sets.length) || 1) * (40 + rest); break;
        case 'superset': case 'circuit': case 'complex': sec += (c.rounds || 1) * (st.length * 40 + (c.rest || 45)); break;
        case 'emom': sec += c.rounds * c.every; break;
        case 'intervals': sec += c.rounds * (((c.work && c.work.sec) || 120) + (c.rest || 0)); break;
        case 'amrap': case 'test': sec += c.dur || 600; break;
        case 'steady': sec += (c.amount && c.amount.sec) || 1500; break;
        default: sec += c.cap || 900;
      }
    });
    return Math.max(5, Math.round(sec / 300) * 5);
  }

  // ---------- loads ----------
  const roundStep = () => +setting('round', UNIT() === 'kg' ? 2.5 : 5);
  function maxFor(name, of) {
    const m = S.Maxes.find(x => norm(x.exercise) === norm(name));
    if (!m) return null;
    const one = +m.oneRm || 0, tm = +m.tm || 0;
    return of === 'TM' ? (tm || (one ? one * 0.9 : 0)) || null : (one || (tm ? tm / 0.9 : 0)) || null;
  }
  const rnd = v => { const s = roundStep(); return Math.round(v / s) * s; };
  function loadNum(load, name, prev) {
    if (!load) return '';
    if (load.kind === 'abs') return load.val;
    if (load.kind === 'pct') { const m = maxFor(name, load.of); return m ? rnd(m * load.pct / 100) : ''; }
    if (load.kind === 'rel' && prev) return rnd(prev * (1 + load.pct / 100));
    if (load.kind === 'bw') return load.val ? (load.val > 0 ? '+' : '') + load.val : 'BW';
    return '';
  }
  const loadUnit = load => (load && load.unit) || UNIT();
  function loadText(load, name) {
    if (!load) return '';
    if (load.kind === 'pct') { const v = loadNum(load, name); return v ? `${v} ${UNIT()} (${load.raw})` : load.raw; }
    return load.raw;
  }
  function stepText(st, withLoad = true) {
    if (!st) return '';
    const amt = st.amount ? (st.amount.raw || (st.amount.sec ? mmss(st.amount.sec) : ''))+(st.sideEach?' / side':'') : '';
    const reps = st.reps ? st.reps + (st.side ? '/side' : '') : '';
    let s = [st.label, amt || reps, st.name].filter(Boolean).join(' ');
    if (st.complex && st.parts) s = 'Complex: ' + st.parts.map(p => stepText(p, false)).join(', ');
    if (withLoad && st.load) s += ' @ ' + loadText(st.load, st.name);
    return s;
  }
  function setsSummary(st) {
    const sets = (st.sets || []).filter(s => s.kind !== 'warmup'), wu = (st.sets || []).length - sets.length;
    if (!sets.length) return stepText(st);
    const same = sets.every(s => s.reps === sets[0].reps && s.amount?.sec === sets[0].amount?.sec && s.side === sets[0].side && JSON.stringify(s.load) === JSON.stringify(sets[0].load));
    const rp = s => s.amount ? mmss(s.amount.sec) : (s.reps || '') + (s.side ? '/side' : '');
    let txt = same ? `${sets.length} × ${rp(sets[0])}` : sets.map(rp).join(', ');
    const loads = [...new Set(sets.map(s => s.load && loadText(s.load, st.name)).filter(Boolean))];
    const pcts = sets.map(s => s.load).filter(l => l && l.kind === 'pct');
    if (loads.length === 1) txt += ' @ ' + loads[0];
    else if (pcts.length === sets.length && !pcts.some(l => maxFor(st.name, l.of))) { const v = pcts.map(l => l.pct); txt += ` @ ${Math.min(...v)}–${Math.max(...v)}% ${pcts[0].of}`; }
    else if (loads.length > 1) txt += ' @ ' + loads[0] + ' → ' + loads[loads.length - 1];
    if (sets[0].rpe) txt += ' · RPE ' + sets[0].rpe; if (sets[0].rir != null) txt += ' · RIR ' + sets[0].rir;
    if (wu) txt = `${wu} warm-up + ` + txt;
    return txt;
  }
  const FMT = { straight: 'Sets', superset: 'Superset', circuit: 'Circuit', complex: 'Complex', emom: 'EMOM', intervals: 'Intervals', amrap: 'AMRAP', fortime: 'For time', rft: 'Rounds for time', ladder: 'For time', deathby: 'Death by', steady: 'Steady', test: 'Test' };
  function cardSummary(c) {
    const st = c.steps || [], names = st.map(s => stepText(s)).join(' · ');
    const r = c.rest ? ` · rest ${mmss(c.rest)}` : '';
    switch (c.format) {
      case 'straight': return setsSummary(st[0] || {}) + r + (c.tempo ? ' · tempo ' + c.tempo : '');
      case 'steady': return [c.amount && (c.amount.raw || mmss(c.amount.sec)), c.target, st.length > 1 || c.title !== (st[0] && st[0].name) ? names : ''].filter(Boolean).join(' · ');
      case 'superset': case 'circuit': case 'complex': return `${c.rounds || 1} round${c.rounds > 1 ? 's' : ''}${c.load ? ' @ ' + c.load.raw : ''}${r}`;
      case 'emom': return `${c.rounds * c.every / 60} min · ${names}`;
      case 'intervals': return (c.pyramid ? c.works.map(w => w.raw).join(' / ') : `${c.rounds} × ${c.work.raw || mmss(c.work.sec)}${c.rest ? ' / ' + mmss(c.rest) : ''}`) + ' · ' + names;
      case 'amrap': return `${mmss(c.dur)} · ${names}`;
      case 'deathby': return names;
      case 'test': return `${mmss(c.dur)} · ${names}`;
      default: return (c.cap ? `cap ${mmss(c.cap)} · ` : '') + names;
    }
  }
  function cardTitle(c) {
    if (c.format === 'straight') return c.steps[0] ? c.steps[0].name : c.title;
    if (['superset', 'circuit', 'complex'].includes(c.format) && c.steps.length) { const n = c.steps.map(s => s.complex ? 'Complex' : s.name); return n.length > 3 ? n.slice(0, 3).join(' + ') + ' + more' : n.join(' + '); }
    return c.title.replace(/,?\s*\brest\s+[\d:]+\s*\w*$/i, '').trim();
  }
  function logLine(c) {
    if (c.sets && c.sets.some(s => s.done)) return c.sets.filter(s => s.done).map(s => (s.time || s.reps || '') + (s.load !== '' && s.load != null ? ' @ ' + s.load : '')).join(', ');
    const r = c.result; if (!r) return '';
    return [r.time != null && r.time !== '' ? mmss(r.time) : '', r.rounds !== '' && r.rounds != null ? r.rounds + ' rounds' + (r.reps ? ' + ' + r.reps : '') : '', r.minutes ? r.minutes + ' min' : '', r.dist || '', r.note || ''].filter(Boolean).join(' · ');
  }

  // ---------- planner model ----------
  const weekRow = mon => byId('PlanWeeks', mon);
  const dayRow = d => byId('PlanDays', d);
  function blockDay(blockId, d) { const b = byId('Blocks', blockId); return b ? (b.days[dow(d)] || []).slice() : null; }
  function planFor(d) {
    const r = dayRow(d); if (r) return (r.items || []).slice();
    const w = weekRow(mondayOf(d)); if (w) { const x = blockDay(w.blockId, d); if (x) return x; }
    return [];
  }
  const isChanged = d => { const r = dayRow(d), w = weekRow(mondayOf(d)), b = w && byId('Blocks', w.blockId); return !!(r && b && JSON.stringify(r.items || []) !== JSON.stringify(b.days[dow(d)] || [])); };
  function snapshotPastOps(blockId) {
    const T = today(), ops = [];
    S.PlanWeeks.filter(w => w.blockId === blockId && w.id <= T).forEach(w => {
      for (let i = 0; i < 7; i++) { const d = addDays(w.id, i); if (d < T && !dayRow(d)) ops.push({ t: 'PlanDays', row: { id: d, date: d, items: blockDay(blockId, d) || [] } }); }
    });
    return ops;
  }
  function fillWeekOps(mon, blockId) {
    const T = today(), ops = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i);
      if (d < T) { if (!dayRow(d)) ops.push({ t: 'PlanDays', row: { id: d, date: d, items: planFor(d) } }); }
      else if (dayRow(d)) ops.push({ t: 'PlanDays', del: d });
    }
    ops.push({ t: 'PlanWeeks', row: { id: mon, date: mon, blockId } });
    return ops;
  }
  function unlinkOps(mon) {
    const ops = [];
    for (let i = 0; i < 7; i++) { const d = addDays(mon, i); if (!dayRow(d)) ops.push({ t: 'PlanDays', row: { id: d, date: d, items: planFor(d) } }); }
    ops.push({ t: 'PlanWeeks', del: mon });
    return ops;
  }
  async function editDays(changes) {
    const dates = Object.keys(changes);
    await write(dates.map(d => ({ t: 'PlanDays', row: { id: d, date: d, items: changes[d] } })));
    const mon = mondayOf(dates[0]), w = weekRow(mon), b = w && byId('Blocks', w.blockId);
    if (!b) return;
    const diff = dates.filter(d => JSON.stringify(b.days[dow(d)] || []) !== JSON.stringify(changes[d]));
    const same = dates.filter(d => !diff.includes(d));
    if (same.length) await write(same.map(d => ({ t: 'PlanDays', del: d })));
    if (!diff.length) return;
    const names = diff.map(d => DFULL[dow(d)]).join(' and ');
    const r = await ask({ title: `You changed ${names}.`, body: `Update <b>${esc(b.name)}</b> to match? Every week linked to ${esc(b.name)} from today on will change too.`, buttons: [{ label: 'Just this week', v: 'no', cls: 'gray' }, { label: `Update ${b.name}`, v: 'yes' }] });
    if (!r || r.v !== 'yes') return;
    const fresh = byId('Blocks', b.id), days = fresh.days.map(x => x.slice());
    const ops = snapshotPastOps(b.id);
    diff.forEach(d => { days[dow(d)] = changes[d]; });
    ops.push({ t: 'Blocks', row: Object.assign({}, fresh, { days }) });
    diff.forEach(d => ops.push({ t: 'PlanDays', del: d }));
    diff.filter(d => d < today()).forEach(d => ops.push({ t: 'PlanDays', row: { id: d, date: d, items: changes[d] } }));
    await write(ops);
    toast(`${b.name} updated`);
  }
  function dayStatus(d, sid) { const w = S.Workouts.find(x => x.date === d && x.sessionId === sid); return w ? w.status : ''; }

  // ---------- overlays ----------
  let ROOT = null;
  function root() {
    if (!ROOT) { ROOT = document.createElement('div'); ROOT.className = 'pg'; ROOT.innerHTML = '<div id="pgRest"></div>'; document.body.appendChild(ROOT); }
    return ROOT;
  }
  const OV = [];
  function openOv(o) {
    const wrap = document.createElement('div');
    wrap.className = o.full ? 'full' : 'shade'+(o.kind?' '+o.kind:'');
    if (!o.full) { wrap.innerHTML = '<div class="pg-sheet" role="dialog" aria-modal="true"></div>'; wrap.addEventListener('click', e => { if (e.target === wrap && !o.modal) closeOv(o); }); }
    o.el = wrap; o.box = o.full ? wrap : wrap.firstChild;
    o.redraw = () => {
      const y=o.box.scrollTop, body=o.box.querySelector('.fbody'), by=body?body.scrollTop:0;
      const expanded=new Set(Array.from(o.box.querySelectorAll('details[data-history-id][open]')).map(d=>d.dataset.historyId));
      const draft=o.sid?o.box.querySelector('#pgCmIn'):null, comment=draft?draft.value:null;
      o.box.innerHTML=o.render(o);
      o.box.scrollTop=y;const next=o.box.querySelector('.fbody');if(next)next.scrollTop=by;
      o.box.querySelectorAll('details[data-history-id]').forEach(d=>{if(expanded.has(d.dataset.historyId))d.open=true;});
      if(comment!==null){const input=o.box.querySelector('#pgCmIn');if(input)input.value=comment;}
      if(o.after)o.after(o);
    };
    root().appendChild(wrap); o.redraw(); OV.push(o);
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('in')));
    document.body.classList.add('noscroll');
    return o;
  }
  function closeOv(o) {
    o = o || OV[OV.length - 1]; if (!o) return;
    const i = OV.indexOf(o); if (i < 0) return;
    OV.splice(i, 1); o.el.classList.remove('in'); setTimeout(() => o.el.remove(), 260);
    if (!OV.length) document.body.classList.remove('noscroll');
    if (o.onClose) o.onClose(o);
  }
  const ovOf = el => OV.find(o => o.el.contains(el));
  function ask({ title, body = '', buttons = [{ label: 'OK', v: 'ok' }], input = null, col = false }) {
    return new Promise(res => {
      let done = false;
      const o = openOv({
        kind: OV.some(x=>x.guided)?'guide-dialog':'',
        render: () => `<h2>${esc(title)}</h2>${body ? `<div class="muted" style="line-height:1.5">${body}</div>` : ''}
          ${input ? (input.area ? `<textarea id="pgAskIn" style="margin-top:14px;min-height:90px" placeholder="${esc(input.ph || '')}">${esc(input.value || '')}</textarea>` : `<input id="pgAskIn" style="margin-top:14px" placeholder="${esc(input.ph || '')}" value="${esc(input.value || '')}" ${input.type ? `type="${input.type}"` : ''}>`) : ''}
          <div class="btns ${col || buttons.length > 2 ? 'col' : ''}">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-pa="askBtn" data-pv="${i}">${esc(b.label)}</button>`).join('')}</div>`,
        onClose: () => { if (!done) res(null); }
      });
      o.pick = i => { done = true; const t = o.box.querySelector('#pgAskIn'); res({ v: buttons[i].v, text: t ? t.value.trim() : '' }); closeOv(o); };
      if (input) setTimeout(() => { const t = o.box.querySelector('#pgAskIn'); if (t && input.focus !== false) t.focus(); }, 280);
    });
  }
  function menu(title, items) {
    openOv({ render: () => `${title ? `<h2>${esc(title)}</h2>` : ''}${items.filter(Boolean).map(it => it.html ? it.html : `<button class="menu-item ${it.danger ? 'danger' : ''}" data-pa="${it.a}" data-pv="${esc(it.v == null ? '' : it.v)}" data-close="1"><span class="grow">${esc(it.label)}</span>${it.on != null ? `<span style="color:${it.on ? 'var(--lime)' : 'var(--dim)'}">${ic('check', 20)}</span>` : ''}</button>`).join('')}` });
  }
  function render() { OV.forEach(o => { if (o.live) o.redraw(); }); const w = W(); if (w && !OV.length) w.render(); }

  // ---------- clicks ----------
  const A = {};
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-pa]');
    if (!el) return;
    const f = A[el.dataset.pa];
    if (el.dataset.close) closeOv(ovOf(el));
    if (f) { e.preventDefault(); e.stopPropagation(); f(el.dataset.pv, el, e); }
  });
  A.askBtn = (v, el) => { const o = ovOf(el); if (o && o.pick) o.pick(+v); };
  A.pickRes = (v, el) => { const o = ovOf(el); if (o && o.pick) o.pick(v); };
  A.closeOv = (v, el) => closeOv(ovOf(el));

  // ---------- the library (everyone's sessions, one copy each) ----------
  const sesRow = (s, a, v) => `<button class="menu-item" data-pa="${a}" data-pv="${esc(v)}"><span class="grow">${esc(s.name)}<div class="small muted">${sesMeta(s)}</div><div class="lastby">${lastBy(s)}</div></span>${ic('chev', 18)}</button>`;
  function library(q) {
    const match = s => !q || exKey([s.name,s.ownerName,s.category,s.intensity].concat(s.tags||[],s.equipment||[],s.muscles||[],sessionExercises(parsed(s))).join(' ')).includes(exKey(q));
    return S.Sessions.concat(SHARED).filter(match).map(s => ({ s, v: s.id })).sort((a, b) => a.s.name.localeCompare(b.s.name));
  }
  /** Pick from the one library (yours and everyone's). Resolves a session id, 'rest', or null. */
  function pickSession({ title = 'Add a session', rest = false } = {}) {
    return new Promise(res => {
      let q = '', done = false;
      const o = openOv({
        render: () => {
          const list = library(q);
          return `<h2>${esc(title)}</h2><input id="pgPickQ" placeholder="Search sessions" value="${esc(q)}" style="margin:8px 0 6px">
            ${rest ? `<button class="menu-item" data-pa="pickRes" data-pv="rest"><span class="grow">Rest day</span></button>` : ''}
            ${list.map(x => sesRow(x.s, 'pickRes', x.v)).join('') || '<div class="empty">No sessions yet.</div>'}`;
        },
        after: o => { const i = o.box.querySelector('#pgPickQ'); i.oninput = () => { q = i.value; const p = i.selectionStart; o.redraw(); const n = o.box.querySelector('#pgPickQ'); n.focus(); n.setSelectionRange(p, p); }; },
        onClose: () => { if (!done) res(null); }
      });
      o.pick = v => { done = true; closeOv(o); res(v); };
    });
  }

  // =====================================================================
  // SESSIONS SCREEN and PROGRAM SCREEN (Blocks, Planner): two Me-tab boxes, switched on separately
  // =====================================================================
  const FL = () => { const w = W(); return w && w.flags ? w.flags() : { sessions: true, program: true }; };
  const LIBQ = { q: '' };
  let PSUB = LS.get('psub', 'sessions'), PW = mondayOf(today());
  const TABS = () => [FL().sessions ? ['sessions', 'Sessions'] : null, FL().program ? ['blocks', 'Blocks'] : null, FL().program ? ['planner', 'Planner'] : null].filter(Boolean);
  const curTab = () => { const t = TABS(); return t.some(x => x[0] === PSUB) ? PSUB : (t[0] || ['sessions'])[0]; };
  function openProgram(tab) {
    load();
    if (tab) PSUB = tab;
    const ex = OV.find(o => o.prog); if (ex) { render(); return ex; }
    if(W()&&W().trackUsage)W().trackUsage('pages.'+curTab());
    return openOv({
      full: true, live: true, prog: true,
      render: () => {
        const t = TABS(), cur = curTab();
        return `<div class="fbar"><button class="ibtn" data-pa="closeOv" aria-label="Close">${ic('close')}</button><div class="t">Planner</div><button class="ibtn" data-pa="progMenu" aria-label="Options">${ic('menu')}</button></div>
        <div class="fbody">${t.length > 1 ? `<div class="seg">${t.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-pa="psub" data-pv="${k}">${l}</button>`).join('')}</div>` : ''}
        ${FL().program && cur !== 'sessions' ? `<button class="btn ghost" style="margin-top:12px;color:var(--lime);border-color:var(--lime);display:flex;align-items:center;justify-content:center;gap:8px" data-pa="planImport">${ic('spark', 18)}Import workout plan</button>` : ''}
        ${({ sessions: vSessions, blocks: vBlocks, planner: vPlanner })[cur]()}</div>`;
      }
    });
  }
  const openSessions = () => openProgram('sessions');
  A.psub = k => { const old=curTab(); PSUB = k; LS.set('psub', k); if(curTab()!==old&&W()&&W().trackUsage)W().trackUsage('pages.'+curTab()); render(); };
  A.progMenu = () => menu('Planner', [
    curTab() === 'planner' ? { label: 'Save this week as a block', a: 'saveAsBlock' } : null,
    curTab() === 'planner' && weekRow(PW) ? { label: 'Unlink this week from its block', a: 'unlinkWeek' } : null,
    curTab() === 'planner' ? { label: 'Clear this week', a: 'clearWeek', danger: true } : null,
    { label: 'Your maxes (for % loads)', a: 'maxes' },
    { label: 'Weights in ' + (UNIT() === 'lb' ? 'kg instead of lb' : 'lb instead of kg'), a: 'unitFlip' },
    { label: 'Exercise library', a: 'exLibrary' },
    { label: 'Refresh', a: 'reload' }
  ]);
  A.reload = () => load();
  A.exLibrary = () => {if(W()&&W().trackUsage)W().trackUsage('features.exercise_library');exerciseLibrary();};
  A.exGuide = name => openExerciseGuide(name);
  A.exRetry = (_,el) => {const o=ovOf(el);if(o&&o.ex)fetchGuide(o,true);};
  A.exBackfill = async (_,el) => {const o=ovOf(el);if(o.busy)return;o.busy=true;toast('Linking exercise guides…');try{const ok=await queueExerciseLinks(S.Sessions.slice());toast(ok?'Exercise links updated':'Some guides could not be linked. Try again.');}finally{o.busy=false;if(OV.includes(o))o.redraw();}};
  A.exUpload = async (_,el) => {const o=ovOf(el);if(!o.ex||!o.ex.card||!FL().admin||o.busy)return;o.busy=true;try{const data=await pickGuideImage();if(!data||!OV.includes(o))return;const j=await W().api('progExerciseImage',{id:o.ex.card.id,data});if(j&&j.card){EX_CARDS.clear();rememberGuide(o,j);toast('Shared image saved');}}catch(e){toast(e.message);}finally{o.busy=false;}};
  A.exReview = async (_,el) => {const o=ovOf(el);if(!o.ex||!o.ex.card||!FL().admin||o.busy)return;const x=o.ex.card;const r=await ask({title:'Review exercise instructions',body:'Edit the shared guide. These instructions will be reused in every workout.',input:{area:true,value:x.description||''},buttons:[{label:'Cancel',v:'cancel',cls:'gray'},{label:'Next',v:'yes'}]});if(!r||r.v!=='yes'||!r.text.trim())return;const t=await ask({title:'Technique cues',body:'One cue per line.',input:{area:true,value:(x.cues||[]).join('\n')},buttons:[{label:'Cancel',v:'cancel',cls:'gray'},{label:'Save reviewed guide',v:'yes'}]});if(!t||t.v!=='yes')return;o.busy=true;try{const j=await W().api('progExerciseReview',{id:x.id,description:r.text,cues:t.text.split(/\n/).map(y=>y.trim()).filter(Boolean)});if(j&&j.card){EX_CARDS.clear();rememberGuide(o,j);toast('Shared guide updated');}}finally{o.busy=false;}};

  A.unitFlip = () => write({ t: 'Settings', row: { id: 'unit', value: UNIT() === 'lb' ? 'kg' : 'lb' } });

  // ----- sessions -----
  function vSessions() {
    const list = library(LIBQ.q);
    return `<div class="row" style="gap:8px;margin-top:4px"><input id="pgLibQ" class="grow" placeholder="Search sessions" value="${esc(LIBQ.q)}"><button class="btn sm" data-pa="sesImport" style="flex:none">${ic('plus', 18)}Add</button></div>
      <button class="btn gray block sm" style="margin-top:8px" data-pa="exLibrary">Exercise library</button>
      ${list.map(({ s, v }) => {
        const p = parsed(s), n = allCards(p).length;
        const nc = (THREADS[s.id] || []).length;
        return `<div class="card tap" data-pa="sesOpen" data-pv="${esc(v)}"><div class="row"><h3 class="grow ell">${esc(s.name)}</h3>${s.rating ? stars(s.rating) : ''}</div>
          <div class="small muted" style="margin-top:4px">${sesMeta(s, p)}</div><div class="lastby">${lastBy(s)}${nc ? ` · ${nc} comment${nc === 1 ? '' : 's'}` : ''}</div>${doneBy(s)}
          ${(s.tags || []).length ? `<div class="chips" style="margin-top:10px">${s.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
      }).join('') || `<div class="empty"><b>No sessions yet</b></div>`}`;
  }
  document.addEventListener('input', e => { if (e.target && e.target.id === 'pgLibQ') { LIBQ.q = e.target.value; const p = e.target.selectionStart; render(); const n = $('pgLibQ'); if (n) { n.focus(); n.setSelectionRange(p, p); } } });

  function sessionBody(p) {
    return (p.notes || []).map(n => `<div class="hint">${esc(n)}</div>`).join('') + p.phases.map(ph => `<div class="phase">${esc(ph.name)}</div>${ph.cards.map(c => `<div class="pcard">
      <div class="fmt">${FMT[c.format] || c.format}</div><div class="ttl">${esc(cardTitle(c))} ${c.steps.length===1?cardGuides(c):''}</div><div class="ln">${esc(cardSummary(c))}</div>
      ${c.format !== 'straight' && c.steps.length > 1 ? c.steps.map(st => `<div class="ln">· ${esc(stepText(st))} ${stepGuide(st)}${st.slot ? ` <span class="dim">(${esc(st.slot)})</span>` : ''}</div>`).join('') : ''}
      ${c.notes.map(n => `<div class="ln" style="color:var(--text)">${esc(n)}</div>`).join('')}</div>`).join('')}`).join('');
  }
  A.sesOpen = (id, el, e, ctx) => {
    if(W()&&W().trackUsage)W().trackUsage('features.session_detail');
    load();
    openOv({
      full: true, live: true,
      render: () => {
        const s = sesById(id), mine = isMine(id);
        if (!s) return `<div class="fbar"><button class="ibtn" data-pa="closeOv">${ic('back')}</button></div><div class="empty">Deleted.</div>`;
        const p = parsed(s), st = ctx ? dayStatus(ctx.d, id) : '', hist = HIST[id] || [], thread = THREADS[id] || [];
        return `<div class="fbar"><button class="ibtn" data-pa="closeOv">${ic('back')}</button><div class="t">${ctx ? esc(relDay(ctx.d)) : ''}</div><button class="ibtn" data-pa="sesMenu" data-pv="${ctx ? `${id}|${ctx.d}|${ctx.j}` : id}">${ic('menu')}</button></div>
        <div class="fbody">
          <div class="hero lime"><div class="fmt">${ctx ? `Planned · ${esc(fmtD(ctx.d))}${st === 'done' ? ' · done' : ''}` : 'Session'}</div>
          <h1>${esc(s.name)}</h1><div class="muted">${sesMeta(s, p)}${mine ? '' : ` · by ${esc(s.ownerName || 'someone')}`}</div><div class="lastby" style="margin-top:6px">${lastBy(s)}</div>${sessionStrainDetail(s.id)}</div>
          ${mine ? `<div style="height:12px"></div><div class="row">${stars(s.rating, 'sesRate')}</div>` : ''}
          ${(s.tags || []).length ? `<div class="chips" style="margin-top:12px">${s.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
          ${sessionBody(p)}
          <div class="sec">History${hist.length ? ` <span>${hist.length}</span>` : ''}</div>
          ${hist.map(h => `<div class="pcard"><div class="row"><b class="grow">${esc(h.name)}</b><span class="small muted">${fmtNum(h.date)}</span></div>
            <div class="ln">${[h.minutes ? h.minutes + ' min' : '', h.effort].filter(Boolean).join(' · ')}${h.strain != null ? ` · <b style="color:var(--lime)">Strain ${(+h.strain).toFixed(1)}</b>` : ''}${h.hr ? ` · avg HR ${h.hr}` : ''}</div>${h.notes ? `<div class="ln" style="color:var(--text)">${esc(h.notes)}</div>` : ''}
            ${h.pid === ME || FL().admin ? `<button class="btn gray sm" style="margin-top:6px;color:var(--mute)" data-pa="histDel" data-pv="${esc(h.id)}">Delete workout</button>` : ''}
             ${(h.lines || []).length ? `<details data-history-id="${esc(h.id)}" style="margin-top:4px"><summary class="small" style="color:var(--lime)">What he did</summary>${h.lines.map(l => `<div class="ln"><b style="color:var(--text)">${esc(l.t)}</b> · ${esc(l.r)}</div>`).join('')}</details>` : ''}</div>`).join('') || '<div class="small muted">Nobody has done it yet.</div>'}
          <div class="sec">Comments${thread.length ? ` <span>${thread.length}</span>` : ''}</div>
          ${thread.map(c => `<div class="pcard"><div class="row"><b class="grow">${esc(c.name)}</b><span class="small muted">${esc(W().ago(c.ts))}</span>${c.pid === ME && !c.pending ? `<a class="small" style="color:var(--mute)" data-pa="sesCmDel" data-pv="${esc(id)}|${esc(c.id)}">Delete</a>` : ''}</div>
            ${c.text ? `<div style="white-space:pre-wrap;margin-top:2px">${esc(c.text)}</div>` : ''}
            ${(c.photos || []).map(ph => `<img src="${esc(ph.src || 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(ph.fileId) + '&sz=w800')}" alt="" style="width:100%;max-width:320px;border-radius:12px;margin-top:8px;display:block">`).join('')}</div>`).join('') || '<div class="small muted">No comments yet. Say how it went, or add a photo.</div>'}
          <div class="row" style="margin-top:10px"><input id="pgCmIn" placeholder="Comment, or @ someone"><button class="btn gray sm" data-pa="sesPhoto" data-pv="${id}" aria-label="Comment with a photo">Photo</button><button class="btn sm" data-pa="sesSay" data-pv="${id}">Post</button></div>
        </div>
        <div class="fbottom"><div class="btns" style="margin:0">${ctx
          ? `<button class="btn gray" data-pa="dayMove" data-pv="${ctx.d}|${ctx.j}">Move</button><button class="btn" data-pa="sesStart" data-pv="${id}">${ic('play', 18)}Start</button>`
          : `<button class="btn gray" data-pa="sesToPlan" data-pv="${id}">Add to planner</button><button class="btn" data-pa="sesStart" data-pv="${id}">${ic('play', 18)}Start</button>`}</div></div>`;
      }
    }).sid = id;
  };
  A.histDel = async id => {
    const r = await ask({ title: 'Permanently delete this workout?', body: 'Removes the completed workout, its feed post and associated activity. The session template and synced WHOOP/Strava records are kept.', buttons: [{ label: 'Cancel', v: 'no', cls: 'gray' }, { label: 'Delete', v: 'yes', cls: 'danger' }] });
    if (!r || r.v !== 'yes') return;
    if (QUEUE.length) { const saved=await flush(); if(!saved.ok || QUEUE.length) return toast('Could not sync your changes. Try again.'); }
    await W().deleteGuidedWorkout(id);
  };
  function workoutDeleted(id) {
    programRevision++;
    S.Workouts = S.Workouts.filter(w => w.id !== id);
    // The deletion is already confirmed by the server. Adjust known samples immediately.
    let found=false;
    Object.keys(HIST).forEach(k=>{
      const row=HIST[k].find(w=>w.id===id);
      if(row){found=true;const n=strainValue(row.strain),a=SESSION_STRAIN&&SESSION_STRAIN[k];
        if(a&&n!==null){if(a.count<=1)delete SESSION_STRAIN[k];else SESSION_STRAIN[k]={sum:Math.max(0,a.sum-n),count:a.count-1};}}
      HIST[k]=HIST[k].filter(w=>w.id!==id);
    });
    // An older workout may be outside the 40 visible history rows; refresh the totals rather than guessing.
    if(!found)SESSION_STRAIN=null;
    persist(); render();
    const pending=loadingProgram; if(pending) pending.then(()=>load()); else load();
  }
  A.sesRate = (n, el) => { const o = ovOf(el), s = byId('Sessions', o.sid); if (!s) return; write({ t: 'Sessions', row: Object.assign({}, s, { rating: s.rating === +n ? 0 : +n }) }); };
  // The session's comment thread: the app's own comments (target "ses_<id>"), with an optional photo.
  function sesPost(id, text, photo) {
    const cid = W().comment('ses_' + id, text, photo);
    (THREADS[id] = THREADS[id] || []).push({ id: cid, pid: ME, name: W().myName(), text, ts: new Date().toISOString(), pending: true, photos: photo ? [{ src: photo }] : [] });
    persist(); render();
    setTimeout(load, 6000);   // pick up the saved photo
  }
  A.sesSay = (id, el) => { const i = ovOf(el).box.querySelector('#pgCmIn'), t = i.value.trim(); if (!t) return toast('Write a comment first'); i.value=''; sesPost(id, t, null); };
  A.sesPhoto = async (id, el) => { const o=ovOf(el), t=(o.box.querySelector('#pgCmIn').value||'').trim(), ph=await W().pickPhoto(); if(ph){const input=o.box.querySelector('#pgCmIn');if(input&&input.value.trim()===t)input.value='';sesPost(id,t,ph);} };
  A.sesCmDel = async v => {
    const [id, cid] = v.split('|');
    const r = await ask({ title: 'Delete this comment?', buttons: [{ label: 'Cancel', v: 'no', cls: 'gray' }, { label: 'Delete', v: 'yes', cls: 'danger' }] });
    if (!r || r.v !== 'yes') return;
    THREADS[id] = (THREADS[id] || []).filter(c => c.id !== cid); persist(); render(); W().deleteComment(cid);
  };
  A.sesMenu = v => {
    const [id, d, j] = v.split('|');
    menu('', [d ? { label: 'Move to another day', a: 'dayMove', v: d + '|' + j } : null, d && isChanged(d) ? { label: 'Reset day to block', a: 'dayReset', v: d } : null,
      d ? { label: 'Remove from ' + fmtD(d), a: 'dayRemoveClose', v: d + '|' + j, danger: true } : null,
      d ? { html: '<div class="lbl">Session</div>' } : null,
      isMine(id) ? { label: 'Edit', a: 'sesEdit', v: id } : null,
      { label: 'Duplicate to make your own version', a: 'sesDup', v: id },
      isMine(id) ? { label: 'Delete session', a: 'sesDel', v: id, danger: true } : null]);
  };
  A.dayRemoveClose = async v => { closeOv(OV.filter(o => o.full && !o.prog).pop()); await A.dayRemove(v); };
  // The only way to get your own copy: a new session, with its own history and comments, that you can change.
  A.sesDup = async id => {
    const s = sesById(id); if (!s) return;
    const r = await ask({ title: 'Duplicate this session?', body: 'Makes a new session of your own to change. Its history and comments start fresh.', input: { value: s.name + ' (my version)' }, buttons: [{ label: 'Duplicate and edit', v: 'ok' }] });
    if (!r) return;
    const nid = uid();
    await write({ t: 'Sessions', row: { id: nid, name: r.text || s.name + ' (my version)', summary: s.summary || '', minutes: +s.minutes || 0, tags: (s.tags || []).slice(), text: s.text, rating: 0, created: Date.now(), from: id } });
    OV.filter(o => o.sid === id).forEach(o => closeOv(o)); sesEditor(nid);
  };
  A.sesDel = async id => {
    const r = await ask({ title: 'Delete this session?', body: 'It is removed from the library, your blocks and future planner days. A session someone else has done stays in the library.', buttons: [{ label: 'Cancel', v: 'no', cls: 'gray' }, { label: 'Delete', v: 'yes', cls: 'danger' }] });
    if (!r || r.v !== 'yes') return;
    const T = today(), ops = [{ t: 'Sessions', del: id }];
    S.Blocks.filter(b => b.days.some(d => d.includes(id))).forEach(b => { ops.push(...snapshotPastOps(b.id)); ops.push({ t: 'Blocks', row: Object.assign({}, b, { days: b.days.map(d => d.filter(x => x !== id)) }) }); });
    S.PlanDays.filter(d => d.id >= T && (d.items || []).includes(id)).forEach(d => ops.push({ t: 'PlanDays', row: Object.assign({}, d, { items: d.items.filter(x => x !== id) }) }));
    closeOv(OV.find(o => o.sid === id));
    const res = await write(ops);
    const no = res && res.refused.find(x => x.t === 'Sessions' && x.id === id);
    if (no) toast(no.error);
  };
  A.sesToPlan = async id => {
    const r = await ask({ title: 'Add to which day?', input: { type: 'date', value: today(), focus: false }, buttons: [{ label: 'Add', v: 'ok' }] });
    if (!r || !r.text) return;
    await editDays({ [r.text]: planFor(r.text).filter(x => x !== 'rest').concat([id]) });
    toast('Added to ' + fmtD(r.text));
  };
  A.sesStart = id => { OV.slice().forEach(o => { if (!o.prog) closeOv(o); }); startWorkout({ sessionId: id }); };

  // ----- writing a session by hand (the session text format, with a live preview) -----
  const SNIPS = [
    ['Phase', '\n## Strength\n'], ['Sets', 'Back Squat 5x5 @ 225 rest 2:00\n'], ['Vary sets', 'Bench Press\n- warmup 5 @ 50%\n- 5 @ 75% TM\n- 3 @ 85% TM\n- 1+ @ 95% TM\nrest: 3:00\n'],
    ['Superset', 'Superset x3 rest 90s\n- A1 Pull-up 8-10\n- A2 Dip 8-10\n'], ['Circuit', 'Circuit 3 rounds rest 60s\n- 10 Push-up\n- 15 Air Squat\n- 30s Plank\n'],
    ['EMOM', 'EMOM 12\n- odd: 12 Swing @ 24kg\n- even: 6/side Goblet Lunge @ 16kg\n'], ['AMRAP', 'AMRAP 12:00\n- 5 Pull-up\n- 10 Push-up\n- 15 Air Squat\n'],
    ['For time', '21-15-9 for time cap 10:00\n- Thruster @ 95 lb\n- Pull-up\n'], ['Intervals', 'Intervals 6 x 30s on / 90s off\n- Row @ damper 6\n'], ['Tabata', 'Tabata\n- Air Bike\n'],
    ['Run intervals', 'Intervals 8 x 400m on / 90s off\n- Run @ 5K pace\n'], ['Steady', 'Steady 30:00 zone 2\n- Bike\n'],
    ['Note', '> '], ['Death by', 'Death by Burpee\n'], ['Test', 'Test 5:00\n- 100 Swing @ 24kg\n']
  ];
  A.sesNew = () => sesEditor(null);
  A.sesEdit = id => sesEditor(id);
  function sesEditor(id) {
    const s = id ? byId('Sessions', id) : null;
    const st = { name: s ? s.name : '', summary: s ? s.summary || '' : '', tags: s ? (s.tags || []).join(', ') : '', text: s ? s.text : '## Warm-up\n\n## Main\n', view: 'text' };
    const o = openOv({
      full: true,
      render: () => {
        const r = window.MHParse.parse(st.text), p = r.sessions[0] || { phases: [] };
        return `<div class="fbar"><button class="btn ghost sm" data-pa="closeOv">Cancel</button><div class="t">${id ? 'Edit session' : 'New session'}</div><button class="btn sm" data-pa="sesSave" data-pv="${id || ''}">Save</button></div>
        <div class="fbody">
          <input id="pgSeName" placeholder="Session name" value="${esc(st.name)}" style="font-size:20px;font-weight:700">
          <input id="pgSeSum" placeholder="Short description (optional)" value="${esc(st.summary)}" style="margin-top:8px">
          <input id="pgSeTags" placeholder="Tags, comma separated (optional)" value="${esc(st.tags)}" style="margin-top:8px">
          <div class="seg" style="margin-top:12px"><button class="${st.view === 'text' ? 'on' : ''}" data-pa="seView" data-pv="text">Write</button><button class="${st.view === 'preview' ? 'on' : ''}" data-pa="seView" data-pv="preview">Preview${r.warnings.length ? ` <span class="warn">(${r.warnings.length})</span>` : ''}</button></div>
          ${st.view === 'text' ? `<div class="tool">${SNIPS.map(([l], i) => `<button class="chip" data-pa="seSnip" data-pv="${i}">${ic('plus', 13)}${l}</button>`).join('')}</div>
            <textarea id="pgSeText" class="code" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(st.text)}</textarea>
            <div class="small muted" style="margin-top:8px">One card per line. Lines starting with “-” belong to the card above.</div>`
          : `${r.warnings.length ? `<div class="hint warn">${r.warnings.map(w => `Line ${w.line}: “${esc(w.text)}” · ${esc(w.msg)}`).join('<br>')}</div>` : ''}${sessionBody(p) || '<div class="empty">Nothing yet.</div>'}`}
          <div class="pubnote">Saved sessions are visible to everyone in the group.</div>
        </div>`;
      },
      after: o => {
        const n = o.box.querySelector('#pgSeName'), t = o.box.querySelector('#pgSeTags'), x = o.box.querySelector('#pgSeText');
        n.oninput = () => st.name = n.value; t.oninput = () => st.tags = t.value;
        const sm = o.box.querySelector('#pgSeSum'); if (sm) sm.oninput = () => st.summary = sm.value;
        if (x) { x.oninput = () => st.text = x.value; const keep = () => { st.pos = x.selectionStart; st.posEnd = x.selectionEnd; }; ['keyup', 'click', 'select', 'blur', 'input'].forEach(ev => x.addEventListener(ev, keep)); }
      }
    });
    o.st = st;
  }
  A.seView = (v, el) => { const o = ovOf(el); o.st.view = v; o.redraw(); };
  A.seSnip = (i, el) => {
    const o = ovOf(el), x = o.box.querySelector('#pgSeText'), snip = SNIPS[+i][1];
    const a = o.st.pos != null ? o.st.pos : x.value.length, b = o.st.pos != null ? o.st.posEnd : x.value.length;
    const pre = x.value.slice(0, a), lead = pre && !pre.endsWith('\n') ? '\n' : '';
    x.value = pre + lead + snip + x.value.slice(b); o.st.text = x.value;
    const pos = (pre + lead + snip).length; x.focus(); x.setSelectionRange(pos, pos); o.st.pos = o.st.posEnd = pos;
  };
  A.sesSave = (id, el) => {
    const o = ovOf(el), st = o.st, r = window.MHParse.parse(st.text);
    const name = st.name.trim() || (r.sessions[0] && r.sessions[0].name) || '';
    if (!name) return toast('Give the session a name');
    if (r.sessions.length > 1) return toast('This text has several sessions. Use Import instead.');
    const old = id ? byId('Sessions', id) : null;
    const row = Object.assign({}, old || { id: uid(), created: Date.now(), rating: 0, comments: [] }, { name, summary: st.summary.trim().slice(0, 80), tags: st.tags.split(',').map(x => x.trim()).filter(Boolean), text: st.text });
    const textChanged = !old || old.text !== st.text, ownSummary = !!old && st.summary.trim() !== (old.summary || '').trim();
    if (textChanged) row.minutes = 0;   // until the AI re-estimates it
    write({ t: 'Sessions', row });
    closeOv(o); toast('Saved');
    if (textChanged && HAS_AI) describe('# ' + name + '\n' + st.text).then(ds => {
      const d = (ds || [])[0], cur = byId('Sessions', row.id);
      if (!d || !cur || cur.text !== row.text) return;
      write({ t: 'Sessions', row: Object.assign({}, cur, { minutes: +d.minutes || 0, summary: ownSummary || !d.summary ? cur.summary : d.summary, tags: cur.tags && cur.tags.length ? cur.tags : d.tags || [] },sessionMeta(d)) });
    });
  };

  // ----- import: paste anything, the AI writes it in the session format, preview, save -----
  A.sesImport = () => {
    if(W()&&W().trackUsage)W().trackUsage('features.session_builder');
    const st = { raw: '', text: '', step: 'paste', note: '', mode: LS.get('addMode', 'ai') === 'form' ? 'form' : 'ai', form: newForm() };
    const o = openOv({
      full: true,
      render: () => {
        const tog = `<div class="seg" style="margin-top:0"><button class="${st.mode === 'ai' ? 'on' : ''}" data-pa="addMode" data-pv="ai">${ic('spark', 15)} AI</button><button class="${st.mode === 'form' ? 'on' : ''}" data-pa="addMode" data-pv="form">Form</button></div>`;
        if (st.step === 'paste' && st.mode === 'form') return `<div class="fbar"><button class="btn ghost sm" data-pa="closeOv">Cancel</button><div class="t">New session</div><button class="btn sm" data-pa="formBuild">Preview</button></div>
          <div class="fbody">${tog}${formHTML(st.form)}</div>`;
        if (st.step === 'paste') return `<div class="fbar"><button class="btn ghost sm" data-pa="closeOv">Cancel</button><div class="t">New session</div><button class="btn sm" data-pa="impBuild">${HAS_AI ? 'Build' : 'Preview'}</button></div>
          <div class="fbody">${tog}<div class="hint">${HAS_AI ? 'Describe the session in your own words, or paste a coach’s program, notes or a class. Several days at once is fine. It gets built for you to preview before saving.' : 'The AI builder is not switched on yet. Use Form, or paste a workout written in the session format.'}</div>
          <textarea id="pgImpText" style="margin-top:14px;min-height:50vh" placeholder="${HAS_AI ? 'e.g. Squat 5x5 at 225, then 3 rounds of 10 pushups / 15 swings with 53lb. Finish with a 12 min EMOM...' : '# Session name&#10;## Warm-up&#10;...'}">${esc(st.raw)}</textarea></div>`;
        const r = window.MHParse.parse(st.text);
        return `<div class="fbar"><button class="btn ghost sm" data-pa="impBack">Back</button><div class="t">Preview</div><button class="btn sm" data-pa="impSave">Save ${r.sessions.length}</button></div>
          <div class="fbody">${st.note ? `<div class="hint" style="margin-top:0">${esc(st.note)}</div>` : ''}
          ${r.sessions.map((s, i) => `<div class="card"><div class="fmt">Session ${i + 1}</div><h3 style="margin-top:4px">${esc(s.name || 'Untitled session')}</h3>${(d => `<div class="small muted">${esc(cap1(d.summary || autoSummary(s)))} | ~${d.minutes || estMin(s)} min</div>${(d.tags || s.tags || []).length ? `<div class="chips" style="margin-top:8px">${(d.tags || s.tags).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}`)((st.details || [])[i] || {})}
            ${s.warnings.length ? `<div class="hint warn">Not understood (kept as notes):<br>${s.warnings.map(w => `Line ${w.line}: “${esc(w.text)}”`).join('<br>')}</div>` : ''}
            ${sessionBody(s)}</div>`).join('') || '<div class="empty">Nothing found to import.</div>'}
          <div class="btns"><button class="btn gray sm" data-pa="impEdit">Edit the text</button></div>
          <div class="pubnote">Saved sessions are visible to everyone in the group.</div></div>`;
      },
      after: o => {
        const x = o.box.querySelector('#pgImpText'); if (x) x.oninput = () => st.raw = x.value;
        o.box.querySelectorAll('[data-ff]').forEach(i => { const ev = i.tagName === 'SELECT' ? 'onchange' : 'oninput'; i[ev] = () => { formSet(st.form, i.dataset.ff, i.value); if (/\.type$/.test(i.dataset.ff)) o.redraw(); }; });
      }
    });
    o.st = st;
  };
  A.addMode = (v, el) => { const o = ovOf(el); o.st.mode = v; LS.set('addMode', v); o.redraw(); };

  // ----- the form builder: blocks of a type, each with movement rows; writes the session text -----
  const FTYPES = {
    sets: { l: 'Sets', p: [['c', 'Rest', '2:00']], q: '5x5', n: 'Back Squat', ld: '225 lb' },
    superset: { l: 'Superset', p: [['a', 'Rounds', '3'], ['c', 'Rest', '90s']], q: '8-10', n: 'Pull-up', ld: '' },
    circuit: { l: 'Circuit', p: [['a', 'Rounds', '3'], ['c', 'Rest', '60s']], q: '10', n: 'Push-up', ld: '' },
    emom: { l: 'EMOM', p: [['a', 'Minutes', '12']], q: '12', n: 'Kettlebell Swing', ld: '24kg' },
    amrap: { l: 'AMRAP', p: [['a', 'Minutes', '12']], q: '5', n: 'Pull-up', ld: '' },
    fortime: { l: 'For time', p: [['a', 'Rounds or reps', '21-15-9'], ['c', 'Time cap', '10:00']], q: '', n: 'Thruster', ld: '95 lb' },
    intervals: { l: 'Intervals', p: [['a', 'Rounds', '6'], ['b', 'Work', '30s'], ['c', 'Rest', '90s']], q: '', n: 'Row', ld: '' },
    tabata: { l: 'Tabata', p: [], q: '', n: 'Air Bike', ld: '' },
    steady: { l: 'Steady', p: [['a', 'Time', '30:00'], ['b', 'Target', 'zone 2']], q: '', n: 'Bike', ld: '' }
  };
  const FSECS = ['Warm-up', 'Main', 'Conditioning', 'Cool-down'];
  const newRow = () => ({ q: '', n: '', l: '' });
  const newBlock = (type = 'sets', sec = 'Main') => ({ type, sec, a: '', b: '', c: '', rows: [newRow()] });
  function newForm() { return { name: '', blocks: [newBlock()] }; }
  function formSet(f, key, val) {
    const k = key.split('.');
    if (k[0] === 'name') f.name = val;
    else if (k.length === 2) f.blocks[+k[0]][k[1]] = val;
    else f.blocks[+k[0]].rows[+k[1]][k[2]] = val;
  }
  function formHTML(f) {
    const inp = (key, val, ph, extra = '') => `<input data-ff="${key}" value="${esc(val)}" placeholder="${esc(ph)}" ${extra}>`;
    return `<div class="lbl">Session</div>${inp('name', f.name, HAS_AI ? 'Name (optional: the AI can name it)' : 'Name, e.g. Leg day')}
      ${HAS_AI ? '<div class="small muted" style="margin-top:6px">The AI adds the description, time estimate and tags when you preview.</div>' : ''}
      ${f.blocks.map((b, i) => {
        const T = FTYPES[b.type];
        return `<div class="card" style="margin-top:12px"><div class="row" style="gap:8px">
            <select data-ff="${i}.type" class="grow">${Object.keys(FTYPES).map(k => `<option value="${k}"${k === b.type ? ' selected' : ''}>${FTYPES[k].l}</option>`).join('')}</select>
            <select data-ff="${i}.sec" class="grow">${FSECS.map(x => `<option${x === b.sec ? ' selected' : ''}>${x}</option>`).join('')}</select>
            <button class="ibtn" data-pa="fbDel" data-pv="${i}" aria-label="Remove block">${ic('close', 18)}</button></div>
          ${T.p.length ? `<div class="row" style="gap:8px;margin-top:8px">${T.p.map(([k, l, ph]) => `<label class="col grow" style="gap:2px"><span class="small muted">${l}</span>${inp(i + '.' + k, b[k], ph)}</label>`).join('')}</div>` : ''}
          <div class="small muted" style="margin-top:10px">${b.type === 'sets' ? 'Exercise · sets x reps · weight' : 'Reps or amount · movement · weight'}</div>
          ${b.rows.map((r, j) => `<div class="row" style="gap:6px;margin-top:6px">${b.type === 'sets' || b.type === 'superset'
            ? inp(`${i}.${j}.n`, r.n, T.n, 'style="flex:2"') + inp(`${i}.${j}.q`, r.q, T.q || 'reps', 'style="flex:1"')
            : inp(`${i}.${j}.q`, r.q, T.q || 'amount', 'style="flex:1"') + inp(`${i}.${j}.n`, r.n, T.n, 'style="flex:2"')}${inp(`${i}.${j}.l`, r.l, T.ld || 'weight', 'style="flex:1"')}
            ${b.rows.length > 1 ? `<button class="ibtn" data-pa="fbRowDel" data-pv="${i}.${j}" aria-label="Remove">${ic('close', 16)}</button>` : ''}</div>`).join('')}
          <button class="btn ghost sm" style="margin-top:8px" data-pa="fbRow" data-pv="${i}">${ic('plus', 15)}Movement</button></div>`;
      }).join('')}
      <button class="btn gray block" style="margin-top:12px" data-pa="fbAdd">${ic('plus', 18)}Add a block</button>`;
  }
  /** The form as session text (the same format the AI writes and the parser reads). */
  function formText(f) {
    const out = [], v = (b, k) => (b[k] || '').trim() || (FTYPES[b.type].p.find(p => p[0] === k) || [])[2] || '';
    let sec = '';
    f.blocks.forEach(b => {
      const rows = b.rows.filter(r => r.n.trim() || r.q.trim());
      if (!rows.length) return;
      if (b.sec !== sec) { out.push((out.length ? '\n' : '') + '## ' + b.sec); sec = b.sec; }
      const ld = r => r.l.trim() ? ' @ ' + r.l.trim() : '';
      const step = r => '- ' + [r.q.trim(), r.n.trim()].filter(Boolean).join(' ') + ld(r);
      const rest = (b.c || '').trim();
      switch (b.type) {
        case 'sets': rows.forEach(r => out.push([r.n.trim() || 'Exercise', r.q.trim()].filter(Boolean).join(' ') + ld(r) + (rest ? ' rest ' + rest : ''))); return;
        case 'superset': out.push(`Superset x${v(b, 'a')}` + (rest ? ' rest ' + rest : '')); rows.forEach((r, j) => out.push(`- ${String.fromCharCode(65 + (j >> 3))}${j % 8 + 1} ` + [r.n.trim(), r.q.trim()].filter(Boolean).join(' ') + ld(r))); return;
        case 'circuit': out.push(`Circuit ${v(b, 'a')} rounds` + (rest ? ' rest ' + rest : '')); break;
        case 'emom': out.push('EMOM ' + v(b, 'a')); break;
        case 'amrap': out.push('AMRAP ' + v(b, 'a')); break;
        case 'fortime': { const a = v(b, 'a'); out.push((/^\d+$/.test(a) ? a + ' rounds' : a) + ' for time' + (rest ? ' cap ' + rest : '')); break; }
        case 'intervals': out.push(`Intervals ${v(b, 'a')} x ${v(b, 'b')} on / ${v(b, 'c')} off`); break;
        case 'tabata': out.push('Tabata'); break;
        case 'steady': out.push(('Steady ' + v(b, 'a') + ' ' + (b.b || '').trim()).trim()); break;
      }
      rows.forEach(r => out.push(step(r)));
    });
    return out.join('\n');
  }
  A.fbAdd = (v, el) => { const o = ovOf(el), bl = o.st.form.blocks, last = bl[bl.length - 1]; bl.push(newBlock(last ? last.type : 'sets', last ? last.sec : 'Main')); o.redraw(); };
  A.fbDel = (i, el) => { const o = ovOf(el), bl = o.st.form.blocks; bl.splice(+i, 1); if (!bl.length) bl.push(newBlock()); o.redraw(); };
  A.fbRow = (i, el) => { const o = ovOf(el); o.st.form.blocks[+i].rows.push(newRow()); o.redraw(); };
  A.fbRowDel = (k, el) => { const o = ovOf(el), [i, j] = k.split('.').map(Number); o.st.form.blocks[i].rows.splice(j, 1); o.redraw(); };
  A.formBuild = async (v, el) => {
    const o = ovOf(el), st = o.st, f = st.form;
    if (!f.name.trim() && !HAS_AI) return toast('Give the session a name');
    const body = formText(f);
    if (!body) return toast('Add at least one movement');
    if (o.busy) return; o.busy = true;
    let details = null;
    try { if (HAS_AI) { toast('Writing the description…'); details = await describe((f.name.trim() ? '# ' + f.name.trim() + '\n' : '') + body); } } finally { o.busy = false; }
    const d = (details || [])[0] || {};
    const name = f.name.trim() || d.name || '';
    if (!name) return toast('Give the session a name');
    st.text = '# ' + name + '\n' + body;
    st.details = [d];
    st.note = HAS_AI && !details ? 'The description could not be written right now; a simple one is shown.' : '';
    st.step = 'preview'; o.redraw(); o.box.scrollTop = 0;
  };
  A.impBuild = async (v, el) => {
    const o = ovOf(el), st = o.st;
    if (!st.raw.trim()) return toast('Paste a workout first');
    if (!HAS_AI) { st.text = st.raw; st.note = ''; st.step = 'preview'; o.redraw(); return; }
    toast('Building your sessions…');
    const j = await W().api('progImport', { text: st.raw });
    if (!j) return;
    if (j.noAi) { HAS_AI = false; st.text = st.raw; st.note = 'The AI is not set up, so this was read as written.'; }
    else { st.text = j.text; st.note = j.note || ''; st.details = j.sessions || []; }
    st.step = 'preview'; o.redraw(); o.box.scrollTop = 0;
  };
  A.impBack = (v, el) => { const o = ovOf(el); o.st.step = 'paste'; o.redraw(); };
  A.impEdit = (v, el) => {
    const o = ovOf(el), st = o.st;
    ask({ title: 'Edit the session text', input: { area: true, value: st.text }, buttons: [{ label: 'Update preview', v: 'ok' }] }).then(r => { if (r) { st.text = r.text; o.redraw(); } });
  };
  A.impSave = async (v, el) => {
    const o = ovOf(el), text = o.st.text;
    const parts = []; let cur = null;
    text.replace(/\r/g, '').split('\n').forEach(line => {
      const m = line.trim().match(/^#\s*(?!#)(.*)$/);
      if (m) { cur = { name: m[1].replace(/^session\s*:\s*/i, '').trim(), lines: [] }; parts.push(cur); }
      else { if (!cur) { cur = { name: '', lines: [] }; parts.push(cur); } cur.lines.push(line); }
    });
    const ops = [], mk = new Set(S.Sessions.concat(SHARED).map(s => sessionKey(s.text)));
    let same = 0;
    parts.filter(p => p.name || p.lines.join('').trim()).forEach((p, i) => {
      const body = p.lines.join('\n').trim(), ps = window.MHParse.parse(body).sessions[0] || { tags: [] };
      const textOnly = body.split('\n').filter(l => !/^\s*tags?\s*:/i.test(l)).join('\n');
      const k = sessionKey(textOnly);
      if (mk.has(k)) { same++; return; }   // the group already has this one: one session, one history
      mk.add(k);
      const d = (o.st.details || [])[i] || {};
      ops.push({ t: 'Sessions', row: { id: uid() + i, name: p.name || d.name || 'Imported session ' + (i + 1), summary: String(d.summary || '').slice(0, 80), minutes: +d.minutes || 0,
        tags: (d.tags && d.tags.length ? d.tags : ps.tags) || [], text: textOnly, rating: 0, comments: [], created: Date.now(), ...sessionMeta(d) } });
    });
    if (!ops.length && !same) return toast('Nothing to save');
    if (ops.length) write(ops);
    closeOv(o);
    toast(`Saved ${ops.length} session${ops.length === 1 ? '' : 's'}` + (same ? ` · ${same} already in the library` : ''));
  };

  // ----- import workout plan: the AI builds sessions, blocks and the weeks from any text; preview, then save all -----
  const nextMonday = () => addDays(mondayOf(today()), 7);
  A.planImport = () => {
    if(W()&&W().trackUsage)W().trackUsage('features.plan_builder');
    const st = { raw: '', step: 'paste', plan: null, start: nextMonday(), busy: false };
    const o = openOv({
      full: true,
      render: () => {
        if (st.step === 'paste') return `<div class="fbar"><button class="btn ghost sm" data-pa="closeOv">Cancel</button><div class="t">Import workout plan</div><button class="btn sm" data-pa="planBuild">Build</button></div>
          <div class="fbody">${HAS_AI ? '' : '<div class="hint warn" style="margin-top:0">The AI builder is not switched on yet.</div>'}
          <textarea id="pgPlanText" style="min-height:62vh" placeholder="Paste a whole program or describe one: a coach’s 4-week plan, a spreadsheet, notes. e.g. 8 weeks, 4 days a week, heavy squat and bench on Mon and Thu, kettlebell conditioning on Tue, long run Sat...">${esc(st.raw)}</textarea></div>`;
        const P = st.plan, weeks = P.weeks;
        const clash = weeks.some((_, k) => weekRow(addDays(st.start, 7 * k)));
        return `<div class="fbar"><button class="btn ghost sm" data-pa="planBack">Back</button><div class="t">Preview</div><button class="btn sm" data-pa="planSave">Save plan</button></div>
          <div class="fbody">${P.note ? `<div class="hint" style="margin-top:0">${esc(P.note)}</div>` : ''}
          <div class="card"><div class="fmt">Starts</div><div class="row" style="gap:8px;margin-top:6px"><button class="ibtn" data-pa="planStart" data-pv="-7" aria-label="Earlier week">${ic('back')}</button><b class="grow" style="text-align:center">Week of ${esc(fmtMD(st.start))}</b><button class="ibtn" data-pa="planStart" data-pv="7" aria-label="Later week">${ic('chev')}</button></div>
            <div class="small muted" style="margin-top:6px">${weeks.length} week${weeks.length === 1 ? '' : 's'} · through ${esc(fmtMD(addDays(st.start, 7 * Math.max(0, weeks.length - 1) + 6)))}</div>
            ${clash ? '<div class="hint warn">Some of these weeks already have a plan. Saving replaces it.</div>' : ''}</div>
          <div class="lbl">Blocks (${P.blocks.length})</div>
          ${P.blocks.map(b => `<div class="card"><b>${esc(b.name)}</b><div class="small muted" style="margin-top:2px">${weeks.filter(w => norm(w) === norm(b.name)).length || 0} week${weeks.filter(w => norm(w) === norm(b.name)).length === 1 ? '' : 's'}</div>
            ${b.days.map((d, i) => `<div class="row" style="gap:8px;margin-top:6px;align-items:flex-start"><span class="small muted" style="width:34px">${DN[i]}</span><span class="small grow">${d.length ? d.map(r => esc(((P.sessions.find(x => x.ref === r) || {}).name) || r)).join(' · ') : '<span class="muted">Rest</span>'}</span></div>`).join('')}</div>`).join('')}
          <div class="lbl">Sessions (${P.sessions.length})</div>
          ${P.sessions.map(x => { const pp = window.MHParse.parse(x.text).sessions[0] || {}; return `<div class="card"><b>${esc(x.name)}</b><div class="small muted">${esc(cap1(x.summary || autoSummary(pp)))} | ~${x.minutes || estMin(pp)} min</div></div>`; }).join('')}
          <div class="pubnote">Saved sessions are visible to everyone in the group.</div></div>`;
      },
      after: o => { const x = o.box.querySelector('#pgPlanText'); if (x) x.oninput = () => st.raw = x.value; }
    });
    o.st = st;
  };
  A.planBack = (v, el) => { const o = ovOf(el); o.st.step = 'paste'; o.redraw(); };
  A.planStart = (v, el) => { const o = ovOf(el); o.st.start = addDays(o.st.start, +v); o.redraw(); };
  A.planBuild = async (v, el) => {
    const o = ovOf(el), st = o.st;
    if (st.busy) return;
    if (!st.raw.trim()) return toast('Paste or describe the plan first');
    if (!HAS_AI) return toast('The AI builder is not switched on yet');
    st.busy = true; toast('Building your plan. This can take a minute…');
    let j; try { j = await W().api('progPlan', { text: st.raw }); } finally { st.busy = false; }
    if (!j) return;
    if (j.noAi) { HAS_AI = false; return toast('The AI builder is not switched on yet'); }
    // each session keeps its own name (from its "#" heading)
    j.sessions.forEach(x => { const m = x.text.match(/^\s*#\s*(?!#)(.*)$/m); x.name = (m && m[1].replace(/^session\s*:\s*/i, '').trim()) || x.ref; });
    st.plan = j; st.step = 'preview'; o.redraw(); o.box.scrollTop = 0;
  };
  A.planSave = async (v, el) => {
    const o = ovOf(el), st = o.st, P = st.plan, ops = [], ids = {}, mk = new Map();
    S.Sessions.concat(SHARED).forEach(x => mk.set(sessionKey(x.text), x.id));
    P.sessions.forEach((x, i) => {
      const lines = x.text.replace(/\r/g, '').split('\n'), h = lines.findIndex(l => /^\s*#\s*(?!#)/.test(l));
      const body = lines.filter((l, k) => k !== h).join('\n').trim(), ps = window.MHParse.parse(x.text).sessions[0] || { tags: [] };
      const textOnly = body.split('\n').filter(l => !/^\s*tags?\s*:/i.test(l)).join('\n'), k = sessionKey(textOnly);
      if (mk.has(k)) { ids[x.ref] = mk.get(k); return; }   // already in the library: reuse it
      const id = uid() + i; ids[x.ref] = id; mk.set(k, id);
      ops.push({ t: 'Sessions', row: { id, name: x.name, summary: x.summary, minutes: +x.minutes || 0, tags: x.tags && x.tags.length ? x.tags : ps.tags || [], text: textOnly, rating: 0, comments: [], created: Date.now(), ...sessionMeta(x) } });
    });
    const bids = {};
    P.blocks.forEach((b, i) => { const id = uid() + 'b' + i; bids[norm(b.name)] = id; ops.push({ t: 'Blocks', row: { id, name: b.name, days: b.days.map(d => d.map(r => ids[r]).filter(Boolean)) } }); });
    let placed = 0;
    P.weeks.forEach((w, k) => { const bid = bids[norm(w)]; if (!bid) return; ops.push(...fillWeekOps(addDays(st.start, 7 * k), bid)); placed++; });
    closeOv(o); toast('Saving your plan…');
    const r = await write(ops);
    PSUB = 'planner'; LS.set('psub', 'planner'); PW = st.start; render();
    toast(r && r.refused && r.refused.length ? 'Saved, but some parts were refused' : `Plan saved: ${P.sessions.length} sessions, ${P.blocks.length} block${P.blocks.length === 1 ? '' : 's'}, ${placed} week${placed === 1 ? '' : 's'}`);
  };

  // ----- maxes (turn % loads into weights) -----
  A.maxes = () => {
    const o = openOv({
      full: true, live: true,
      render: () => `<div class="fbar"><button class="ibtn" data-pa="closeOv">${ic('back')}</button><div class="t">Your maxes</div><span style="width:40px"></span></div>
        <div class="fbody"><div class="hint" style="margin-top:0">Used to turn loads like “@ 75%” or “@ 85% TM” into weights. Training max (TM) defaults to 90% of your 1 rep max.</div>
        ${S.Maxes.slice().sort((a, b) => a.exercise.localeCompare(b.exercise)).map(m => `<div class="card row"><div class="grow"><b>${esc(m.exercise)}</b><div class="small muted">1RM ${esc(m.oneRm || '–')} ${UNIT()}${m.tm ? ' · TM ' + esc(m.tm) : ''}</div></div><button class="btn ghost sm" data-pa="maxDel" data-pv="${m.id}">Remove</button></div>`).join('') || '<div class="empty">None yet.</div>'}
        <div class="lbl">Add or update</div><input id="pgMxEx" placeholder="Exercise, e.g. Back Squat"><div class="row" style="margin-top:8px"><input id="pgMx1" inputmode="decimal" placeholder="1 rep max (${UNIT()})"><input id="pgMxT" inputmode="decimal" placeholder="Training max (optional)"></div>
        <button class="btn block" style="margin-top:12px" data-pa="maxAdd">Save</button></div>`
    });
    return o;
  };
  A.maxAdd = (v, el) => {
    const b = ovOf(el).box, ex = b.querySelector('#pgMxEx').value.trim(), one = b.querySelector('#pgMx1').value.trim(), tm = b.querySelector('#pgMxT').value.trim();
    if (!ex || (!one && !tm)) return toast('Enter the exercise and a max');
    const old = S.Maxes.find(m => norm(m.exercise) === norm(ex));
    write({ t: 'Maxes', row: { id: old ? old.id : uid(), exercise: ex, oneRm: one, tm } });
  };
  A.maxDel = id => write({ t: 'Maxes', del: id });

  // ----- blocks -----
  const weeksUsing = id => S.PlanWeeks.filter(w => w.blockId === id).length;
  function planItem(x, d, attrs) {
    if (x === 'rest') return `<div class="pitem rest tap" ${attrs}><span class="bar"></span><div class="grow"><div class="n muted">Rest day</div></div></div>`;
    const s = sesById(x);
    if (!s) return '';
    const st = d ? dayStatus(d, x) : '';
    return `<div class="pitem ${st} tap" ${attrs}><span class="bar"></span><div class="grow"><div class="n ell">${esc(s.name)}</div><div class="m">~${minsOf(s)} min${st === 'done' ? ' · done' : ''}</div></div>${st === 'done' ? `<span style="color:var(--green)">${ic('check', 20)}</span>` : ic('chev', 18)}</div>`;
  }
  function vBlocks() {
    return `<div class="small muted" style="margin:14px 2px 0">A block is a reusable week of sessions. Fill planner weeks with it; linked weeks change when the block changes.</div>
      <button class="btn block sm" style="margin-top:12px" data-pa="blockNew">${ic('plus', 18)}New block</button>
      ${S.Blocks.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(b => {
        const n = b.days.reduce((a, d) => a + d.filter(x => x !== 'rest').length, 0), wk = weeksUsing(b.id);
        return `<div class="card tap" data-pa="blockOpen" data-pv="${b.id}"><div class="row"><h3 class="grow">${esc(b.name)}</h3><span class="small muted">${n} session${n === 1 ? '' : 's'}</span></div>
          <div class="blockdays">${b.days.map((d, i) => `<div class="${d.some(x => x !== 'rest') ? 'has' : ''}">${DN[i][0]}${d.filter(x => x !== 'rest').length > 1 ? '·' + d.filter(x => x !== 'rest').length : ''}</div>`).join('')}</div>
          ${wk ? `<div class="small muted" style="margin-top:10px">Used by ${wk} planner week${wk === 1 ? '' : 's'}</div>` : ''}</div>`;
      }).join('') || `<div class="empty"><b>No blocks yet</b>Build a week here, or plan a week in the Planner and save it as a block.</div>`}`;
  }
  A.blockNew = () => blockEditor(null);
  A.blockOpen = id => blockEditor(id);
  function blockEditor(id) {
    const b = id ? byId('Blocks', id) : null;
    const st = { name: b ? b.name : 'Block ' + (S.Blocks.length + 1), days: b ? b.days.map(d => d.slice()) : [[], [], [], [], [], [], []] };
    const o = openOv({
      full: true,
      render: () => `<div class="fbar"><button class="btn ghost sm" data-pa="closeOv">Cancel</button><div class="t">${id ? 'Edit block' : 'New block'}</div>${id ? `<button class="ibtn" data-pa="blockMenu" data-pv="${id}">${ic('menu')}</button>` : ''}<button class="btn sm" data-pa="blockSave" data-pv="${id || ''}">Save</button></div>
        <div class="fbody"><input id="pgBkName" value="${esc(st.name)}" placeholder="Block name" style="font-size:20px;font-weight:700">
        ${id && weeksUsing(id) ? `<div class="small muted" style="margin-top:8px">Saving changes ${weeksUsing(id)} linked planner week${weeksUsing(id) === 1 ? '' : 's'} from today on.</div>` : ''}
        ${st.days.map((d, i) => `<div class="day"><div class="dh"><b>${DFULL[i]}</b><button class="chip" data-pa="blockAdd" data-pv="${i}">${ic('plus', 14)}Add</button></div>
          ${d.map((x, j) => planItem(x, null, `data-pa="blockItem" data-pv="${i}|${j}"`)).join('') || '<div class="small dim" style="padding:0 2px 6px">Nothing</div>'}</div>`).join('')}</div>`,
      after: o => { const n = o.box.querySelector('#pgBkName'); n.oninput = () => st.name = n.value; }
    });
    o.st = st; o.bid = id;
  }
  A.blockAdd = async (i, el) => { const o = ovOf(el), v = await pickSession({ rest: true }); if (!v) return; const d = o.st.days[+i]; o.st.days[+i] = v === 'rest' ? ['rest'] : d.filter(x => x !== 'rest').concat([v]); o.redraw(); };
  A.blockItem = (v, el) => {
    const o = ovOf(el), [i, j] = v.split('|').map(Number);
    A.blockMv = w => { const [a, b, d] = w.split('|').map(Number), arr = o.st.days[a]; if (b + d < 0) return; [arr[b], arr[b + d]] = [arr[b + d], arr[b]]; o.redraw(); };
    A.blockRm = w => { const [a, b] = w.split('|').map(Number); o.st.days[a].splice(b, 1); o.redraw(); };
    menu('', [{ label: 'Move up', a: 'blockMv', v: `${i}|${j}|-1` }, { label: 'Remove', a: 'blockRm', v: `${i}|${j}`, danger: true }]);
  };
  A.blockSave = async (id, el) => {
    const o = ovOf(el), st = o.st; if (!st.name.trim()) return toast('Name the block');
    const ops = id ? snapshotPastOps(id) : [];
    const old = id ? byId('Blocks', id) : null;
    ops.push({ t: 'Blocks', row: Object.assign({}, old || { id: uid() }, { name: st.name.trim(), days: st.days }) });
    closeOv(o); await write(ops); toast('Block saved');
  };
  A.blockMenu = id => menu('', [{ label: 'Duplicate', a: 'blockDup', v: id }, { label: 'Delete', a: 'blockDel', v: id, danger: true }]);
  A.blockDup = id => { const b = byId('Blocks', id); write({ t: 'Blocks', row: { id: uid(), name: b.name + ' (copy)', days: b.days.map(d => d.slice()) } }); closeOv(OV.find(o => o.bid === id)); toast('Duplicated'); };
  A.blockDel = async id => {
    const b = byId('Blocks', id), wk = S.PlanWeeks.filter(w => w.blockId === id);
    const r = await ask({ title: `Delete ${b.name}?`, body: wk.length ? `${wk.length} planner week${wk.length === 1 ? '' : 's'} keep their sessions and become unlinked.` : '', buttons: [{ label: 'Cancel', v: 'no', cls: 'gray' }, { label: 'Delete', v: 'yes', cls: 'danger' }] });
    if (!r || r.v !== 'yes') return;
    const ops = []; wk.forEach(w => ops.push(...unlinkOps(w.id))); ops.push({ t: 'Blocks', del: id });
    closeOv(OV.find(o => o.bid === id)); await write(ops);
  };

  // ----- planner -----
  function vPlanner() {
    const mon = PW, T = today(), w = weekRow(mon), b = w && byId('Blocks', w.blockId);
    const changed = b ? [0, 1, 2, 3, 4, 5, 6].filter(i => isChanged(addDays(mon, i))).length : 0;
    const label = mon === mondayOf(T) ? 'This week' : mon === addDays(mondayOf(T), 7) ? 'Next week' : mon === addDays(mondayOf(T), -7) ? 'Last week' : 'Week of ' + fmtMD(mon);
    let html = `<div class="weekbar" style="margin-top:12px"><button class="ibtn" data-pa="pweek" data-pv="-7" aria-label="Previous week">${ic('back', 20)}</button>
        <div class="wk"><b>${label}</b><span>${fmtMD(mon)} – ${fmtMD(addDays(mon, 6))}</span></div>
        <button class="ibtn" data-pa="pweek" data-pv="7" aria-label="Next week">${ic('chev', 20)}</button></div>
      <div class="linkline">${b ? `${ic('link', 15)}<span>Linked to <b>${esc(b.name)}</b>${changed ? ` · ${changed} day${changed > 1 ? 's' : ''} changed` : ''}</span><span style="width:100%;padding-left:21px;margin-top:-2px">Changes when the block changes · <a data-pa="unlinkWeek">Unlink</a></span>` : 'Not linked to a block. Fill it with a block, or add sessions day by day. Planned sessions show in your feed on the day.'}</div>
      <div class="btns" style="margin-top:10px"><button class="btn gray sm" data-pa="fillWeek">Fill with block</button><button class="btn gray sm" data-pa="copyWeek">Copy to next week</button></div>`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i), items = planFor(d), ch = isChanged(d);
      html += `<div class="day ${d === T ? 'today' : ''}"><div class="dh"><b>${DN[i]}</b><span class="d">${fmtMD(d)}</span>${ch ? '<span class="chip orange" style="margin-left:0;font-size:11px;padding:3px 8px">changed</span>' : ''}<button class="chip" data-pa="dayAdd" data-pv="${d}">${ic('plus', 14)}Add</button></div>
        ${items.map((x, j) => planItem(x, d, `data-pa="dayItem" data-pv="${d}|${j}"`)).join('')}</div>`;
    }
    return html + `<div class="btns" style="margin-top:18px"><button class="btn gray sm" data-pa="fillMany">Fill several weeks</button></div>`;
  }
  A.pweek = n => { PW = addDays(PW, +n); render(); };
  A.dayAdd = async d => { const v = await pickSession({ title: 'Add to ' + fmtD(d), rest: true }); if (!v) return; const cur = planFor(d); await editDays({ [d]: v === 'rest' ? ['rest'] : cur.filter(x => x !== 'rest').concat([v]) }); };
  A.dayItem = v => {
    const [d, j] = v.split('|'), x = planFor(d)[+j], s = sesById(x);
    if (s) return A.sesOpen(x, null, null, { d, j: +j });
    menu('Rest day', [{ label: 'Move to another day', a: 'dayMove', v }, { label: 'Remove from this day', a: 'dayRemove', v, danger: true }]);
  };
  A.dayRemove = v => { const [d, j] = v.split('|'), items = planFor(d); items.splice(+j, 1); return editDays({ [d]: items }); };
  A.dayReset = d => write({ t: 'PlanDays', del: d });
  A.dayMove = v => {
    const [d, j] = v.split('|'), mon = mondayOf(d);
    menu('Move to', [0, 1, 2, 3, 4, 5, 6].map(i => addDays(mon, i)).filter(x => x !== d).map(x => ({ label: fmtD(x), a: 'dayMoveTo', v: `${d}|${j}|${x}` })));
  };
  A.dayMoveTo = v => {
    OV.filter(o => o.full && !o.prog).forEach(o => closeOv(o));
    const [d, j, to] = v.split('|'), from = planFor(d), x = from.splice(+j, 1)[0];
    editDays({ [d]: from, [to]: planFor(to).filter(y => y !== 'rest' || x === 'rest').concat([x]) });
  };
  A.copyWeek = async () => {
    const next = addDays(PW, 7), ch = {};
    for (let i = 0; i < 7; i++) { const items = planFor(addDays(PW, i)); if (items.length) ch[addDays(next, i)] = items; }
    if (!Object.keys(ch).length) return toast('Nothing planned this week');
    await write(Object.keys(ch).map(d => ({ t: 'PlanDays', row: { id: d, date: d, items: ch[d] } })));
    PW = next; render(); toast('Copied to next week');
  };
  A.fillWeek = () => {
    if (!S.Blocks.length) return toast('Make a block first (Blocks)');
    menu('Fill this week with', S.Blocks.map(b => ({ label: b.name, a: 'fillWeekGo', v: b.id })));
  };
  A.fillWeekGo = async id => {
    await write(fillWeekOps(PW, id));
    const b = byId('Blocks', id);
    ask({ title: `Week filled with ${b.name}`, body: `This week will now change whenever ${esc(b.name)} changes, unless you unlink it.` });
  };
  A.unlinkWeek = async () => { await write(unlinkOps(PW)); toast('Unlinked. This week keeps its sessions.'); };
  A.clearWeek = async () => {
    const r = await ask({ title: 'Clear this week?', body: 'Removes planned sessions from today on. Past days and finished workouts stay.', buttons: [{ label: 'Cancel', v: 'no', cls: 'gray' }, { label: 'Clear', v: 'yes', cls: 'danger' }] });
    if (!r || r.v !== 'yes') return;
    const T = today(), ops = [];
    for (let i = 0; i < 7; i++) { const d = addDays(PW, i); if (d < T) { if (!dayRow(d)) ops.push({ t: 'PlanDays', row: { id: d, date: d, items: planFor(d) } }); } else ops.push({ t: 'PlanDays', del: d }); }
    if (weekRow(PW)) ops.push({ t: 'PlanWeeks', del: PW });
    write(ops);
  };
  A.saveAsBlock = async () => {
    const r = await ask({ title: 'Save week as block', input: { ph: 'Block name', value: 'Block ' + (S.Blocks.length + 1) }, buttons: [{ label: 'Save', v: 'ok' }] });
    if (!r || !r.text) return;
    const id = uid(), days = [0, 1, 2, 3, 4, 5, 6].map(i => planFor(addDays(PW, i)));
    applyOp({ t: 'Blocks', row: { id, name: r.text, days } });
    await write([{ t: 'Blocks', row: { id, name: r.text, days } }].concat(fillWeekOps(PW, id)));
    ask({ title: `Saved as ${r.text}`, body: `This week is now linked to ${esc(r.text)} and will change whenever it changes, unless you unlink it.` });
  };
  A.fillMany = () => {
    if (!S.Blocks.length) return toast('Make a block first (Blocks)');
    const st = { seq: [], start: PW, repeat: 1 };
    const weeks = []; for (let i = -1; i < 26; i++) weeks.push(addDays(PW, i * 7));
    const o = openOv({
      render: () => {
        const n = st.seq.length * st.repeat, end = n ? addDays(st.start, (n - 1) * 7 + 6) : null;
        return `<h2>Fill several weeks</h2><div class="small muted">Tap blocks in the order you want them. Each week stays linked to its block.</div>
          <div class="lbl">Blocks</div><div class="chips" style="flex-wrap:wrap">${S.Blocks.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(b => `<button class="chip" data-pa="fmAdd" data-pv="${b.id}">${ic('plus', 13)}${esc(b.name)}</button>`).join('')}</div>
          <div class="lbl">Order</div><div class="card" style="margin:0;padding:12px 14px">${st.seq.length ? st.seq.map((id, i) => `<div class="small">Week ${i + 1}: <b>${esc((byId('Blocks', id) || {}).name || '')}</b></div>`).join('') + `<a class="small" data-pa="fmClear">Clear</a>` : '<span class="small muted">Nothing yet</span>'}</div>
          <div class="row"><div class="grow"><div class="lbl">Starting</div><select id="pgFmStart">${weeks.map(w => `<option value="${w}" ${w === st.start ? 'selected' : ''}>Week of ${fmtMD(w)}</option>`).join('')}</select></div>
            <div style="width:110px"><div class="lbl">Repeat</div><select id="pgFmRep">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map(n => `<option ${n === st.repeat ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
          ${n ? `<div class="small muted" style="margin-top:12px">Fills ${n} week${n > 1 ? 's' : ''}: ${fmtMD(st.start)} – ${fmtMD(end)}. Weeks already planned in that range are replaced from today on.</div>` : ''}
          <button class="btn block" style="margin-top:14px" data-pa="fmGo" ${n ? '' : 'disabled'}>Fill ${n || ''} week${n === 1 ? '' : 's'}</button>`;
      },
      after: o => { o.box.querySelector('#pgFmStart').onchange = e => { st.start = e.target.value; o.redraw(); }; o.box.querySelector('#pgFmRep').onchange = e => { st.repeat = +e.target.value; o.redraw(); }; }
    });
    o.st = st;
  };
  A.fmAdd = (id, el) => { const o = ovOf(el); o.st.seq.push(id); o.redraw(); };
  A.fmClear = (v, el) => { const o = ovOf(el); o.st.seq = []; o.redraw(); };
  A.fmGo = async (v, el) => {
    const o = ovOf(el), st = o.st, ops = [], n = st.seq.length * st.repeat;
    for (let k = 0; k < n; k++) { const mon = addDays(st.start, k * 7); fillWeekOps(mon, st.seq[k % st.seq.length]).forEach(op => ops.push(op)); }
    closeOv(o); await write(ops);
    ask({ title: `Filled ${n} week${n > 1 ? 's' : ''}`, body: 'Each week is linked to its block and will change whenever that block changes, unless you unlink it.' });
  };
  // swipe between weeks in the planner
  (function () {
    let x0 = null, y0 = 0;
    document.addEventListener('touchstart', e => { const top = OV[OV.length - 1]; if (!top || !top.prog || curTab() !== 'planner') return; const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    document.addEventListener('touchend', e => {
      if (x0 == null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) A.pweek(dx < 0 ? 7 : -7);
    }, { passive: true });
  })();

  // =====================================================================
  // GUIDED WORKOUT
  // =====================================================================
  let ACT = LS.get('active', null);
  const saveAct = () => LS.set('active', ACT);
  function startWorkout({ sessionId = null, snap = null, name = '' }) {
    if (ACT) { toast('Finish or discard the current workout first'); openActive(); return; }
    loadExerciseIndex().catch(()=>{});
    const s = sessionId ? sesById(sessionId) : null;
    const p = snap || (s ? JSON.parse(JSON.stringify(parsed(s))) : { phases: [], notes: [] });
    if(W()&&W().trackUsage)W().trackUsage('features.guided_start');
    ACT = { id: 'pw' + uid(), sessionId, key: s ? sessionKey(s.text) : '', name: name || (s && s.name) || 'Workout', date: today(), startAt: Date.now(), snap: p, exerciseRefs: s&&s.exerciseRefs?Object.assign({},s.exerciseRefs):{}, log: {}, notes: '' };
    if(window.WAGGuide&&allCards(p).length){ACT.guide={block:0,mode:'work',pausedMs:0,endAt:null};guideBeginBlock(0,Date.now(),true);}
    saveAct(); openActive();
  }
  const logOf = k => (ACT.log[k] = ACT.log[k] || {});
  const cardAt = k => { const [pi, ci] = k.split('.').map(Number); return ACT.snap.phases[pi].cards[ci]; };
  function openActive() {
    if (!ACT) return;
    if (OV.some(o => o.act)) return;
    if(ACT.guide&&window.WAGGuide){openGuided();return;}
    openOv({ full: true, live: true, act: true, render: vActive, onClose: () => { const w = W(); if (w) w.render(); } });
  }

  // Continuous workout runner: persisted cursor, deadline, completed cells and actual results.
  const guideCards=()=>ACT?allCards(ACT.snap):[];
  const guideBlock=()=>ACT&&ACT.guide?guideCards()[ACT.guide.block]:null;
  const guideEntry=()=>{const b=guideBlock();return b?logOf(b.key):null;};
  const guideStats=lg=>lg.guided||(lg.guided={cells:0,cols:1,done:[],missed:[],bonus:0,seconds:0,confirmed:0,unconfirmed:0,skipped:0,movements:[]});
  function guideElapsed(now=Date.now()){
    if(!ACT)return 0;const g=ACT.guide;
    if(!g)return Math.max(0,now-ACT.startAt);
    const activePause=g.run&&g.run.pausedAt!=null?Math.max(0,(g.endAt||now)-g.run.pausedAt):0;
    return Math.max(0,(g.endAt||now)-ACT.startAt-(g.pausedMs||0)-activePause);
  }
  function guidePlan(c,bonus=false,roundOffset=0){
    return WAGGuide.compile(c,{bonus,roundOffset,restDefault:+setting('rest',90),unilateral:st=>{const x=exLookup(st.name);return !!(x&&x.unilateral);}});
  }
  function guideBeginBlock(i,at,prep=false){
    const g=ACT.guide,cards=guideCards();
    while(i<cards.length&&(ACT.log[cards[i].key]||{}).status)i++;
    g.block=i;
    if(i>=cards.length){g.mode='done';g.endAt=at;g.run=null;saveAct();return;}
    const b=cards[i],lg=logOf(b.key),p=guidePlan(b.c),z=guideStats(lg);
    if(b.c.format==='straight'&&b.c.steps.length)initSets(b.c,lg);
    z.cells=p.cells;z.cols=p.cols;
    if(prep)p.segments.unshift({kind:'prep',name:'Get ready',dur:5,steps:[],cell:-1,round:0});
    g.mode='work';g.offset=0;g.run=WAGGuide.begin(p,at);g.endAt=null;saveAct();
  }
  function guideRecord(e){
    const b=guideBlock(),lg=guideEntry(),g=ACT.guide;if(!b||!lg||!e)return;
    const s=e.segment,z=guideStats(lg),cell=g.offset+s.cell;
    if(s.kind==='prep'||s.kind==='rest'||e.alreadyConfirmed)return;
    const set=s.set!=null&&lg.sets&&lg.sets[s.set],reps=set&&!set.time?String(set.reps||''):String(s.reps||'');
    const repTarget=!!(s.reps||s.grouped&&s.earlyRest),confirmed=e.reason==='complete'||e.reason==='confirmed-timer';
    const skipped=e.reason==='skip',missed=skipped||repTarget&&!confirmed;
    if(missed){if(!z.missed.includes(cell))z.missed.push(cell);if(skipped)z.skipped++;else z.unconfirmed++;}
    else if(repTarget)z.confirmed++;
    const secs=Math.max(0,Math.round(e.elapsed/1000));z.seconds+=secs;
    const movements=s.steps&&s.steps.length?s.steps:[{name:s.name}];
    // Keep aggregated actual totals, not a long event stream in a single Sheets cell.
    (s.grouped&&(s.counter||s.manualFinish)&&!repTarget?[]:movements).forEach(st=>{
      const name=String(st.name||s.name||'Movement').slice(0,80),side=s.side||'';
      let m=z.movements.find(x=>x.name===name&&x.side===side);
      if(!m&&z.movements.length<48){m={name,side,sets:0,reps:0,seconds:0,unconfirmed:0};z.movements.push(m);}
      if(!m)return;if(missed){m.unconfirmed++;return;}m.sets++;
      const planned=s.grouped?st.reps:reps;if(confirmed&&/^\d+$/.test(String(planned||'')))m.reps+=+planned;
      if(movements.length===1)m.seconds+=secs;
    });
    if(set){
      if(missed)set.guideMissed=true;
      if(!e.early){const next=g.run.plan.segments[g.run.step];if(!next||next.kind!=='work'||next.set!==s.set)set.done=!set.guideMissed;}
    }
  }
  function guideSyncGrid(){
    const lg=guideEntry(),g=ACT.guide;if(!lg||!g.run)return;const z=guideStats(lg);
    g.run.completed.forEach(c=>{const i=g.offset+c;if(c>=0&&!z.done.includes(i))z.done.push(i);});
  }
  function guideResult(lg,c,g){
    const z=guideStats(lg),r=Object.assign({},lg.result||{}),completed=z.done.filter(n=>!z.missed.includes(n));
    if(['circuit','superset','complex'].includes(c.format)){
      r.rounds=0;for(let i=0;i<z.cells;i+=z.cols)if(Array.from({length:Math.min(z.cols,z.cells-i)},(_,j)=>i+j).every(x=>completed.includes(x)))r.rounds++;
    }
    if(c.format==='emom'||c.format==='intervals')r.rounds=completed.length;
    if(['amrap','rft'].includes(c.format))r.rounds=g.run.counter||0;
    if(c.format==='deathby')r.minutes=completed.length;
    if(!['emom','intervals','deathby'].includes(c.format)&&z.seconds)r.time=z.seconds;
    r.note=[z.bonus?z.bonus+' bonus '+(c.format==='emom'?'cycle':'round')+(z.bonus===1?'':'s'):'',z.unconfirmed?z.unconfirmed+' unconfirmed rep target(s)':'',z.skipped?z.skipped+' skipped step(s)':''].filter(Boolean).join(' · ');
    lg.result=r;
  }
  function guideFinishBlock(at,force=false){
    const g=ACT.guide,b=guideBlock(),lg=guideEntry();if(!b||!lg)return;
    const z=guideStats(lg);guideSyncGrid();guideResult(lg,b.c,g);
    const partial=force||z.missed.length||z.done.length<z.cells||(b.c.format==='rft'&&g.run.counter<(b.c.rounds||1));
    lg.status=partial?'partial':'done';guideBeginBlock(g.block+1,at);
  }
  function guideCanBonus(b,lg,g){
    return !!(b&&lg&&g&&g.run&&g.run.plan.repeatable&&guideStats(lg).bonus<20&&WAGGuide.bonusEligible(b.phase,b.c));
  }
  function guideReachedEnd(at){
    const g=ACT.guide,b=guideBlock(),lg=guideEntry();if(!b||!lg)return;
    guideSyncGrid();guideResult(lg,b.c,g);
    if(guideCanBonus(b,lg,g)){g.mode='choice';saveAct();}
    else guideFinishBlock(at);
  }
  function guideAdvance(reason='timer',now=Date.now()){
    if(!ACT||!ACT.guide||ACT.guide.mode!=='work')return false;
    const g=ACT.guide,run=g.run;if(!run||run.pausedAt!=null)return false;
    const ev=WAGGuide.advance(run,now,reason);if(!ev)return false;
    guideRecord(ev);guideSyncGrid();
    if(!run.plan.segments[run.step])guideReachedEnd(reason==='timer'?run.at:now);
    if(!ev.early&&g.mode==='work'&&g.run&&g.run.plan.segments[g.run.step]&&g.run.plan.segments[g.run.step].dur==null&&g.run.at<now)g.run.at=now;
    saveAct();return true;
  }
  function guideTick(now=Date.now()){
    if(!ACT||!ACT.guide)return false;
    if(ACT.guide.mode==='choice'&&!guideCanBonus(guideBlock(),guideEntry(),ACT.guide)){guideFinishBlock(now);return true;}
    if(ACT.guide.mode!=='work')return false;
    let changed=false;
    for(let i=0;i<720&&ACT.guide.mode==='work';i++){
      const run=ACT.guide.run;if(!run||run.pausedAt!=null||!WAGGuide.position(run,now).expired)break;
      if(!guideAdvance('timer',now))break;changed=true;
    }
    return changed;
  }
  function guidePause(now=Date.now()){
    const g=ACT&&ACT.guide;if(!g||g.mode!=='work'||!g.run)return;
    if(g.run.pausedAt!=null)g.pausedMs=(g.pausedMs||0)+Math.max(0,now-g.run.pausedAt);
    WAGGuide.pause(g.run,now);saveAct();
  }
  function guideBonus(){
    const g=ACT&&ACT.guide,b=guideBlock(),lg=guideEntry();if(!g||g.mode!=='choice'||!b||!lg)return;
    if(!guideCanBonus(b,lg,g)){guideFinishBlock(Date.now());return;}
    const z=guideStats(lg);
    const p=guidePlan(b.c,true,Math.ceil(z.cells/z.cols));
    if(['circuit','superset','complex','intervals'].includes(b.c.format)){
      const c=b.c,last=g.run.plan.segments.slice().reverse().find(x=>x.kind==='work'),rest=c.restEqWork?last&&last.dur:c.rest;
      if(c.restOpen||rest>0)p.segments.unshift({kind:'rest',name:'Rest',dur:c.restOpen?null:rest,steps:[],cell:-1,round:0});
    }
    g.offset=z.cells;z.cells+=p.cells;z.bonus++;g.run=WAGGuide.begin(p,Date.now());g.mode='work';saveAct();
  }


  function guideGrid(z,active){
    const cols=Math.max(1,z.cols),rows=Math.ceil(z.cells/cols);
    if(z.cells<=1)return '';
    return '<div class="guide-gridwrap"><div class="guide-gridlabel"><span>'+z.done.filter(n=>!z.missed.includes(n)).length+' / '+z.cells+' '+(cols>1?'movements':'steps')+' complete'+'</span><span>'+(z.bonus?'+'+z.bonus+' bonus':'')+'</span></div><div class="guide-gridscroll">'+
      Array.from({length:rows},(_,r)=>'<div class="guide-gridrow"><span class="guide-round">'+(cols===1?'':String(r+1))+'</span><div class="guide-grid" style="grid-template-columns:repeat('+cols+',minmax(18px,1fr))">'+
      Array.from({length:Math.min(cols,z.cells-r*cols)},(_,c)=>{const n=r*cols+c,miss=z.missed.includes(n),done=z.done.includes(n);return '<span class="guide-cell '+(miss?'missed':done?'complete':n===active?'current':'')+'" '+(n===active?'aria-current="step"':'')+' aria-label="Step '+(n+1)+(miss?', not confirmed':done?', complete':'')+'">'+(miss?'–':done?'✓':String(cols===1?n+1:c+1))+'</span>';}).join('')+'</div></div>').join('')+'</div></div>';
  }
  function guideNext(g){
    const run=g.run,n=run.plan.segments[run.step+1];
    if(n)return n.kind==='rest'?'Rest':n.name+(n.side?' · '+n.side:'');
    if(guideCanBonus(guideBlock(),guideEntry(),g))return 'Bonus round or continue';
    const x=guideCards()[g.block+1];return x?cardTitle(x.c):'Workout summary';
  }
  // Preview the actual movement (not the name of a circuit or a rest interval).
  function guidePreviewTargets(run){
    if(!run||!run.plan)return {upcoming:false,names:[],next:[]};
    const segments=run.plan.segments||[],q=segments[run.step];
    const namesOf=s=>{
      if(!s||s.kind!=='work')return [];
      const names=[];
      function visit(st){if(st.parts&&st.parts.length)st.parts.forEach(visit);else if(st.name&&!/^(rest|recover|recovery|break|complex)$/i.test(st.name))names.push(st.name);}
      (s.steps||[]).forEach(visit);
      if(!names.length&&!s.grouped&&!(s.steps||[]).length&&s.name&&!/^(rest|recover|recovery|break|complex)$/i.test(s.name))names.push(s.name);
      return [...new Set(names)];
    };
    if(!q)return {upcoming:false,names:[],next:[]};
    const upcoming=run.early||q.kind!=='work'||!namesOf(q).length;
    let i=run.step,names=upcoming?[]:namesOf(q);
    while(!names.length&&++i<segments.length)names=namesOf(segments[i]);
    let next=[];
    for(let j=i+1;j<segments.length;j++){next=namesOf(segments[j]).filter(n=>!names.includes(n));if(next.length)break;}
    return {upcoming,names,next};
  }
  function guideInlineMarkup(preview){
    if(!preview.names.length)return '';
    return '<div class="guide-inline" aria-label="'+(preview.upcoming?'Upcoming exercise guides':'Current exercise guides')+'"><div class="guide-inline-label"><span>'+ (preview.upcoming?'UP NEXT · FORM GUIDE':'FORM GUIDE')+'</span><span>Tap to enlarge'+(preview.names.length>1?' · Swipe for more':'')+'</span></div><div class="guide-inline-cards">'+preview.names.map(name=>'<button type="button" class="guide-inline-card" data-pa="exGuide" data-pv="'+esc(exerciseRef(name,ACT.exerciseRefs))+'" data-guide-name="'+esc(name)+'" aria-label="Enlarge '+esc(name)+' exercise guide"><span class="guide-inline-fallback">'+esc(name)+'<small>Loading guide…</small></span></button>').join('')+'</div></div>';
  }
  function paintInlineGuide(node,name,entry){
    if(!node.isConnected)return;
    const x=entry&&entry.card,image=entry&&validGuideImage(entry.image);
    node.innerHTML=image?'<img alt="'+esc(name)+' technique card" src="'+esc(image)+'" decoding="async">':x?(exerciseDiagram(x.illustration)||'<span class="guide-inline-fallback">'+esc(x.name||name)+'<small>'+esc((x.cues||[])[0]||x.description||'Tap for exercise details')+'</small></span>'):'<span class="guide-inline-fallback">'+esc(name)+'<small>Tap for exercise details</small></span>';
  }
  async function bindInlineGuides(o,preview){
    const nodes=Array.from(o.box.querySelectorAll('[data-guide-name]'));
    if(!nodes.length)return;
    const active=ACT;
    // Only automatically request known library entries. Never trigger AI creation from the clock.
    if(!EX_LOADED)try{await loadExerciseIndex();}catch(e){}
    if(ACT!==active||!nodes.some(n=>n.isConnected))return;
    const ref=name=>{const id=exerciseRef(name,active.exerciseRefs),hit=exLookup(id);return hit?hit.id:/^ex_[a-z0-9-]+$/i.test(id)?id:'';};
    const jobs=nodes.map(node=>{
      const name=node.dataset.guideName,key=ref(name);
      if(key)node.dataset.pv=key;
      return {node,name,key};
    });
    // Current card first, then the next unique movement. Repeat rounds hit the shared cache.
    for(const {node,name,key} of jobs){
      if(ACT!==active||!node.isConnected)return;
      const entry=key?await requestGuide(key):null;
      if(ACT===active&&node.isConnected)paintInlineGuide(node,name,entry);
    }
    if(ACT!==active||!nodes.some(n=>n.isConnected))return;
    const next=preview.next.map(ref).find(k=>k&&!EX_CARDS.has(k)&&!EX_PENDING.has(k));
    if(next)requestGuide(next);
  }
  function guideRingProgress(p){
    if(p.done||p.remaining==null||!p.segment.dur)return 0;
    return Math.max(0,Math.min(100,p.remaining/(p.segment.dur*1000)*100));
  }
  function guidedView(){
    if(!ACT||!ACT.guide)return '<div class="empty">No workout running.</div>';
    const g=ACT.guide,b=guideBlock(),lg=guideEntry(),cards=guideCards();
    const total='<span id="pgGuideTotal">'+mmss(guideElapsed()/1000)+'</span>';
    const topbar=(label,canPause)=>'<div class="tb"><button data-pa="closeOv" aria-label="Minimize">'+ic('back')+'</button><div class="guide-toplabel"><span class="lab">'+esc(label)+'</span><div class="guide-blocktrack" aria-hidden="true"><i style="width:'+Math.min(100,100*(g.block+1)/Math.max(1,cards.length))+'%"></i></div><span class="guide-total">Total '+total+'</span></div><button class="guide-pause" data-pa="'+(canPause?'guidePause':'guideMenu')+'" aria-label="'+(canPause?'Pause or resume':'Workout options')+'">'+ic(canPause?(g.run.pausedAt!=null?'play':'pause'):'menu')+'</button></div>';
    if(g.mode==='done'){
      const done=cards.filter(x=>(ACT.log[x.key]||{}).status==='done').length,partial=cards.filter(x=>(ACT.log[x.key]||{}).status==='partial').length,bonus=Object.values(ACT.log).reduce((n,x)=>n+(x.guided?x.guided.bonus:0),0);
      return '<div class="timer done guide-screen">'+topbar('Workout complete',false)+'<div class="mid"><div class="guide-success">✓</div><div class="ex">'+esc(ACT.name)+'</div><div class="clock">'+mmss(guideElapsed()/1000)+'</div><div class="det">'+done+'/'+cards.length+' blocks completed'+(partial?' · '+partial+' partial':'')+(bonus?' · '+bonus+' bonus':'')+'</div><div class="guide-review">'+cards.map(x=>'<div><span>'+esc(cardTitle(x.c))+'</span><span>'+esc(resultLine(x.c,ACT.log[x.key]||{})||'—')+'</span></div>').join('')+'</div></div><div class="ctl"><button data-pa="actNotes">Notes</button><button class="main" data-pa="actFinish">Save workout</button></div></div>';
    }
    if(!b||!lg||!g.run)return '<div class="empty">Workout cannot resume.</div>';
    const z=guideStats(lg),run=g.run,p=WAGGuide.position(run,Date.now());
    if(g.mode==='choice'){
      const next=cards[g.block+1];
      return '<div class="timer done guide-screen">'+topbar(b.phase,false)+'<div class="mid"><div class="guide-success">✓</div><div class="ex">Block complete</div><div class="det">'+esc(cardTitle(b.c))+'</div><div class="next">'+(z.missed.length?z.missed.length+' step(s) not confirmed · ':'')+(z.bonus?z.bonus+' bonus completed':'Planned rounds finished')+'</div>'+guideGrid(z,-1)+'<div class="next">Next: '+esc(next?cardTitle(next.c):'Workout summary')+'</div></div><div class="guide-choices"><button class="btn block" data-pa="guideBonus">+ Bonus round</button><button class="btn gray block" data-pa="guideContinue">Continue workout</button></div></div>';
    }
    if(p.done)return '<div class="timer done guide-screen"><div class="mid">Moving to next exercise…</div></div>';
    const q=p.segment,active=g.offset+q.cell,early=run.early,kind=early?'rest':q.kind,previous=run.plan.segments[run.step-1];
    const switching=q.kind==='work'&&q.side&&previous&&previous.side&&previous.side!==q.side&&(previous.cell===q.cell||previous.name===q.name)&&p.elapsed<2200;
    const clock=p.remaining==null?mmss(p.elapsed/1000):mmss(Math.ceil(p.remaining/1000));
    const name=early?'Rest':q.name,set=q.set!=null&&lg.sets?lg.sets[q.set]:null;
    const det=[q.reps?q.reps+' reps':'',q.target,q.desc,q.load?loadText(q.load,q.name):''].filter(Boolean).join(' · ');
    const confirm=q.kind==='work'&&!early&&(q.dur==null||q.earlyRest||q.manualFinish);
    const paused=run.pausedAt!=null,preview=guidePreviewTargets(run);
    return '<div class="timer '+kind+' guide-screen'+(preview.names.length?' has-inline-guide':'')+'">'+topbar(b.phase+' · '+(g.block+1)+'/'+cards.length,true)+'<div class="guide-phase">'+esc(FMT[b.c.format]||b.c.format)+(paused?' · Paused':'')+'</div>'+
      '<div class="mid"><div class="ex">'+esc(name)+(q.kind==='work'&&!early&&!q.grouped?guideBtn(q.name):'')+'</div>'+
      (q.side&&!early?'<div class="guide-side '+(switching?'switch':'')+'" id="pgGuideSide">'+(switching?'SWITCH · ':'')+esc(q.side.toUpperCase())+' SIDE</div>':'')+
      (!early&&det?'<div class="det">'+esc(det)+'</div>':'')+
      (!early&&q.grouped?'<div class="steps">'+(q.steps||[]).map(st=>esc(stepText(st))+' '+stepGuide(st)).join('<br>')+'</div>':'')+
      (!early&&q.scheme?'<div class="det">Reps: '+esc(q.scheme.join(' – '))+'</div>':'')+
      '<div class="guide-dial'+(p.remaining==null?' countup':'')+'"><svg class="guide-ring" viewBox="0 0 240 240" aria-hidden="true"><circle cx="120" cy="120" r="111" class="guide-ring-track"/><circle cx="120" cy="120" r="111" pathLength="100" stroke-dasharray="100" stroke-dashoffset="'+(100-guideRingProgress(p))+'" id="pgGuideRing" class="guide-ring-progress"/></svg><div class="guide-dial-content"><div class="clock" id="pgGuideClock">'+clock+'</div><div class="guide-clocklabel">'+(paused?'PAUSED':p.remaining==null?'ELAPSED':early?'REST UNTIL NEXT INTERVAL':'REMAINING')+'</div></div></div>'+
      guideInlineMarkup(preview)+
      (!early&&q.counter?'<div class="counter"><button data-pa="guideCounter" data-pv="-1">−</button><div><b>'+run.counter+'</b><div class="small">rounds'+(q.roundGoal?' / '+q.roundGoal:'')+'</div></div><button data-pa="guideCounter" data-pv="1">+</button></div>':'')+
      (!early&&set&&q.kind==='work'?'<div class="guide-setinput">'+(!set.time?'<label>Actual reps<input inputmode="numeric" id="pgGuideReps" value="'+esc(set.reps)+'"></label>':'')+'<label>Weight ('+esc(set.unit||UNIT())+')<input inputmode="decimal" id="pgGuideLoad" value="'+esc(set.load)+'" placeholder="'+esc(set.plan||'Optional')+'"></label></div>':'')+
      (!early&&q.notes&&q.notes.length?'<div class="guide-notes">'+q.notes.map(n=>esc(n)).join(' · ')+'</div>':'')+
      '<div class="next guide-upnext"><span>Next</span><b>'+esc(guideNext(g))+'</b>'+ic('chev',16)+'</div></div>'+guideGrid(z,q.cell>=0?active:-1)+
      '<div class="ctl">'+(paused?'<button class="main" data-pa="guidePause">Resume</button>':confirm?'<button class="main" data-pa="guideComplete">Press when complete</button>':q.kind==='rest'&&q.dur==null?'<button class="main" data-pa="guideComplete">Ready</button>':'')+
      (!paused&&q.kind==='rest'&&q.dur!=null&&!early&&!q.fixed?'<button data-pa="guideSkip">Skip rest</button>':'')+
      (!paused&&q.kind==='work'&&!early?'<button data-pa="guideSkip">Skip</button>':'')+
      '<button class="guide-menu-btn" data-pa="guideMenu" aria-label="Workout options">'+ic('menu',20)+'<span>Workout menu</span></button>'+'</div></div>';
  }
  function guideDraw(){const o=OV.find(x=>x.guided);if(o)o.redraw();}
  function guideBind(o){
    const lg=guideEntry(),g=ACT&&ACT.guide;if(!lg||!g||!g.run||g.mode!=='work')return;
    const q=g.run.plan.segments[g.run.step],set=q&&q.set!=null&&lg.sets&&lg.sets[q.set];
    bindInlineGuides(o,guidePreviewTargets(g.run)).catch(()=>{});
    if(set){const reps=o.box.querySelector('#pgGuideReps'),load=o.box.querySelector('#pgGuideLoad');
      if(reps)reps.oninput=()=>{set.reps=reps.value.slice(0,12);saveAct();};
      if(load)load.oninput=()=>{set.load=load.value.slice(0,20);saveAct();};}
    const cur=o.box.querySelector('.guide-cell.current');if(cur){const scroll=o.box.querySelector('.guide-gridscroll');if(scroll){const r=cur.getBoundingClientRect(),b=scroll.getBoundingClientRect();if(r.bottom>b.bottom||r.top<b.top)scroll.scrollTop+=r.top-b.top-24;}}
  }
  function openGuided(){
    guideTick();stopRest();
    openOv({full:true,act:true,live:false,guided:true,render:guidedView,after:guideBind,onClose:()=>{wake(false);const w=W();if(w)w.render();}});
    if(ACT.guide.mode==='work')wake(true);
  }
  setInterval(()=>{
    if(!ACT||!ACT.guide||!window.WAGGuide)return;
    const changed=guideTick(),o=OV.find(x=>x.guided);if(!o)return;
    if(changed){o.redraw();try{if(navigator.vibrate&&document.visibilityState==='visible')navigator.vibrate(55);}catch(e){}return;}
    const g=ACT.guide,clock=o.box.querySelector('#pgGuideClock'),total=o.box.querySelector('#pgGuideTotal');
    if(total)total.textContent=mmss(guideElapsed()/1000);
    if(g.mode==='work'&&g.run){const p=WAGGuide.position(g.run,Date.now());
      if(clock&&!p.done)clock.textContent=p.remaining==null?mmss(p.elapsed/1000):mmss(Math.ceil(p.remaining/1000));
      const ring=o.box.querySelector('#pgGuideRing');if(ring&&!p.done)ring.setAttribute('stroke-dashoffset',100-guideRingProgress(p));
      const side=o.box.querySelector('#pgGuideSide');if(side&&side.classList.contains('switch')&&p.elapsed>=2200){side.classList.remove('switch');side.textContent=p.segment.side.toUpperCase()+' SIDE';}
    }
  },200);
  A.guidePause=()=>{guideTick();guidePause();guideDraw();};
  A.guideComplete=()=>{if(guideTick()){guideDraw();return;}if(ACT&&ACT.guide&&ACT.guide.mode==='work'){guideAdvance('complete');guideDraw();}};
  A.guideSkip=async()=>{
    if(guideTick()){guideDraw();return;}const g=ACT&&ACT.guide;if(!g||g.mode!=='work')return;
    const q=g.run.plan.segments[g.run.step];if(!q)return;
    if(q.kind==='rest'||q.kind==='prep'){guideAdvance('skip');guideDraw();return;}
    const run=g.run,stamp=run.step,wasPaused=run.pausedAt!=null;
    if(!wasPaused)guidePause();
    const r=await ask({title:'Skip this movement?',body:'It will be recorded as skipped, not completed.',buttons:[{label:'Keep going',v:'no',cls:'gray'},{label:'Skip',v:'yes'}]});
    if(!ACT||ACT.guide!==g||g.run!==run||run.step!==stamp)return;
    if(run.pausedAt!=null)guidePause();
    if(r&&r.v==='yes')guideAdvance('skip');else if(wasPaused)guidePause();guideDraw();
  };
  A.guideCounter=v=>{const g=ACT&&ACT.guide;if(!g||g.mode!=='work'||g.run.pausedAt!=null)return;g.run.counter=Math.max(0,g.run.counter+(+v||0));saveAct();guideDraw();};
  A.guideBonus=()=>{guideBonus();wake(true);guideDraw();};
  A.guideContinue=()=>{const g=ACT&&ACT.guide;if(!g||g.mode!=='choice')return;guideFinishBlock(Date.now());guideDraw();};
  A.guideMenu=()=>{
    if(!ACT||OV.some(o=>o.kind==='guide-menu'))return;
    const g=ACT.guide,run=g.run,resume=g.mode==='work'&&run&&run.pausedAt==null;
    if(resume){guidePause();guideDraw();}
    const items=[['Workout notes','guideNotes','note'],g.mode==='work'?['End block early','guideEnd','flag']:null,['Finish workout','actFinish','check'],['Discard workout','guideDiscard','trash']].filter(Boolean);
    openOv({kind:'guide-menu',
      render:()=>'<div class="guide-menu-head"><div><span class="guide-menu-kicker">WORKOUT OPTIONS</span><h2>'+esc(ACT?ACT.name:'Workout')+'</h2></div><button class="ibtn" data-pa="closeOv" aria-label="Close menu">'+ic('close',19)+'</button></div>'+items.map(([label,a,icon])=>'<button class="menu-item '+(a==='guideDiscard'?'danger':'')+'" data-pa="'+a+'" data-close="1">'+ic(icon,21)+'<span class="grow">'+esc(label)+'</span>'+ic('chev',16)+'</button>').join(''),
      onClose:()=>{if(resume&&ACT&&ACT.guide===g&&g.run===run&&g.mode==='work'&&run.pausedAt!=null){guidePause();guideDraw();}}
    });
  };
  A.guideNotes=async()=>{const g=ACT&&ACT.guide,was=g&&g.run&&g.run.pausedAt!=null;if(g&&g.mode==='work'&&!was)guidePause();await A.actNotes();if(ACT&&ACT.guide===g&&g.mode==='work'&&!was&&g.run.pausedAt!=null)guidePause();guideDraw();};
  A.guideDiscard=async()=>{const g=ACT&&ACT.guide,was=g&&g.run&&g.run.pausedAt!=null;if(g&&g.mode==='work'&&!was)guidePause();await A.actDiscard();if(ACT&&ACT.guide===g&&g.mode==='work'&&!was&&g.run.pausedAt!=null)guidePause();guideDraw();};
  A.guideEnd=async()=>{const g=ACT&&ACT.guide;if(!g||g.mode!=='work')return;const was=g.run.pausedAt!=null;if(!was)guidePause();const r=await ask({title:'End this block?',body:'Completed steps are kept. Remaining steps are not marked done.',buttons:[{label:'Keep going',v:'no',cls:'gray'},{label:'End block',v:'yes'}]});if(!ACT||ACT.guide!==g)return;if(g.run.pausedAt!=null&&!was)guidePause();if(r&&r.v==='yes'){if(g.run.pausedAt!=null)guidePause();guideFinishBlock(Date.now(),true);}guideDraw();};

  function vActive() {
    if (!ACT) return '<div class="empty">No workout running.</div>';
    const cards = allCards(ACT.snap), done = cards.filter(x => (ACT.log[x.key] || {}).status).length;
    let html = `<div class="fbar"><button class="ibtn" data-pa="closeOv" aria-label="Minimize">${ic('back')}</button><div class="t">Workout <span id="pgElapsed" class="muted" style="font-weight:600">${mmss((Date.now() - ACT.startAt) / 1000)}</span></div><button class="ibtn" data-pa="actMenu">${ic('menu')}</button></div><div class="fbody">
      <div class="card" style="margin-top:6px"><div class="row"><h3 class="grow" style="font-size:22px">${esc(ACT.name)}</h3><span class="small muted">${done}/${cards.length}</span></div>
      <div class="progress"><div style="width:${cards.length ? done / cards.length * 100 : 0}%"></div></div></div>`;
    if (!cards.length) html += `<div class="card"><div class="small muted">A quick session: do your thing, add notes, then finish. The time counts toward your week.</div><button class="btn gray block sm" style="margin-top:10px" data-pa="actNotes">Workout notes</button></div>`;
    (ACT.snap.notes || []).forEach(n => { html += `<div class="hint">${esc(n)}</div>`; });
    ACT.snap.phases.forEach((ph, pi) => {
      html += `<div class="phase">${esc(ph.name)}</div>`;
      ph.cards.forEach((c, ci) => {
        const k = pi + '.' + ci, lg = ACT.log[k] || {}, stt = lg.status || '';
        html += `<div class="wcard ${stt}" data-k="${k}"><button class="act" data-pa="${stt === 'skipped' ? 'cardUnskip' : 'cardSkip'}" data-pv="${k}">${stt === 'skipped' ? 'Undo' : 'Skip'}</button>
          <div class="front"><button class="wchk" data-pa="cardToggle" data-pv="${k}" aria-label="Mark done"><span>${stt === 'skipped' ? ic('close', 16, 3) : ic('check', 17, 3)}</span></button>
          <div class="wbody tap" data-pa="cardOpen" data-pv="${k}"><div class="grow"><div class="fmt">${FMT[c.format] || ''}</div><div class="t ell">${esc(cardTitle(c))}</div><div class="s">${esc(stt === 'skipped' ? 'Skipped' + (lg.note ? ' · ' + lg.note : '') : resultLine(c, lg) || cardSummary(c))}</div></div><span class="dim" style="padding-right:12px">${ic('chev', 18)}</span></div></div></div>`;
      });
    });
    return html + `<div class="btns" style="margin-top:22px"><button class="btn block" data-pa="actFinish">Finish workout</button></div></div>`;
  }
  setInterval(() => { const e = $('pgElapsed'); if (e && ACT) e.textContent = mmss((Date.now() - ACT.startAt) / 1000); }, 1000);
  function resultLine(c, lg) {
    if (lg.sets && lg.sets.some(s => s.done)) { const d = lg.sets.filter(s => s.done); return `${d.length}/${lg.sets.length} sets · ` + d.map(s => (s.time || s.reps) + (s.load !== '' ? '@' + s.load : '')).join(', '); }
    if (lg.result) { const r = logLine({ result: lg.result }); if (r) return r; }
    return '';
  }
  A.cardToggle = k => { const lg = logOf(k); lg.status = lg.status === 'done' ? '' : 'done'; if (lg.status === 'done' && lg.sets) lg.sets.forEach(s => s.done = true); saveAct(); render(); };
  A.cardSkip = async k => {
    const r = await ask({ title: 'Skip ' + cardTitle(cardAt(k)) + '?', input: { ph: 'Note (optional), e.g. knee was sore', focus: false }, buttons: [{ label: 'Skip', v: 'ok' }] });
    closeSwipes(); if (!r) return; const lg = logOf(k); lg.status = 'skipped'; lg.note = r.text; saveAct(); render();
  };
  A.cardUnskip = k => { const lg = logOf(k); lg.status = ''; lg.note = ''; saveAct(); closeSwipes(); render(); };
  A.cardOpen = k => openExec(k);
  // swipe a card left to reveal Skip
  function closeSwipes(except) { document.querySelectorAll('.pg .wcard .front').forEach(f => { if (f !== except) f.style.transform = ''; }); }
  (function () {
    let f = null, x0 = 0, y0 = 0, dx = 0, base = 0, horiz = null;
    document.addEventListener('touchstart', e => {
      const fr = e.target.closest && e.target.closest('.pg .wcard .front'); if (!fr) { if (!(e.target.closest && e.target.closest('.pg .wcard .act'))) closeSwipes(); return; }
      f = fr; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = null; base = /-96/.test(f.style.transform) ? -96 : 0; closeSwipes(f);
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (!f) return; const ddx = e.touches[0].clientX - x0, ddy = e.touches[0].clientY - y0;
      if (horiz == null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) horiz = Math.abs(ddx) > Math.abs(ddy);
      if (!horiz) return;
      dx = ddx; f.parentNode.classList.add('dragging'); f.style.transform = `translateX(${Math.min(0, Math.max(-130, base + dx))}px)`;
    }, { passive: true });
    document.addEventListener('touchend', () => {
      if (!f) return; f.parentNode.classList.remove('dragging');
      if (horiz) { f.style.transform = base + dx < -50 ? 'translateX(-96px)' : ''; f.dataset.swiped = '1'; const ff = f; setTimeout(() => { delete ff.dataset.swiped; }, 50); }
      f = null;
    });
    document.addEventListener('click', e => { const fr = e.target.closest && e.target.closest('.pg .wcard .front'); if (fr && (fr.dataset.swiped || /-96/.test(fr.style.transform))) { e.stopPropagation(); e.preventDefault(); fr.style.transform = ''; } }, true);
  })();
  A.actMenu = () => menu(ACT ? ACT.name : '', [{ label: 'Workout notes', a: 'actNotes' }, { label: 'Discard workout', a: 'actDiscard', danger: true }]);
  A.actNotes = async () => { const r = await ask({ title: 'Workout notes', input: { area: true, value: ACT.notes || '' }, buttons: [{ label: 'Save', v: 'ok' }] }); if (r) { ACT.notes = r.text; saveAct(); } };
  A.actDiscard = async () => {
    const r = await ask({ title: 'Discard this workout?', body: 'Nothing will be saved.', buttons: [{ label: 'Keep going', v: 'no', cls: 'gray' }, { label: 'Discard', v: 'yes', cls: 'danger' }] });
    if (r && r.v === 'yes') { ACT = null; LS.del('active'); stopRest(); wake(false); closeOv(OV.find(o => o.act)); }
  };
  // Finish: save the log (details shown on the feed card), then post it like any logged workout so it counts toward the week.
  A.actFinish = async () => {
    const cards = allCards(ACT.snap), open = cards.filter(x => !(ACT.log[x.key] || {}).status);
    const finishing=ACT,g=ACT.guide,resume=!!(g&&g.mode==='work'&&g.run.pausedAt==null);
    if(resume)guidePause();
    const mins = Math.max(1, Math.min(600, Math.round((g?guideElapsed():Date.now()-ACT.startAt) / 60000)));
    const r = await ask({
      title: 'Finish workout?',
      body: `${mins} min · ${cards.length - open.length} of ${cards.length} cards marked${open.length ? `. ${open.length} not marked will be saved as not done.` : '.'}<br>How hard was it?`,
      input: { area: true, ph: 'Notes (optional)', value: ACT.notes || '', focus: false },
      buttons: [{ label: 'Easy', v: 'Easy', cls: 'gray' }, { label: 'Moderate', v: 'Moderate', cls: 'gray' }, { label: 'Hard', v: 'Hard' }]
    });
    if(!r){if(ACT===finishing&&resume)guidePause();guideDraw();return;}
    if(ACT!==finishing)return;
    if(g&&g.mode!=='done'&&guideEntry()){const lg=guideEntry();guideResult(lg,guideBlock().c,g);if(!lg.status&&lg.guided&&lg.guided.done.length)lg.status=g.mode==='choice'&&!lg.guided.missed.length&&lg.guided.done.length===lg.guided.cells?'done':'partial';}
    ACT.notes = r.text;
    const summary = cards.map(({ c, key }) => { const lg = ACT.log[key] || {}; return { t: cardTitle(c), r: lg.status === 'skipped' ? 'Skipped' + (lg.note ? ' (' + lg.note + ')' : '') : (logLine({ sets: lg.sets, result: lg.result }) || (lg.status === 'done' ? cardSummary(c) : 'Not done')) }; });
    const row = {
      id: ACT.id, date: ACT.date, sessionId: ACT.sessionId || '', key: ACT.key || '', name: ACT.name, status: 'done',
      start: new Date(ACT.startAt).toISOString(), end: new Date().toISOString(), notes: ACT.notes, effort: r.v, minutes: mins, summary,
      log: { cards: cards.map(({ c, key, phase }) => { const lg = ACT.log[key] || {}; return { key, phase, title: cardTitle(c), format: c.format, status: lg.status || '', note: lg.note || '', sets: lg.sets || null, result: lg.result || null, guided: lg.guided || null }; }) }
    };
    const a = ACT; ACT = null; LS.del('active'); stopRest(); wake(false);
    if (a.sessionId) (HIST[a.sessionId] = HIST[a.sessionId] || []).unshift({ id: a.id, pid: ME, name: W().myName(), date: a.date, minutes: mins, effort: r.v, notes: a.notes, lines: summary });
    OV.slice().forEach(o => closeOv(o));
    toast('Saving your workout…');
    await write({ t: 'Workouts', row });
    W().logWorkout({ date: a.date, type: a.name.slice(0, 30), minutes: mins, effort: r.v, note: a.notes, progId: a.id });
  };

  // ----- execution views -----
  function openExec(k) {
    const c = cardAt(k);
    if (window.MHParse.TIMED.includes(c.format)) return timerView(k);
    if (c.format === 'straight') return setsView(k);
    return roundsView(k);
  }
  function initSets(c, lg) {
    if (lg.sets) return lg.sets;
    const st = c.steps[0]; let prev = 0;
    const plan = st.sets && st.sets.length ? st.sets : [{ kind: 'work', reps: st.reps || '', amount: st.amount || null, load: st.load || null }];
    lg.sets = plan.map(s => {
      const ln = loadNum(s.load, st.name, prev); if (typeof ln === 'number') prev = ln;
      return { kind: s.kind, reps: s.amount ? '' : String(s.reps || '').replace(/\+$/, ''), amrap: /\+$/.test(s.reps || ''), time: s.amount && s.amount.sec!=null ? mmss(s.amount.sec) : '', load: ln === '' ? '' : ln, unit: loadUnit(s.load), plan: s.load && !/^(abs)$/.test(s.load.kind) ? s.load.raw : '', rest: s.rest, drops: s.drops, done: false, rpe: s.rpe, rir: s.rir, cluster: s.cluster };
    });
    return lg.sets;
  }
  function lastTime(name) {
    for (const w of S.Workouts.slice().sort((a, b) => b.date.localeCompare(a.date))) {
      const c = ((w.log && w.log.cards) || []).find(x => norm(x.title) === norm(name) && x.sets && x.sets.some(s => s.done));
      if (c) return `${fmtMD(w.date)}: ${logLine(c)}`;
    }
    return '';
  }
  function setsView(k) {
    const c = cardAt(k), st = c.steps[0], lg = logOf(k); initSets(c, lg); saveAct();
    const o = openOv({
      full: true,
      render: () => {
        const lt = lastTime(st.name);
        return `<div class="fbar"><button class="ibtn" data-pa="closeOv">${ic('back')}</button><div class="t ell">${esc(st.name)}</div><span style="width:40px"></span></div>
        <div class="fbody">
          <h1 style="margin:4px 0 4px;font-size:30px;letter-spacing:-.02em">${esc(st.name)} ${stepGuide(st)}</h1>
          <div class="muted">${esc(cardSummary(c))}</div>
          ${[st.tempo || c.tempo ? 'Tempo ' + (st.tempo || c.tempo) : '', st.technique ? st.technique : '', c.intraRest ? `Rest ${c.intraRest}s inside each cluster` : '', st.alts ? 'Options: ' + st.alts.join(' → ') : ''].filter(Boolean).map(t => `<div class="hint">${esc(t)}</div>`).join('')}
          ${(c.notes || []).concat(st.notes || []).map(n => `<div class="hint" style="color:var(--text)">${esc(n)}</div>`).join('')}
          ${lt ? `<div class="hint">Last time · ${esc(lt)}</div>` : ''}
          ${st.sets.some(s => s.load && s.load.kind === 'pct' && !maxFor(st.name, s.load.of)) ? `<div class="hint">Add your ${esc(st.name)} max (Sessions → ☰ → Your maxes) to turn the percentages into weights.</div>` : ''}
          <div class="setrow" style="padding-bottom:0"><span></span><div class="unit">${lg.sets.some(s => s.time) ? (lg.sets.every(s => s.time) ? 'TIME' : 'REPS / TIME') : 'REPS'}</div><div class="unit">WEIGHT</div><span></span></div>
          ${lg.sets.map((s, i) => `<div class="setrow ${s.done ? 'done' : ''}"><div class="k">${s.kind === 'warmup' ? 'Warm-up' : s.kind === 'backoff' ? 'Back-off' : s.kind === 'mini' ? 'Mini' : s.kind === 'drop' ? 'Drop' : s.kind === 'top' ? 'Top' : 'Set ' + (lg.sets.slice(0, i + 1).filter(x => x.kind !== 'warmup').length)}${s.amrap ? '<br><span style="color:var(--lime)">AMRAP</span>' : ''}</div>
            <div><input inputmode="numeric" data-set="${i}" data-f="${s.time ? 'time' : 'reps'}" value="${esc(s.time || s.reps)}" placeholder="${s.amrap ? 'max' : '–'}">${s.rpe ? `<div class="unit">RPE ${s.rpe}</div>` : s.rir != null ? `<div class="unit">RIR ${s.rir}</div>` : s.cluster ? `<div class="unit">clusters of ${s.cluster}</div>` : ''}</div>
            <div><input inputmode="decimal" data-set="${i}" data-f="load" value="${esc(s.load)}" placeholder="${esc(s.plan || '–')}"><div class="unit">${esc(s.plan && s.load !== '' ? s.plan : s.unit)}</div></div>
            <button class="setchk" data-pa="setDone" data-pv="${i}">${ic('check', 22, 3)}</button></div>
            ${s.time && !s.done ? stepTimerButton('setTimer', i, window.MHParse.parseTime(s.time, 's')) : ''}
            ${s.drops ? `<div class="small muted" style="margin:-4px 0 6px 62px">then ${s.drops.map(d => `${d.reps} @ ${d.load ? d.load.raw : ''}`).join(' → ')}</div>` : ''}`).join('')}
          <button class="btn ghost sm" data-pa="setAdd">${ic('plus', 16)}Add set</button>
        </div>
        <div class="fbottom"><button class="btn block" data-pa="execDone">Done with ${esc(st.name)}</button></div>`;
      },
      after: o => o.box.querySelectorAll('input[data-set]').forEach(inp => inp.oninput = () => { const s = lg.sets[+inp.dataset.set]; s[inp.dataset.f] = inp.value; saveAct(); }),
      onClose: () => render()
    });
    o.k = k;
  }
  A.setDone = (i, el) => {
    const o = ovOf(el), c = cardAt(o.k), lg = logOf(o.k), s = lg.sets[+i];
    s.done = !s.done;
    saveAct(); o.redraw();
    if (s.done) {
      const nextLeft = lg.sets.some(x => !x.done);
      const rest = s.kind === 'mini' ? (s.rest || 5) : s.rest != null ? s.rest : c.rest != null ? c.rest : +setting('rest', 90);
      if (nextLeft && rest) startRest(rest);
    }
    if (lg.sets.every(x => x.done)) { lg.status = 'done'; saveAct(); }
  };
  A.setAdd = (v, el) => { const o = ovOf(el), lg = logOf(o.k), last = lg.sets[lg.sets.length - 1] || { kind: 'work', reps: '', load: '', unit: UNIT() }; lg.sets.push(Object.assign({}, last, { done: false, kind: last.kind === 'warmup' ? 'work' : last.kind })); saveAct(); o.redraw(); };
  A.execDone = (v, el) => { const o = ovOf(el), lg = logOf(o.k); lg.status = 'done'; if (lg.sets) lg.sets.forEach(s => { if (!s.done && (s.reps || s.time)) s.done = true; }); saveAct(); stopRest(); closeOv(o); };
  function roundsView(k) {
    const c = cardAt(k), lg = logOf(k), n = c.rounds || 1;
    lg.rounds = lg.rounds || Array(n).fill(false); saveAct();
    const o = openOv({
      full: true,
      render: () => `<div class="fbar"><button class="ibtn" data-pa="closeOv">${ic('back')}</button><div class="t">${FMT[c.format]}</div><span style="width:40px"></span></div>
        <div class="fbody"><h1 style="margin:4px 0;font-size:28px;letter-spacing:-.02em">${esc(c.title)}</h1><div class="muted">${esc(cardSummary(c))}</div>
        <div class="card">${c.steps.map((st, i) => `<div class="list-item" style="padding:10px 0"><div class="grow"><b>${esc(stepText(st))}</b> ${stepGuide(st)}${st.alts ? `<div class="small muted">Options: ${esc(st.alts.join(' → '))}</div>` : ''}${st.parts ? `<div class="small muted">${esc(st.parts.map(p => stepText(p)).join(', '))}</div>` : ''}${(st.notes || []).map(x => `<div class="small muted">${esc(x)}</div>`).join('')}</div>${stepTimerButton('roundStepTimer', i, st.amount?.sec)}</div>`).join('')}</div>
        ${(c.notes || []).map(x => `<div class="hint" style="color:var(--text)">${esc(x)}</div>`).join('')}
        <div class="sec">Rounds</div>${lg.rounds.map((d, i) => `<div class="setrow ${d ? 'done' : ''}" style="grid-template-columns:1fr 48px"><b>Round ${i + 1} of ${n}</b><button class="setchk" data-pa="roundDone" data-pv="${i}">${ic('check', 22, 3)}</button></div>`).join('')}
        </div><div class="fbottom"><button class="btn block" data-pa="execDone">Done</button></div>`,
      onClose: () => render()
    });
    o.k = k;
  }
  A.roundDone = (i, el) => {
    const o = ovOf(el), c = cardAt(o.k), lg = logOf(o.k); lg.rounds[+i] = !lg.rounds[+i];
    lg.result = { rounds: lg.rounds.filter(Boolean).length }; saveAct(); o.redraw();
    if (lg.rounds[+i] && lg.rounds.some(x => !x) && c.rest) startRest(c.rest);
    if (lg.rounds.every(Boolean)) { lg.status = 'done'; saveAct(); }
  };

  // A work countdown for one timed movement or set. Finishing it does not log the set/round.
  function stepTimerButton(action, i, sec) {
    return sec > 0 ? `<button class="btn gray sm pg-step-timer" data-pa="${action}" data-pv="${i}">Start ${mmss(sec)}</button>` : '';
  }
  const remainingMs = st => st.end == null ? st.left : Math.max(0, st.end - Date.now());
  function drawStepTimer(o) {
    if (remainingMs(o.st) === 0) {
      o.st.left = 0;
      o.st.end = null;
      clearInterval(o.tick);
      wake(false);
      o.redraw();
      return;
    }
    o.box.querySelector('[data-step-clock]').textContent = mmss(Math.ceil(remainingMs(o.st) / 1000));
  }
  function beginStepTimer(o) {
    o.st.end = Date.now() + o.st.left;
    o.redraw();
    clearInterval(o.tick);
    o.tick = setInterval(() => drawStepTimer(o), 150);
    wake(true);
  }
  function openStepTimer(name, sec) {
    if (!Number.isFinite(sec) || sec <= 0) return;
    stopRest();
    const st = { end: null, left: sec * 1000 };
    const o = openOv({
      full: true, st,
      render: () => {
        const done = remainingMs(st) === 0, running = st.end != null && !done;
        return `<div class="timer ${done ? 'done' : running ? 'work' : 'idle'}">
          <div class="tb"><button data-pa="closeOv" aria-label="Close timer">${ic('close')}</button><span class="lab" role="status">${done ? 'Time’s up' : running ? 'Work interval' : 'Paused'}</span><span style="width:42px"></span></div>
          <div class="mid"><div class="ex">${esc(name)}</div><div class="clock" role="timer" data-step-clock>${mmss(Math.ceil(remainingMs(st) / 1000))}</div></div>
          <div class="ctl"><button data-pa="stepReset">Restart</button><button class="main" data-pa="${done ? 'closeOv' : 'stepPause'}">${done ? 'Done' : running ? 'Pause' : 'Resume'}</button></div></div>`;
      },
      onClose: o => { clearInterval(o.tick); wake(false); }
    });
    o.stepTimer = true;
    o.durationMs = sec * 1000;
    beginStepTimer(o);
  }
  A.stepPause = (v, el) => {
    const o = ovOf(el);
    if (o.st.end == null) { beginStepTimer(o); return; }
    o.st.left = remainingMs(o.st); o.st.end = null;
    clearInterval(o.tick); wake(false); o.redraw();
  };
  A.stepReset = (v, el) => { const o = ovOf(el); o.st.left = o.durationMs; beginStepTimer(o); };
  A.setTimer = (i, el) => {
    const o = ovOf(el), c = cardAt(o.k), s = logOf(o.k).sets[+i];
    openStepTimer(c.steps[0].name, window.MHParse.parseTime(s.time, 's'));
  };
  A.roundStepTimer = (i, el) => {
    const st = cardAt(ovOf(el).k).steps[+i];
    openStepTimer(st.name, st.amount?.sec);
  };

  // ----- rest timer (from the clock, so it is right after the phone sleeps) -----
  let REST = null, restTick = 0;
  function startRest(sec) { root(); REST = { end: Date.now() + sec * 1000, total: sec }; $('pgRest').classList.add('on'); ROOT.classList.add('resting'); drawRest(); clearInterval(restTick); restTick = setInterval(drawRest, 250); }
  function stopRest() { REST = null; clearInterval(restTick); const r = $('pgRest'); if (r) r.classList.remove('on'); if (ROOT) ROOT.classList.remove('resting'); }
  function drawRest() {
    if (!REST) return;
    const left = (REST.end - Date.now()) / 1000;
    if (left <= -2) return stopRest();
    const el = $('pgRest');
    el.style.background = left <= 0 ? 'var(--lime)' : '';
    el.innerHTML = `<div class="grow"><div class="tiny" style="font-weight:800;opacity:.7">${left <= 0 ? 'Go' : 'Rest'}</div><div class="big">${left <= 0 ? '0:00' : mmss(Math.ceil(left))}</div></div><button data-pa="restAdj" data-pv="-15">−15s</button><button data-pa="restAdj" data-pv="15">+15s</button><button data-pa="restSkip">Skip</button>`;
  }
  A.restAdj = v => { if (REST) { REST.end += +v * 1000; drawRest(); } };
  A.restSkip = () => stopRest();

  // ----- result form (after a timer, or typed in) -----
  function resultFields(c) {
    switch (c.format) {
      case 'amrap': return [['rounds', 'Rounds', 'numeric'], ['reps', 'Extra reps', 'numeric']];
      case 'fortime': case 'ladder': return [['time', 'Time (mm:ss)', 'text']];
      case 'rft': return [['time', 'Time (mm:ss)', 'text'], ['rounds', 'Rounds done', 'numeric']];
      case 'deathby': return [['minutes', 'Minutes completed', 'numeric']];
      case 'steady': return [['time', 'Time (mm:ss)', 'text'], ['dist', 'Distance (e.g. 5.2 km)', 'text']];
      case 'intervals': return [['rounds', 'Intervals done', 'numeric'], ['dist', 'Distance or calories (optional)', 'text']];
      case 'emom': return [['rounds', 'Rounds done', 'numeric']];
      case 'test': return [['time', 'Time (mm:ss)', 'text']];
      default: return [];
    }
  }
  function resultForm(k, pre) {
    const c = cardAt(k), lg = logOf(k), r = Object.assign({}, lg.result || {}, pre || {});
    if (r.time != null && typeof r.time === 'number') r.timeTxt = mmss(r.time);
    openOv({
      render: () => `<h2>${esc(c.title)}</h2><div class="small muted">${esc(cardSummary(c))}</div>
        ${resultFields(c).map(([f, l, m]) => `<div class="lbl">${l}</div><input data-rf="${f}" inputmode="${m}" value="${esc(f === 'time' ? (r.timeTxt || '') : r[f] == null ? '' : r[f])}">`).join('')}
        <div class="lbl">Note</div><input data-rf="note" value="${esc(r.note || '')}" placeholder="optional">
        <button class="btn block" style="margin-top:16px" data-pa="resultSave" data-pv="${k}">Save result</button>`
    });
  }
  A.resultSave = (k, el) => {
    const o = ovOf(el), lg = logOf(k), r = Object.assign({}, lg.result || {});
    o.box.querySelectorAll('[data-rf]').forEach(i => { const f = i.dataset.rf, v = i.value.trim(); if (f === 'time') r.time = v ? window.MHParse.parseTime(v, 'm') : null; else r[f] = v; });
    lg.result = r; lg.status = 'done'; saveAct(); closeOv(o); closeOv(OV.find(x => x.timerK === k)); render();
  };

  // ----- timer view (EMOM, intervals, AMRAP, for time, steady, run/erg intervals...) -----
  function stepsForMinute(steps, k) {
    const slotted = steps.filter(s => s.slot != null);
    if (!slotted.length) return steps;
    const nums = slotted.filter(s => typeof s.slot === 'number').map(s => s.slot), cyc = nums.length ? Math.max(...nums) : 0;
    const hit = steps.filter(s => s.slot === (k % 2 ? 'odd' : 'even') || (typeof s.slot === 'number' && ((k - 1) % cyc) + 1 === s.slot));
    return hit.length ? hit : steps.filter(s => s.slot == null);
  }
  function buildSegs(c) {
    const segs = [], steps = c.steps || [];
    const first = c.format === 'emom' ? stepsForMinute(steps, 1) : steps;
    segs.push({ kind: 'prep', dur: 10, label: 'Get ready', steps: first });
    switch (c.format) {
      case 'emom':
        for (let k = 1; k <= c.rounds; k++) segs.push({ kind: 'work', dur: c.every, label: `${c.every === 60 ? 'Minute' : 'Round'} ${k} of ${c.rounds}`, steps: stepsForMinute(steps, k) });
        break;
      case 'intervals': {
        const slotted = steps.some(s => s.slot != null);
        for (let k = 1; k <= c.rounds; k++) {
          const work = c.pyramid ? c.works[k - 1] : c.work;
          const st = slotted ? stepsForMinute(steps, k) : steps.length > 1 ? [steps[(k - 1) % steps.length]] : steps;
          segs.push({ kind: 'work', dur: work.sec != null ? work.sec : null, target: work.sec == null ? work.raw : '', label: `${c.tabata ? 'Round' : 'Interval'} ${k} of ${c.rounds}`, steps: st, lap: work.sec == null });
          const rest = c.restEqWork ? work.sec : c.rest;
          if (k < c.rounds && (rest || c.restOpen)) segs.push({ kind: 'rest', dur: c.restOpen ? null : rest, label: 'Rest', steps: [], lap: c.restOpen });
        }
        break;
      }
      case 'amrap': segs.push({ kind: 'work', dur: c.dur, label: `AMRAP ${mmss(c.dur)}`, steps, counter: true }); break;
      case 'test': segs.push({ kind: 'work', dur: c.dur, label: `Test · ${mmss(c.dur)}`, steps, early: true }); break;
      case 'deathby': for (let k = 1; k <= 60; k++) segs.push({ kind: 'work', dur: 60, label: `Minute ${k}`, big: `${k} rep${k > 1 ? 's' : ''}`, steps }); break;
      case 'steady': segs.push({ kind: 'work', dur: c.amount && c.amount.sec != null ? c.amount.sec : null, target: c.amount && c.amount.sec == null ? c.amount.raw : '', label: c.target ? c.target : 'Steady', steps: steps.length ? steps : [{ name: c.title }], lap: !(c.amount && c.amount.sec != null), up: !(c.amount && c.amount.sec != null) }); break;
      default:
        segs.push({ kind: 'work', dur: null, cap: c.cap || null, up: true, label: c.format === 'rft' ? `${c.rounds} rounds for time` : c.format === 'ladder' ? `${c.scheme.join('-')} for time` : 'For time', steps, counter: c.format === 'rft', lap: true, finish: true });
    }
    return segs;
  }
  // Where are we? Worked out from the clock every time, so it is right after the screen locks or the app reopens.
  function timerPos(segs, run, now) {
    const t = (run.stopped || run.paused || now) - run.t0 - run.pausedMs;
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      let d = s.dur != null ? s.dur * 1000 : run.laps[i] != null ? run.laps[i] : null;
      if (d == null && s.cap && t - acc >= s.cap * 1000) d = s.cap * 1000;
      if (d == null) return { i, el: t - acc, rem: null };
      if (t < acc + d) return { i, el: t - acc, rem: acc + d - t };
      acc += d;
    }
    return { done: true, i: segs.length - 1, total: acc };
  }
  let wakeLock = null;
  async function wake(on) {
    try {
      if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } }
      else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && OV.some(o => (o.guided && ACT && ACT.guide && ACT.guide.mode==='work') || o.timerK || (o.stepTimer && o.st.end != null && remainingMs(o.st) > 0))) wake(true); });
  function timerView(k) {
    const c = cardAt(k), lg = logOf(k), segs = buildSegs(c);
    let tick = 0, lastI = -1;
    const o = openOv({
      full: true,
      render: () => {
        const run = lg.run;
        if (!run) return `<div class="timer idle"><div class="tb"><button data-pa="closeOv">${ic('close')}</button><span class="lab">${FMT[c.format]}</span><span style="width:42px"></span></div>
          <div class="mid"><div class="ex">${esc(c.title)}</div><div class="det">${esc(cardSummary(c))}</div>
          <div class="steps" style="margin-top:18px">${c.steps.map(s => esc(stepText(s)) + ' ' + stepGuide(s) + (s.slot ? ` <span class="dim">(${s.slot})</span>` : '')).join('<br>')}</div>
          ${(c.notes || []).map(n => `<div class="small muted" style="margin-top:10px">${esc(n)}</div>`).join('')}</div>
          <div class="small muted" style="text-align:center;margin-bottom:12px">The screen stays on while the timer runs. If the phone locks, the timer keeps the right time when you come back.</div>
          <div class="ctl"><button data-pa="tManual">Enter result</button><button class="main" data-pa="tStart">${ic('play', 20)} Start</button></div></div>`;
        const p = timerPos(segs, run, Date.now());
        if (p.done || run.stopped) return `<div class="timer done"><div class="tb"><button data-pa="closeOv">${ic('close')}</button><span class="lab">Finished</span><span style="width:42px"></span></div>
          <div class="mid"><div class="ex">${esc(c.title)}</div><div class="clock" style="font-size:72px">${mmss(workTime(segs, run) / 1000)}</div><div class="det">Total time</div></div>
          <div class="ctl"><button data-pa="tReset">Reset</button><button class="main" data-pa="tResult">Save result</button></div></div>`;
        const s = segs[p.i], nx = segs.slice(p.i + 1).find(x => x.kind === 'work');
        const showSteps = s.steps.length > 1 || ['amrap', 'fortime', 'rft', 'ladder', 'test'].includes(c.format);
        const main = s.kind === 'rest' ? 'Rest' : s.kind === 'prep' ? (s.steps[0] ? stepText(s.steps[0], false) : c.title) : s.big || (showSteps ? '' : s.steps[0] ? (s.steps[0].complex ? 'Complex' : s.steps[0].name) : c.title);
        const det = s.kind === 'work' && !showSteps && s.steps[0] ? [s.steps[0].complex ? s.steps[0].parts.map(x => stepText(x, false)).join(' · ') : (s.steps[0].amount ? s.steps[0].amount.raw : s.steps[0].reps ? s.steps[0].reps + (s.steps[0].side ? '/side' : '') + ' reps' : ''), s.steps[0].load ? loadText(s.steps[0].load, s.steps[0].name) : '', s.target].filter(Boolean).join(' · ') : s.target || '';
        const clock = s.dur != null ? mmss(Math.ceil(p.rem / 1000)) : mmss(p.el / 1000);
        return `<div class="timer ${s.kind}"><div class="tb"><button data-pa="closeOv" aria-label="Close">${ic('close')}</button><span class="lab">${esc(s.label)}</span><button data-pa="tPause" aria-label="Pause">${ic(run.paused ? 'play' : 'pause')}</button></div>
          <div class="mid">${main ? `<div class="ex">${esc(main)} ${s.kind === 'work' && !showSteps && s.steps[0] ? stepGuide(s.steps[0]) : ''}</div>` : ''}${det ? `<div class="det">${esc(det)}</div>` : ''}
            ${showSteps && s.kind === 'work' ? `<div class="steps">${s.steps.map(x => esc(stepText(x))+' '+stepGuide(x)).join('<br>')}</div>${c.format === 'ladder' ? `<div class="det" style="margin-top:6px">Reps: ${c.scheme.join(' – ')}</div>` : ''}` : ''}
            <div class="clock" id="pgTclock">${run.paused ? 'II' : clock}</div>
            ${s.cap ? `<div class="det">cap ${mmss(s.cap)}</div>` : ''}
            ${s.counter ? `<div class="counter"><button data-pa="tRound" data-pv="-1">−</button><div><b>${lg.rc || 0}</b><div class="small" style="opacity:.7">rounds</div></div><button data-pa="tRound" data-pv="1">+</button></div>` : ''}
            ${nx && s.kind !== 'work' ? `<div class="next">Next: ${esc(nx.steps.map(x => stepText(x)).join(' + ') || nx.label)}</div>` : nx && s.kind === 'work' && nx !== s ? `<div class="next">Then: ${esc(nx.label)}</div>` : ''}</div>
          <div class="ctl">${s.lap ? `<button class="main" data-pa="tLap">${s.finish ? 'Done' : s.kind === 'rest' ? 'Ready' : 'Lap done'}</button>` : ''}
            ${s.early ? `<button class="main" data-pa="tStop">Done early</button>` : ''}
            ${c.format === 'deathby' ? `<button class="main" data-pa="tStop">Couldn't finish</button>` : ''}
            ${!s.lap && !s.early && c.format !== 'deathby' ? `<button data-pa="tSkipSeg">Skip ${s.kind === 'rest' ? 'rest' : 'ahead'}</button><button data-pa="tStop">End</button>` : `<button data-pa="tStop">End</button>`}</div></div>`;
      },
      after: o => {
        clearInterval(tick);
        tick = setInterval(() => {
          const run = lg.run; if (!run || run.paused) return;
          const p = timerPos(segs, run, Date.now());
          if (p.done || p.i !== lastI) {
            const prev = lastI; lastI = p.i;
            if (prev !== -1 || p.done) { o.redraw(); const t = o.box.querySelector('.timer'); if (t) t.classList.add('flash'); }
            return;
          }
          const s = segs[p.i], el = o.box.querySelector('#pgTclock');
          if (el) el.textContent = s.dur != null ? mmss(Math.ceil(p.rem / 1000)) : mmss(p.el / 1000);
        }, 200);
        if (lg.run && !lg.run.stopped) { lastI = timerPos(segs, lg.run, Date.now()).i; wake(true); }
      },
      onClose: () => { clearInterval(tick); wake(false); render(); }
    });
    o.timerK = k; o.segs = segs;
  }
  function workTime(segs, run) {
    const p = timerPos(segs, run, Date.now()), prep = segs[0].kind === 'prep' ? segs[0].dur * 1000 : 0;
    if (p.done) return p.total - prep;
    let acc = 0; for (let i = 0; i < p.i; i++) acc += segs[i].dur != null ? segs[i].dur * 1000 : run.laps[i] || 0;
    return acc + p.el - prep;
  }
  const tO = el => ovOf(el);
  const tLog = el => logOf(tO(el).timerK);
  A.tStart = (v, el) => { const lg = tLog(el); lg.run = { t0: Date.now(), pausedMs: 0, paused: null, laps: {}, stopped: null }; lg.rc = 0; saveAct(); wake(true); tO(el).redraw(); };
  A.tManual = (v, el) => resultForm(tO(el).timerK);
  A.tPause = (v, el) => { const r = tLog(el).run; if (r.paused) { r.pausedMs += Date.now() - r.paused; r.paused = null; } else r.paused = Date.now(); saveAct(); tO(el).redraw(); };
  A.tLap = (v, el) => {
    const o = tO(el), lg = tLog(el), r = lg.run, p = timerPos(o.segs, r, Date.now());
    r.laps[p.i] = p.el; saveAct();
    if (o.segs[p.i].finish) { r.stopped = Date.now(); saveAct(); }
    o.redraw();
  };
  A.tSkipSeg = (v, el) => { const o = tO(el), r = tLog(el).run, p = timerPos(o.segs, r, Date.now()); if (p.rem != null) r.t0 -= p.rem; saveAct(); o.redraw(); };
  A.tStop = (v, el) => { const r = tLog(el).run; r.stopped = Date.now(); if (r.paused) { r.pausedMs += Date.now() - r.paused; r.paused = null; } saveAct(); tO(el).redraw(); };
  A.tReset = (v, el) => { const lg = tLog(el); lg.run = null; lg.rc = 0; saveAct(); tO(el).redraw(); };
  A.tRound = (d, el) => { const lg = tLog(el); lg.rc = Math.max(0, (lg.rc || 0) + +d); saveAct(); tO(el).redraw(); };
  A.tResult = (v, el) => {
    const o = tO(el), c = cardAt(o.timerK), lg = tLog(el), segs = o.segs, run = lg.run, p = timerPos(segs, run, Date.now());
    const pre = ['fortime', 'rft', 'ladder', 'steady', 'test'].includes(c.format) ? { time: Math.round(workTime(segs, run) / 1000) } : {};
    if (c.format === 'amrap' || c.format === 'rft') pre.rounds = lg.rc || '';
    if (c.format === 'deathby') pre.minutes = Math.max(0, p.i - 1);
    if (c.format === 'emom') pre.rounds = Math.max(0, Math.min(c.rounds, p.done ? c.rounds : p.i - 1));
    if (c.format === 'intervals') pre.rounds = segs.slice(1, p.done ? segs.length : p.i).filter(s => s.kind === 'work').length;
    lg.result = Object.assign({}, lg.result || {}, pre); saveAct();
    resultForm(o.timerK, pre);
  };

  // =====================================================================
  // ENTRY POINTS (the + menu, the Me tab, the feed)
  // =====================================================================
  // "New session" in Log workout: today's planned sessions first (when the Planner is on), then the library, then a quick session.
  // back: opened from Log a workout, which stays open underneath; the back arrow returns to it.
  function startPicker({ back = false } = {}) {
    if (ACT) return openActive();
    load();
    let q = '';
    const o = openOv({
      full: true, picker:true,
      render: () => {
        const T = today(), planned = FL().program ? planFor(T).filter(x => x !== 'rest' && sesById(x) && dayStatus(T, x) !== 'done') : [];
        const list = library(q);
        return `<div class="fbar"><button class="ibtn" data-pa="closeOv" aria-label="${back ? 'Back' : 'Close'}">${ic(back ? 'back' : 'close')}</button><div class="t">New session</div><span style="width:40px"></span></div>
          <div class="fbody">
          ${planned.length ? `<div class="lbl" style="margin-top:4px">Planned for today</div>${planned.map(id => sesRow(sesById(id), 'pkStart', id)).join('')}` : ''}
          <div class="lbl">${planned.length ? 'Or select another' : 'Select a session to work out'}</div><input id="pgPkQ" placeholder="Search sessions" value="${esc(q)}" style="margin:0 0 6px">
          ${list.map(x => sesRow(x.s, 'pkStart', x.v)).join('') || '<div class="small muted" style="padding:10px 2px">No sessions yet.</div>'}
          <button class="btn gray block" style="margin-top:14px" data-pa="sesImport">${ic('plus', 18)}Add a new session</button></div>`;
      },
      after: o => { const i = o.box.querySelector('#pgPkQ'); if (i) i.oninput = () => { q = i.value; const p = i.selectionStart; o.redraw(); const n = o.box.querySelector('#pgPkQ'); n.focus(); n.setSelectionRange(p, p); }; }
    });
    o.live = true;
  }
  const leaveLog = () => { const w = W(); if (w && w.closeSheets) w.closeSheets(); };
  A.pkStart = (v, el) => { closeOv(ovOf(el)); leaveLog(); startWorkout({ sessionId: v }); };
  A.pkQuick = async (v, el) => { closeOv(ovOf(el)); leaveLog(); const r = await ask({ title: 'Quick session', input: { ph: 'Name, e.g. Pickup basketball' }, buttons: [{ label: 'Start', v: 'ok' }] }); if (r) startWorkout({ name: r.text || 'Quick session' }); };
  A.openProgram = () => openProgram();
  A.openSessions = () => openSessions();
  A.woResume = () => openActive();
  A.woStart = id => startWorkout({ sessionId: id });

  // Workout landing page cards use shared session metadata, not hard-coded summaries.
  const WO_ICONS={
    kettlebell:'<path d="M8 8V6a4 4 0 0 1 8 0v2"/><path d="M12 8a7 7 0 0 1 7 7v2a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-2a7 7 0 0 1 7-7z"/>',
    dumbbell:'<path d="M6 7v10m12-10v10M3 10v4m18-4v4M6 12h12"/>',
    mobility:'<path d="M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM4 11l8-2 8 2m-8-2v6m0 0-5 6m5-6 5 6"/>',
    cardio:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bars:'<path d="M5 19v-5m5 5v-9m5 9V6m5 13V3"/>',
    bolt:'<path d="m13 2-8 12h6l-1 8 9-12h-6z"/>'
  };
  function woIcon(n,size=20){return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+WO_ICONS[n]+'</svg>';}
  function workoutCardIcon(s){
    const labels=[s.name,s.category].concat(s.equipment||[],s.tags||[]).join(' ').toLowerCase();
    return /kettlebell|\bkb\b/.test(labels)?'kettlebell':/mobility|stretch|yoga/.test(labels)?'mobility':/cardio|running|cycling|rowing/.test(labels)?'cardio':'dumbbell';
  }
  function workoutSessionCard(x){
    const s=x.s,ps=parsed(s),m=minsOf(s,ps),difficulty=Number(s.difficulty),strain=sessionStrainLabel(s);
    const chip=(icon,label)=>'<span class="wo-chip">'+woIcon(icon,15)+esc(label)+'</span>';
    return '<button class="wo-session" data-pa="sesOpen" data-pv="'+esc(x.v)+'"><span class="wo-session-top"><span class="wo-session-icon">'+woIcon(workoutCardIcon(s),30)+'</span><span class="wo-session-copy"><span class="wo-session-title">'+esc(s.name)+'</span><span class="wo-session-desc">'+esc(summaryOf(s,ps))+'</span></span><span class="wo-session-chev">'+ic('chev',19)+'</span></span><span class="wo-meta">'+(m>0?chip('clock','~'+Math.round(m)+' min'):'')+(difficulty>=1&&difficulty<=5?chip('bars','Difficulty '+difficulty+'/5'):'')+(strain?chip('cardio',strain):'')+'</span></button>';
  }
  // The Workout tab: a workout in progress (or today's plan, Planner users only), Start workout, then the session library.
  function workoutTab() {
    hydrateProgramCache();
    load(false);
    const ready=programReady();
    let h = ready?feedCard():'';
    if (!ACT) h += '<button class="wo-start" data-pa="woNow"><span class="wo-play">'+ic('play',18)+'</span>Start Workout<span class="wo-go">'+ic('chev',21)+'</span></button>';
    h += '<div class="wo-section"><h2>Sessions</h2><button class="wo-add" data-pa="sesImport">'+ic('plus',17)+'Add session</button></div>';
    if (!ready) return h + (programLoadFailed?'<div class="card col"><b>Could not load sessions</b><span class="sub">Check your connection and try again.</span><button class="btn ghost" data-pa="woRetry">Retry</button></div>':'<div class="wo-list" aria-label="Loading sessions" aria-busy="true">'+[1,2].map(()=>'<div class="wo-session wo-skeleton" aria-hidden="true"><div class="wo-session-top"><span class="wo-session-icon"></span><span class="wo-session-copy"><i></i><i></i><i></i></span></div><span class="wo-meta"><i></i><i></i></span></div>').join('')+'</div>');
    const list = library('');
    if (!list.length) return h + '<div class="card"><b>No sessions yet</b><p class="sub">Add one: paste a workout in any form and it gets set up for you.</p></div>';
    return h + '<div class="wo-list">' + list.map(workoutSessionCard).join('') + '</div>';
  }
  A.woRetry=()=>{load(true);W().render();};
  A.woNow = () => {hydrateProgramCache();if(!programReady()&&!ACT){load(false);toast('Loading your sessions.');return;}startPicker();};

  // The Me tab's one Planner row: Planner users only (sessions now live on the Workout tab).
  function meBoxes() {
    const f = FL();
    if (!f.program) return '';
    return `<button class="card row between" data-pa="openProgram" style="width:100%;text-align:left;gap:10px"><span class="col grow" style="gap:1px"><b>Planner</b><span class="sub" style="font-size:13px">Sessions, blocks and weekly plan</span></span>${f.admin ? '<span class="tag">ADMIN ONLY</span>' : ''}<span class="sub">›</span></button>`;
  }
  // In the feed (only you see it): a workout in progress, or what is planned for today.
  function feedCard() {
    if (ACT) return `<article class="card col" style="gap:8px;border-color:var(--lime)"><div class="row between"><b>Workout in progress</b><span class="tag lime">LIVE</span></div><span class="sub">${esc(ACT.name)} · started ${mmss((Date.now() - ACT.startAt) / 1000)} ago</span><div class="row"><button class="pill lime" data-pa="woResume">Resume</button></div></article>`;
    if (!FL().program) return '';
    const T = today(), items = planFor(T).filter(x => x !== 'rest' && sesById(x) && dayStatus(T, x) !== 'done');
    return items.map(id => {
      const s = sesById(id), p = parsed(s);
      return `<article class="card col" style="gap:8px"><div class="row between"><b>Today: ${esc(s.name)}</b><span class="tag">PLANNED</span></div><span class="sub">${sesMeta(s, p)} · only you see this</span>
        <div class="row" style="gap:8px"><button class="pill lime" data-pa="woStart" data-pv="${esc(id)}">Start</button><button class="pill" data-pa="sesOpenFeed" data-pv="${esc(id)}">Details</button></div></article>`;
    }).join('');
  }
  A.sesOpenFeed = id => A.sesOpen(id);
  let replayBusy=false;
  async function openFeedSession(id) {
    if(!FL().sessions&&!FL().program){toast('Training is not available for your account.');return;}
    if(ACT){toast('Finish or discard your current workout first.');W().closeSheets();openActive();return;}
    if(replayBusy)return;
    replayBusy=true;
    try {
      if(!sesById(id)) await load();
      if(ACT){W().closeSheets();openActive();return;}
      if(!sesById(id)){toast('This workout is no longer available.');return;}
      W().closeSheets();A.sesOpen(id);
    } finally {replayBusy=false;}
  }

  window.WAGProg = {
    init() { hydrateProgramCache();load(false); },
    open: openProgram, openSessions, startPicker, meBoxes, feedCard, workoutTab, openFeedSession, refreshVisible, workoutDeleted,
    refreshLibrary: () => load(),
    active: () => !!ACT
  };
  // The main page can render cached account state before this script finishes loading.
  // Warm the training library as soon as the module is available, even on the Feed.
  if(W()&&(FL().sessions||FL().program)){hydrateProgramCache();WAGProg.init();if(W().workoutVisible())W().render();}
})();
