// ================================================================
// FUEL: a private food and drink log on the WAG back end (its own page, fuel/).
// A photo and/or a line of text goes in; Claude works out what it was, how much, and the calories, and it is saved.
// Uses the same ANTHROPIC_API_KEY Script property as workout import.
//
// Who can use it: Settings > fuel_who: participant ids (e.g. p001, p005) or "all". Blank = the admins only.
// Cost guard: Settings > fuel_daily_limit (AI calls per person per day, default 80). Settings > fuel_model (default claude-opus-5-5)
// and fuel_effort (low, medium, high; default medium). Every call's token use is saved on its row.
// Storage: the Fuel_Log tab, one row per entry. Nothing here is shown in the WAG app, and WAG data is never sent to Fuel.
// ================================================================

var FUEL_TAB = 'Fuel_Log';
var FUEL_DAY_START_HOUR = 4;   // an entry before 4 am counts toward the day before

function fuelAllowed_(me, settings) { return whoAllowed_(settings.fuel_who, me, settings); }

function fuelApi_(me, action, req) {
  var settings = readSettings_();
  if (!fuelAllowed_(me, settings)) return { ok: false, error: 'not_allowed' };
  var tz = settings.timezone || 'America/New_York';
  if (action === 'fuelState') return { ok: true, fuel: fuelState_(me, tz) };
  if (action === 'fuelLog') { var r = fuelLog_(me, req, settings, tz); r.fuel = fuelState_(me, tz); return r; }
  if (action === 'fuelDelete') {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) throw new Error('Busy for a moment. Try again.');
    try {
      var row = fuelRows_(me).filter(function(x) { return x.entry_id === str_(req.id); })[0];
      if (!row) throw new Error('That entry was not found.');
      row.status = 'deleted'; row.updated_at = nowIso_();
      updateRow_(FUEL_TAB, row._row, row);
    } finally { try { lock.releaseLock(); } catch (e) {} }
    return { ok: true, message: 'Deleted.', fuel: fuelState_(me, tz) };
  }
  return { ok: false, error: 'Unknown action: ' + action };
}

function fuelRows_(me) {
  return readTable_(FUEL_TAB).filter(function(r) { return r.participant_id === me.pid && str_(r.status) !== 'deleted' && r.entry_id; });
}

function fuelItems_(r) { try { var a = JSON.parse(r.items || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

function fuelPublic_(r) {
  return { id: r.entry_id, at: r.created_at, day: r.local_date, time: r.local_time, text: r.text, thumb: r.thumb, items: fuelItems_(r),
    calories: num_(r.calories, 0), summary: r.summary, question: r.question, answer: r.answer };
}

// The person's entries (newest first, last 60 days) and a few running numbers.
function fuelState_(me, tz) {
  var rows = fuelRows_(me);
  var today = fuelDay_(new Date(), tz), t0 = dayNum_(today);
  var recent = rows.filter(function(r) { return r.local_date && dayNum_(r.local_date) > t0 - 60; });
  recent.sort(function(a, b) { return str_(b.created_at).localeCompare(str_(a.created_at)); });
  var mon = t0 - ((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7);
  var s = { today: today, calToday: 0, cal7: 0, days7: {}, drinksWeek: 0, drinks7: 0, coffeeToday: 0, coffee7: 0, late30: 0 };
  recent.forEach(function(r) {
    var d = dayNum_(r.local_date), items = fuelItems_(r), cal = num_(r.calories, 0);
    var drinks = 0, coffee = 0, food = false;
    items.forEach(function(it) {
      drinks += num_(it.alcohol_drinks, 0);
      if (it.category === 'coffee') coffee += num_(it.quantity, 1) || 1;
      if (it.category === 'meal' || it.category === 'snack' || it.category === 'dessert') food = true;
    });
    if (d === t0) { s.calToday += cal; s.coffeeToday += coffee; }
    if (d > t0 - 7) { s.cal7 += cal; s.days7[r.local_date] = 1; s.drinks7 += drinks; s.coffee7 += coffee; }
    if (d >= mon) s.drinksWeek += drinks;
    var hr = parseInt(str_(r.local_time).slice(0, 2), 10);
    if (d > t0 - 30 && food && (hr >= 23 || hr < FUEL_DAY_START_HOUR)) s.late30++;
  });
  var nDays = Object.keys(s.days7).length;
  var stats = { today: today, calToday: Math.round(s.calToday), calAvg7: nDays ? Math.round(s.cal7 / nDays) : 0,
    drinksWeek: Math.round(s.drinksWeek * 10) / 10, drinks7: Math.round(s.drinks7 * 10) / 10,
    coffeeToday: Math.round(s.coffeeToday * 10) / 10, coffeeAvg7: Math.round(s.coffee7 / 7 * 10) / 10, late30: s.late30 };
  return { entries: recent.map(fuelPublic_), stats: stats };
}

// The calendar day an entry belongs to: a 1 am snack is part of the night before.
function fuelDay_(d, tz) { return Utilities.formatDate(new Date(d.getTime() - FUEL_DAY_START_HOUR * 3600000), tz, 'yyyy-MM-dd'); }

var FUEL_ITEM_SCHEMA = { type: 'object', additionalProperties: false,
  required: ['name', 'quantity', 'unit', 'calories', 'per_unit_calories', 'protein_g', 'carbs_g', 'fat_g', 'alcohol_drinks', 'caffeine_mg', 'category', 'details', 'matched'],
  properties: {
    name: { type: 'string' }, quantity: { type: 'number' }, unit: { type: 'string' }, calories: { type: 'number' }, per_unit_calories: { type: 'number' },
    protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' }, alcohol_drinks: { type: 'number' }, caffeine_mg: { type: 'number' },
    category: { type: 'string', enum: ['meal', 'snack', 'dessert', 'drink', 'alcohol', 'coffee', 'other'] },
    details: { type: 'string' }, matched: { type: 'string' } } };

var FUEL_SCHEMA = { type: 'object', additionalProperties: false, required: ['action', 'entry_id', 'summary', 'items', 'question', 'reply'],
  properties: {
    action: { type: 'string', enum: ['log', 'update', 'none'] },
    entry_id: { type: 'string' }, summary: { type: 'string' },
    items: { type: 'array', items: FUEL_ITEM_SCHEMA },
    question: { type: 'string' }, reply: { type: 'string' } } };

var FUEL_SYSTEM = [
  'You keep a private food and drink log for one person. Each message is a photo, a short note, or both: a food label, a plate of food, a drink, a beer can, a cup of coffee, or a note such as "3 scoops of this", "I had five of these", "another one of those", or a correction to an earlier entry.',
  '',
  'Work out what was eaten or drunk, how much, and the nutrition, and return JSON:',
  '- "action": "log" for something new that was eaten or drunk; "update" when the person is correcting or adding detail to an earlier entry (fewer scoops, it was whole milk, that was two beers not three) or answering your question about one; "none" when nothing was eaten or drunk (a question, a photo of nothing edible).',
  '- "entry_id": for "update", the id of the earlier entry being changed (from Recent entries); otherwise empty.',
  '- "summary": a short plain title for the whole entry, e.g. "2 Bud Light", "Chicken burrito bowl", "Coffee with whole milk".',
  '- "items": everything in the entry (for "update", the full corrected list for that entry, not just the change). Per item: "name"; "quantity" and "unit" (e.g. 3 scoop, 12 fl oz, 1 can, 1 plate); "calories" for that whole quantity; "per_unit_calories"; protein, carbs and fat in grams; "alcohol_drinks" in US standard drinks (14 g alcohol; a 12 oz 5% beer is 1.0), 0 if none; "caffeine_mg", 0 if none; "category" (coffee for any coffee drink, alcohol for any alcoholic drink, drink for other drinks, meal, snack, dessert, other); "details" (what is in it and any assumption, e.g. "8 oz brewed coffee, 4 oz whole milk"); "matched": the exact name of the Saved food you reused, or empty.',
  '- "question": one short question only when the answer would change the calories a lot and you cannot tell (portion size, what milk, how many). Otherwise empty. Still give your best estimate in "items".',
  '- "reply": one short friendly sentence back, e.g. "Logged 2 Bud Lights, 220 calories." No emoji.',
  '',
  'How to estimate:',
  '- Read nutrition labels exactly, and scale by what the person says they had ("3 scoops" of a label that lists 1 scoop).',
  '- Saved foods are things this person has logged before, with the details they confirmed. When the photo or note matches one (the same coffee, the same meal, the same beer), reuse its numbers and details and set "matched". Their own past answers beat generic estimates.',
  '- "Another one of those" or "same again" means the most recent matching entry; log it again as a new entry.',
  '- A plate of food: estimate typical portions from what you can see. Be realistic, not cautious; round calories to the nearest 5.',
  '- If several people\'s food is in a photo, log only what the note says this person had, or one serving if it does not say.'
].join('\n');

function fuelLog_(me, req, settings, tz) {
  var key = scrubKey_();
  if (!key) throw new Error('The AI is not set up (no ANTHROPIC_API_KEY).');
  var text = str_(req.text).slice(0, 2000), image = str_(req.image), thumb = str_(req.thumb), about = str_(req.about);
  if (!text && !image) throw new Error('Take a photo or type what you had.');
  if (image && (image.length > 4000000 || !/^[A-Za-z0-9+\/=]+$/.test(image))) throw new Error('That photo could not be read. Try again.');
  if (thumb && (thumb.length > 40000 || !/^[A-Za-z0-9+\/=]+$/.test(thumb))) thumb = '';

  var limit = parseInt(settings.fuel_daily_limit, 10); if (!(limit > 0)) limit = 80;
  var cache = CacheService.getScriptCache(), ck = 'fuel_' + me.pid + '_' + todayIso_(tz), n = parseInt(cache.get(ck) || '0', 10);
  if (n >= limit) throw new Error('That is the limit for today (' + limit + '). It resets tomorrow.');
  cache.put(ck, String(n + 1), 90000);

  var rows = fuelRows_(me).sort(function(a, b) { return str_(b.created_at).localeCompare(str_(a.created_at)); });
  // Saved foods: the latest version of every distinct item this person has logged.
  var saved = [], seen = {};
  rows.forEach(function(r) {
    fuelItems_(r).forEach(function(it) {
      var k = str_(it.name).toLowerCase(); if (!k || seen[k] || saved.length >= 120) return; seen[k] = 1;
      saved.push('- ' + it.name + ': ' + (it.per_unit_calories || 0) + ' cal per ' + (it.unit || 'serving') + (it.details ? ' (' + it.details + ')' : ''));
    });
  });
  var recent = rows.slice(0, 15).map(function(r) {
    return '- id ' + r.entry_id + ', ' + r.local_date + ' ' + r.local_time + ': ' + r.summary + ' (' + Math.round(num_(r.calories, 0)) + ' cal) ' +
      JSON.stringify(fuelItems_(r).map(function(it) { return { name: it.name, quantity: it.quantity, unit: it.unit, calories: it.calories, details: it.details }; })) +
      (r.question && !r.answer ? ' Open question: ' + r.question : '');
  });
  var now = new Date();
  var context = 'Now: ' + Utilities.formatDate(now, tz, "EEEE yyyy-MM-dd HH:mm") + '\n\nSaved foods:\n' + (saved.join('\n') || '(none yet)') +
    '\n\nRecent entries (newest first):\n' + (recent.join('\n') || '(none yet)');
  var aboutRow = about ? rows.filter(function(r) { return r.entry_id === about; })[0] : null;
  var note = aboutRow ? 'This is about entry ' + about + ' ("' + aboutRow.summary + '"' + (aboutRow.question ? '; you asked: ' + aboutRow.question : '') + '). Update that entry.\n\n' : '';
  var content = [{ type: 'text', text: context }];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
  content.push({ type: 'text', text: note + (text ? 'Note: ' + text : '(No note, just the photo.)') });

  var model = str_(settings.fuel_model) || 'claude-opus-5-5';
  var effort = /^(low|medium|high)$/.test(str_(settings.fuel_effort)) ? str_(settings.fuel_effort) : 'medium';
  var body = { model: model, max_tokens: 16000, system: FUEL_SYSTEM, messages: [{ role: 'user', content: content }],
    output_config: { effort: effort, format: { type: 'json_schema', schema: FUEL_SCHEMA } },
    fallbacks: 'default' };   // if a safety check declines, the API retries on a fallback model in the same call
  var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01' }, payload: JSON.stringify(body) });
  if (r.getResponseCode() !== 200) { logRun_('fuel_error', 0, r.getResponseCode() + ' ' + truncate_(r.getContentText(), 300)); throw new Error('The AI could not read that right now (' + r.getResponseCode() + '). Try again.'); }
  var j = JSON.parse(r.getContentText());
  if (j.stop_reason === 'refusal') throw new Error('The AI would not read that one.');
  var blk = (j.content || []).filter(function(b) { return b.type === 'text'; })[0], out = null;
  try { out = JSON.parse(blk.text); } catch (e) {}
  if (!out) throw new Error('The AI did not answer. Try again.');
  var usage = j.usage || {}, inTok = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);

  var items = (out.items || []).slice(0, 30).map(function(it) {
    function nn(v) { var x = Number(v); return isFinite(x) && x >= 0 ? Math.round(x * 10) / 10 : 0; }
    return { name: str_(it.name).slice(0, 80), quantity: nn(it.quantity), unit: str_(it.unit).slice(0, 30), calories: Math.round(nn(it.calories)),
      per_unit_calories: Math.round(nn(it.per_unit_calories)), protein_g: nn(it.protein_g), carbs_g: nn(it.carbs_g), fat_g: nn(it.fat_g),
      alcohol_drinks: nn(it.alcohol_drinks), caffeine_mg: Math.round(nn(it.caffeine_mg)), category: str_(it.category), details: str_(it.details).slice(0, 300), matched: str_(it.matched).slice(0, 80) };
  });
  var total = items.reduce(function(t, it) { return t + it.calories; }, 0);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('Busy for a moment. Try again.');
  try { return fuelSave_(me, out, items, total, usage, inTok, about, aboutRow, text, thumb, now, tz, j.model || model); } finally { try { lock.releaseLock(); } catch (e) {} }
}

function fuelSave_(me, out, items, total, usage, inTok, about, aboutRow, text, thumb, now, tz, model) {
  var stamp = nowIso_(), rows = fuelRows_(me);
  var target = out.action === 'update' ? rows.filter(function(x) { return x.entry_id === (str_(out.entry_id) || about); })[0] : null;
  if (out.action === 'update' && target) {
    target.items = JSON.stringify(items); target.calories = String(total); target.summary = str_(out.summary).slice(0, 120) || target.summary;
    target.answer = aboutRow && aboutRow.entry_id === target.entry_id && target.question ? text.slice(0, 500) : target.answer;
    target.question = str_(out.question).slice(0, 300);
    target.text = (target.text ? target.text + ' / ' : '') + text.slice(0, 500);
    target.in_tokens = String(num_(target.in_tokens, 0) + inTok); target.out_tokens = String(num_(target.out_tokens, 0) + (usage.output_tokens || 0));
    target.updated_at = stamp;
    updateRow_(FUEL_TAB, target._row, target);
    return { ok: true, message: str_(out.reply) || 'Updated.', entry: target.entry_id };
  }
  if (out.action === 'none' || !items.length) return { ok: true, message: str_(out.reply) || 'Nothing to log there.' };

  var id = 'f_' + me.pid + '_' + now.getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  appendRows_(FUEL_TAB, [{ entry_id: id, participant_id: me.pid, created_at: stamp, local_date: fuelDay_(now, tz), local_time: Utilities.formatDate(now, tz, 'HH:mm'),
    text: text, thumb: thumb, items: JSON.stringify(items), calories: String(total), summary: str_(out.summary).slice(0, 120), question: str_(out.question).slice(0, 300),
    answer: '', status: 'active', model: str_(model), in_tokens: String(inTok), out_tokens: String(usage.output_tokens || 0), updated_at: stamp }]);
  return { ok: true, message: str_(out.reply) || 'Logged.', entry: id };
}
