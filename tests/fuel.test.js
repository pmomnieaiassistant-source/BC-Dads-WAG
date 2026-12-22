// Run with node tests/fuel.test.js. No Google, WHOOP or Claude requests.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const zone = 'America/New_York';
const me = { pid: 'a', name: 'Test' };
const context = vm.createContext({
  Utilities: {
    formatDate(date, tz, pattern) {
      const p = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(+date));
      if (pattern === 'HH') return p.slice(11, 13);
      return pattern === 'yyyy-MM-dd' ? p.slice(0, 10) : p.replace(' ', 'T');
    },
    getUuid: require('node:crypto').randomUUID
  }
});
for (const name of ['Code', 'Program', 'Fuel', 'FuelAI', 'FuelWhoop', 'FuelInsights', 'FuelPlan', 'FuelCoach']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/' + name + '.gs'), 'utf8'), context);
}

const db = { Fuel_Log: [], Fuel_Journal: [], Fuel_Whoop: [], Fuel_Photos: [] };
const asCells = row => context.rowArray_(context.HEAD.Fuel_Log, row);
Object.assign(context, {
  fuelLocked_: fn => fn(),
  tab_(name) {
    const data = [context.HEAD[name], ...db[name].map(asCells)];
    return {
      getLastRow: () => data.length, getLastColumn: () => data[0].length,
      getRange: (r, c, height, width) => ({
        getValues: () => data.slice(r - 1, r - 1 + height).map(row => row.slice(c - 1, c - 1 + width))
      })
    };
  },
  appendRows_(name, rows) { rows.forEach(row => db[name].push({ ...row, _row: db[name].length + 2 })); },
  updateRow_(name, index, row) { db[name][index - 2] = { ...row, _row: index }; },
  readTable_: name => db[name] || [],
  readPeople_: () => [{ ...me, key: 'key', active: true }, { pid: 'b', key: 'other', active: true }],
  readSettings_: () => ({ fuel_who: 'a', timezone: zone }),
  fuelWhoopState_: () => ({ connected: false, enabled: false }),
  fuelWhoopMeta_: () => ({ weight: 200, height_in: 70 })
});

const api = (action, fields) => context.handleApi_({ k: 'key', action, ...fields });
const beer = { name: 'Beer', category: 'alcohol', quantity: 5, unit: 'can', calories: 600, alcohol_drinks: 5, carbs_g: 50 };
const coffee = { name: 'Latte', category: 'coffee', quantity: 12, unit: 'fl oz', caffeine_mg: 98, calories: 80 };
const row = { participant_id: 'a', local_date: '2026-01-01', local_time: '23:51', created_at: '2026-01-02T04:51:00Z',
  entry_id: 'original', status: 'active', items: JSON.stringify([beer, coffee]), calories: '680', thumb: '/9j/TEST' };
context.appendRows_('Fuel_Log', [row, { ...row, participant_id: 'b', entry_id: 'unrelated' }]);

assert.equal(api('fuelState', { k: 'other' }).error, 'not_allowed');
assert.equal(api('fuelState').fuel.entries.length, 1);
assert.equal(api('fuelState').fuel.days['2026-01-01'].coffee, 1);
assert.equal(api('fuelPhotos', { ids: ['unrelated'] }).photos.length, 0);
assert.equal(api('fuelDelete', { id: 'unrelated' }).ok, false);
assert.equal(context.fuelDay_(new Date('2026-03-08T08:10Z'), zone), '2026-03-08');
assert.equal(context.fuelDay_(new Date('2026-11-01T08:59Z'), zone), '2026-10-31');
const repeat = { id: 'original', index: 0, when: '2026-01-02T01:25', requestId: 'one_more_beer' };
const repeated = api('fuelRepeat', repeat);
assert.equal(repeated.fuel.entries[0].calories, 120);
assert.equal(repeated.fuel.days['2026-01-01'].alcohol, 6);
assert.equal(repeated.fuel.days['2026-01-01'].carbs, 60);
assert.equal(api('fuelRepeat', repeat).fuel.entries.length, 2);
assert.equal(api('fuelChange', { kind: 'time', id: repeated.entry, when: '2026-02-31T17:00' }).ok, false);
assert.equal(api('fuelChange', { kind: 'pin', id: 'original', value: true }).fuel.entries[1].thumb, row.thumb);

let calls = 0;
context.fuelAI_ = (person, settings, tz, system, parts) => {
  calls++;
  if (calls === 1) assert.equal(parts.filter(p => p.type === 'image').length, 3); // reference, plate, leftovers
  return { usage: {}, result: { action: 'log', summary: 'Lunch', items: [{ name: 'Soup', category: 'meal', calories: 270 }],
    consumed: '2026-01-01T13:00', reply: 'Logged.', question: 'How much?' } };
};
const photo = { image: '/9j/AAAA', image2: '/9j/BBBB', thumb: '/9j/CCCC', thumb2: '/9j/DDDD',
  pair: 'after', requestId: 'first_photo' };
const meal = api('fuelLog', photo);
assert.equal(meal.ok, true, meal.error);
assert.equal(meal.fuel.entries.at(-1).when, '2026-01-01T13:00');
assert.equal(meal.fuel.entries.at(-1).photo2, photo.thumb2);
assert.equal(api('fuelLog', photo).entry, meal.entry);
assert.equal(calls, 1);
context.fuelAI_ = () => ({ usage: {}, result: { action: 'none', reply: 'I assumed one bowl.' } });
const question = api('fuelLog', { about: meal.entry, text: 'Why?', requestId: 'test_question' });
assert.equal(question.fuel.entries.at(-1).chat.length, 2);
assert.equal(question.fuel.entries.at(-1).calories, 270);
context.fuelAI_ = () => ({ usage: {}, result: { action: 'update', entry_id: 'unrelated', items: [coffee], summary: 'Coffee' } });
const edit = api('fuelLog', { about: meal.entry, text: 'Just coffee', requestId: 'test_edit' });
assert.equal(edit.entry, meal.entry);
assert.equal(edit.fuel.entries.at(-1).calories, 80);
assert.equal(edit.fuel.entries.at(-1).photo2, photo.thumb2);
const attachment = { about: meal.entry, image: '/9j/BBBB', thumb: '/9j/EEEE', requestId: 'test_attachment' };
assert.equal(api('fuelLog', attachment).fuel.entries.at(-1).extra[0], attachment.thumb);
assert.equal(api('fuelLog', attachment).fuel.entries.at(-1).photo2, photo.thumb2);
assert.equal(db.Fuel_Photos.length, 1);
assert.equal(api('fuelPhotos', { ids: [meal.entry] }).photos[0].extra.length, 1);
assert.equal(api('fuelChange', { kind: 'complete', day: '2026-01-01', value: true }).fuel.complete['2026-01-01'], true);
assert.equal(api('fuelChange', { kind: 'weight', day: '2026-01-01', value: 182.5 }).fuel.weight['2026-01-01'], 182.5);
const health = context.fuelMapHealth_({
  cycles: [{ id: 4, start: '2026-01-02T03:00Z', score: { strain: 12, kilojoule: 4184 } }],
  sleep: [{ id: 'sleep', cycle_id: 4, end: '2026-01-02T12:00Z',
    score: { stage_summary: { total_light_sleep_time_milli: 18000000, total_slow_wave_sleep_time_milli: 3600000, total_rem_sleep_time_milli: 7200000 } } },
    { nap: true, end: '2026-01-02T20:00Z', score: { sleep_performance_percentage: 99 } }],
  recovery: [{ sleep_id: 'sleep', score: { recovery_score: 67 } }], workouts: []
}, zone);
assert.equal(health['2026-01-02'].sleep, 480);
assert.equal(health['2026-01-02'].recovery, 67);
assert.equal(health['2026-01-02'].burn, 1000);
assert.equal(health['2026-01-02'].sleepScore, undefined);
const report = context.fuelWeekly_({ '2026-01-01': { cal: 600, complete: true }, '2026-01-02': { cal: 200 } }, '2026-01-04');
assert.equal(report.average, 600);
assert.equal(report.calories, 800);


// Targets: formula fallback until WHOOP has three recent days, then WHOOP burn.
let fuelNow = api('fuelState').fuel;
assert.equal(fuelNow.targets.missing.join(), 'sex,birthday');
assert.equal(fuelNow.profile.deficit, 0);
assert.equal(api('fuelChange', { kind: 'profile', value: { deficit: 900 } }).ok, false);
assert.equal(api('fuelChange', { kind: 'profile', value: { protein_pct: 40 } }).ok, false);
fuelNow = api('fuelChange', { kind: 'profile', value: { sex: 'male', birth: '1987-07-22', goal_lb: 190 } }).fuel;
const t = fuelNow.targets;
assert.equal(t.source, 'formula');
assert.equal(t.weight.lb, 182.5); // latest weigh-in beats the WHOOP profile weight
assert.equal(t.calories, t.maintenance);
assert.equal(t.protein, Math.round(t.calories * 0.32 / 4));
const targets = context.fuelTargets_({ ...context.FUEL_PROFILE_DEFAULTS, sex: 'male', birth: '1987-07-22', deficit: 400, goal_lb: 190 },
  {}, { '2026-12-14': 2700, '2026-12-15': 2800, '2026-12-16': 2900 }, {}, { weight: 200, height_in: 70 }, '2026-12-17');
assert.equal(targets.source, 'whoop');
assert.equal(targets.maintenance, 2800);
assert.equal(targets.calories, 2400);
assert.equal(targets.age, 39);
assert.equal(targets.weeks, 13);
assert.equal(context.fuelTally_({ calories: 500, protein: 40, carbs: -10, fat: 0 }), 'Left today: 500 cal · 40g protein · 10g carbs over · 0g fat.');
// Check-in: flat weight against a predicted loss suggests a lower maintenance.
const days = {}, burns = {}, weights = {};
for (let i = 1; i <= 28; i++) {
  const d = context.addDays_('2026-12-22', -i);
  days[d] = { cal: 2300, complete: true }; burns[d] = 2800; weights[d] = 200;
}
const checkin = context.fuelCheckin_(days, burns, weights, '2026-12-22', 0);
assert.equal(checkin.expected, -3);
assert.equal(checkin.suggest, -300);

console.log('Fuel journal regression checks passed.');

// Product lookup is isolated from journal data and can fail without losing a meal.
const sourceUrl = 'https://example.org/product';
const product = 'Example string cheese 28 g stick';
const sample = { name: 'Example string cheese', lookup: product, source: 'estimate',
  quantity: 2, servings: 2, calories: 130, carbs_g: 3, fat_g: 10, protein_g: 12 };
const lookupAI = { result: { items: [sample] }, usage: {} };
const response = { stop_reason: 'end_turn', content: [
  { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: sourceUrl }] },
  { type: 'text', text: JSON.stringify({ url: sourceUrl, calories: 80, carbs_g: 1, fat_g: null }) }
] };
let searches = 0;
context.fuelAI_ = (person, settings, tz, system, query, schema, search) => {
  searches++;
  assert.equal(query, product);
  assert.equal(search, true);
  return context.fuelWebResult_(response);
};
const enrich = it => context.fuelEnrich_(me, {}, zone, [it], lookupAI);
assert.equal(enrich({...sample, source:'label'}), false);
assert.equal(searches, 0);
const sticks = {...sample};
assert.equal(enrich(sticks), true);
assert.deepEqual([sticks.calories, sticks.carbs_g, sticks.fat_g, sticks.source, sticks.webUrl],
  [160, 2, 10, 'estimate', sourceUrl]);
response.content[0].content = [];
assert.equal(enrich({...sample}), false);
context.Logger = { log() {} };
context.fuelAI_ = () => { throw Error('Search disabled'); };
assert.equal(enrich({...sample}), false);

// Coaching uses only the previous fourteen days, including day fourteen.
const windowBurn = {'2026-12-22':9500,'2026-12-21':2500,'2026-12-18':2600,'2026-12-08':3000,'2026-12-07':9999};
assert.equal(context.fuelTargets_(context.FUEL_PROFILE_DEFAULTS, {}, windowBurn, {}, {}, '2026-12-22').base, 2700);
assert.equal(context.fuelWeekStart_('2026-12-22'), '2026-12-20');
const sugarFood = context.fuelCleanItem_({...sample,sugar_g:14,added_sugar_g:6});
const single = context.fuelOne_(sugarFood);
assert.equal(single.sugar_g, 7);
assert.equal(single.added_sugar_g, 3);
const sugarDay = context.fuelNutrition_([{...row,items:JSON.stringify([single, coffee])}])['2026-01-01'];
assert.equal(sugarDay.sugar,7);
assert.equal(sugarDay.addedSugar,3);
assert.equal(sugarDay.addedSugarPartial,true);
assert.equal(context.fuelCleanItem_(coffee).sugar_g,null);
const wk = api('fuelState').fuel.coaching.week;
const proposal = {title:'Small steps', win:'Good start',focus:'Keep protein steady.', tip:'Try yogurt', rules:'Maintain for two weeks',
  answer:'Here’s a draft.',propose:true,tracking:false,temporary:false,deficit:75,protein:125,caffeine:240,addedSugar:35,drinks_week:10};
context.fuelAI_ = (person,settings,tz,system,query) => {
  assert.equal(system,context.FUEL_COACH_PROMPT);
  assert.equal(JSON.parse(query).today,context.fuelDay_(new Date(),tz));
  return {result:proposal};
};
function coach(id,op,data={}) {
  const revision=api('fuelState').fuel.coaching.cards[id]?.revision || '';
  return api('fuelCoach',{id,op,revision,...data});
}
assert.equal(coach('master','draft').ok,true);
assert.equal(coach('master','approve',{automatic:true}).fuel.profile.deficit,0);
assert.equal(coach(wk,'draft').fuel.profile.deficit,0);
assert.equal(coach(wk,'approve',{revision:'stale'}).ok,false);
const accepted=coach(wk,'approve').fuel;
assert.equal(accepted.targets.deficit,75);
assert.equal(accepted.targets.protein,125);
assert.equal(accepted.profile.drinks_week,10);
assert.equal(coach(wk,'chat',{text:'Try tracking only'}).fuel.coaching.cards[wk].chat.length,2);
assert.equal(coach(wk,'discard').fuel.coaching.cards[wk].approved.deficit,75);
assert.equal(coach('2000-01-01','chat',{text:'change history'}).ok,false);
assert.equal(coach(wk,'approve',{k:'other'}).error,'not_allowed');
const prev=context.addDays_(wk,-7);
assert.equal(context.fuelActiveWeek_({coach:{[prev]:{approved:proposal},[wk]:{approved:{temporary:true}}}},context.addDays_(wk,7)),proposal);
context.appendRows_('Fuel_Journal',[{participant_id:'a',kind:'opie',id:'example01',data:JSON.stringify({text:'Go slower',scope:'master'})}]);
assert.equal(api('fuelState').fuel.coaching.inbox.length,1);
assert.equal(coach('master','chat',{inbox:'example01',text:'Go slower'}).fuel.coaching.inbox.length,0);
console.log('Fuel coaching checks passed');

// Automatic proposals are opt-in, generated once, and never apply themselves.
const props = {};
context.PropertiesService = { getScriptProperties: () => ({
  getProperty:k=>props[k], setProperty:(k,v)=>{props[k]=v;}
}) };
db.Fuel_Journal=db.Fuel_Journal.filter(r=>r.kind!=='coach'||r.id==='master');
context.fuelHourly_();
const weekly = api('fuelState').fuel.coaching.cards[wk];
assert.ok(weekly.draft);
assert.equal(weekly.approved,undefined);
context.fuelHourly_();
assert.equal(api('fuelState').fuel.coaching.cards[wk].revision,weekly.revision);
assert.equal(api('fuelState').fuel.profile.deficit,0);
