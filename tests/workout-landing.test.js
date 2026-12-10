// node tests/workout-landing.test.js
const assert=require('assert'),fs=require('fs');
const read=n=>fs.readFileSync(__dirname+'/../'+n,'utf8'),p=read('prog.js'),h=read('index.html');
const top=h.slice(h.indexOf('<header class="top">'),h.indexOf('</header>',h.indexOf('<header class="top">')));
assert(top.includes('gasson-hall.svg'));assert(top.includes('hdrSub'));assert(!top.includes('syncBtn'));assert(!top.includes('refreshBtn'));
const code=p.slice(p.indexOf('  const WO_ICONS='),p.indexOf('  // The Workout tab:'));
const env=new Function('esc','parsed','minsOf','summaryOf','ic','cap1',code+';return {workoutCardIcon,workoutSessionCard};')(s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),()=>({}),(s)=>s.minutes||0,s=>s.summary||'',()=>'',s=>s[0].toUpperCase()+s.slice(1));
const sample={v:'s1',s:{name:'Kettlebell: Arms & Core',minutes:32,difficulty:3,intensity:'moderate',summary:'One bell <test>'}};
const card=env.workoutSessionCard(sample);
assert(card.includes('data-pa="sesOpen"'));assert(card.includes('data-pv="s1"'));assert(card.includes('~32 min'));assert(card.includes('Difficulty 3/5'));assert(!card.includes('Moderate'));assert(card.includes('&lt;test>'));assert.equal(env.workoutCardIcon(sample.s),'kettlebell');assert.equal(env.workoutCardIcon({name:'Mobility'}),'mobility');assert(!env.workoutSessionCard({v:'s2',s:{name:'Unrated'}}).includes('Difficulty'));
const settings=h.slice(h.indexOf('  function syncSettingsCard()'),h.indexOf('  function viewMe()'));
assert(settings.includes('Last WHOOP sync'));assert(settings.includes('data-a="syncNow"'));assert(settings.includes('data-a="refresh"'));assert(settings.includes('syncSettingsCard() + easyRow()'));
const busy=h.slice(h.indexOf('  function updateSyncControls()'),h.indexOf('  function typing()'));
const refreshControls=new Function('document','ui',busy+';return updateSyncControls;')({getElementById:()=>null},{});refreshControls();
const buttons={syncBtn:{classList:{toggle(){} }},refreshBtn:{classList:{toggle(){}}}};
const status={syncing:true};new Function('document','ui',busy+';updateSyncControls();')({getElementById:k=>buttons[k]},status);assert(buttons.syncBtn.disabled);assert(buttons.refreshBtn.disabled);assert.equal(buttons.syncBtn.textContent,'Syncing…');
assert(read('sw.js').includes("'gasson-hall.svg'"));assert(read('gasson-hall.svg').includes('Gasson Hall tower'));
console.log('Workout landing checks passed');
