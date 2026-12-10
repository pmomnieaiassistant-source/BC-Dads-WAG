// ================================================================
// BC Dads WAG - Program.gs: workout programs (ported from MH Lift)
//
// Sessions (one designed workout), Blocks (a reusable week), a Planner (weeks with dates) and the log of
// guided workouts, per person. All sessions are public and shared: everyone uses the same session (only its owner
// edits it; anyone can Duplicate it to make their own version). Each session has a history (who did it, when, notes)
// and one comment thread with photos (Comments tab, target "ses_<session id>").
// Import: any pasted text is turned into the session format by Claude (needs ANTHROPIC_API_KEY in Script properties).
//
// Who sees it (two switches, so Sessions can go out before the Planner): Settings > sessions_who (the Sessions box and
// "New session" in Log workout) and program_who (Blocks and the Planner): "all", or participant ids (e.g. p001, p005). Blank = the admins only.
// Storage: one "Program" tab, one row per record: owner, tbl, id, data (JSON), updated.
// ================================================================

var PROG_TABLES = ['Sessions', 'Blocks', 'PlanWeeks', 'PlanDays', 'Workouts', 'Maxes', 'Settings'];
var PROG_IMPORTS_PER_DAY = 25;

function whoAllowed_(who, me, settings) {
  who = str_(who);
  if (/^(all|everyone)$/i.test(who)) return true;
  return csv_(who || settings.admins || DEFAULTS.admins || '').indexOf(str_(me.pid)) !== -1 || (!who && isAdmin_(me, settings));
}
function sessionsAllowed_(me, settings) { return whoAllowed_(settings.sessions_who, me, settings); }
function progAllowed_(me, settings) { return whoAllowed_(settings.program_who, me, settings); }

// Same as the app's sessionKey(): one fingerprint for the same workout text, whoever saved it.
function progKey_(text) {
  var s = String(text || '').toLowerCase().replace(/\/\/.*$/mg, '').replace(/\s+/g, ' ').trim(), h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function progRows_() {
  return readTable_(TAB.PROG).map(function(r) {
    var d = null; try { d = JSON.parse(r.data || 'null'); } catch (e) {}
    return { owner: str_(r.owner), tbl: str_(r.tbl), id: str_(r.id), data: d, _row: r._row };
  }).filter(function(r) { return r.data && r.owner && r.tbl && r.id; });
}

function progApi_(me, action, req) {
  var settings = readSettings_();
  if (!sessionsAllowed_(me, settings) && !progAllowed_(me, settings)) return { ok: false, error: 'Not available yet.' };
  try {
    if (/^progExercise(?:Index|Resolve|Card|Image|Review)$/.test(action)) return exApi_(me, action, req, settings);
    if (action === 'progState') return withReadCache_(function() { return { ok: true, prog: progState_(me) }; });
    if (action === 'progImport') return progImport_(me, req, settings);
    if (action === 'progPlan') { if (!progAllowed_(me, settings)) return { ok: false, error: 'Not available yet.' }; return progPlanImport_(me, req, settings); }
    if (action === 'progWrite') {
      var lk = LockService.getScriptLock();
      if (!lk.tryLock(25000)) return { ok: false, error: 'Busy for a moment. Try again.' };
      try { return progWrite_(me, req, settings); } finally { try { lk.releaseLock(); } catch (e) {} }
    }
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  return { ok: false, error: 'Unknown action' };
}

// Calculated before limiting displayed history: one sample per completed guided workout.
function progStrainStats_(hist) {
  var out=Object.create(null);
  Object.keys(hist).forEach(function(sid){
    var sum=0,count=0,seen=Object.create(null);
    (hist[sid]||[]).forEach(function(w){
      if(!w.id||seen[w.id]||w.strain==null||String(w.strain).trim()==='')return;
      var n=Number(w.strain);
      if(!isFinite(n)||n<0||n>21)return;
      seen[w.id]=true;sum+=n;count++;
    });
    if(count)out[sid]={sum:sum,count:count};
  });
  return out;
}
function progState_(me) {
  var rows = progRows_(), people = {}, mine = {}, shared = [], hist = {}, threads = {}, ids = {};
  readPeople_().forEach(function(p) { people[p.pid] = p.name; });
  PROG_TABLES.forEach(function(t) { mine[t] = []; });
  rows.forEach(function(r) {
    if (r.owner === me.pid && mine[r.tbl]) mine[r.tbl].push(r.data);
    if (r.tbl !== 'Sessions') return;
    ids[r.id] = true;
    if (r.owner !== me.pid) shared.push({ owner: r.owner, ownerName: people[r.owner] || '', id: r.id, name: r.data.name, tags: r.data.tags || [], text: r.data.text, summary: r.data.summary || '', minutes: r.data.minutes || 0, difficulty: r.data.difficulty || 0, category: r.data.category || '', intensity: r.data.intensity || '', equipment: r.data.equipment || [], muscles: r.data.muscles || [], exerciseRefs: r.data.exerciseRefs || {}, created: r.data.created || 0 });
  });
  // WHOOP numbers for each guided workout: the same match the feed makes (the posted workout merged with the WHOOP one).
  var whoopOf = {};
  try {
    feedItems_(me, loadCtx_(), '', 100000).forEach(function(it) {
      if (it.kind === 'w' && it.progId && it.whoop && it.strain != null) whoopOf[it.progId] = { strain: it.strain, hr: it.detail && it.detail.avgHr || 0 };
    });
  } catch (e) { Logger.log('prog whoop: ' + e.message); }
  // History of each session: every finished workout of it, by anyone, newest first.
  rows.forEach(function(r) {
    if (r.tbl !== 'Workouts' || r.data.status !== 'done' || !r.data.sessionId) return;
    (hist[r.data.sessionId] = hist[r.data.sessionId] || []).push({ id: r.id, pid: r.owner, name: people[r.owner] || '', date: str_(r.data.date), end: str_(r.data.end),
      minutes: r.data.minutes || '', effort: str_(r.data.effort), notes: str_(r.data.notes), lines: (r.data.summary || []).slice(0, 30),
      strain: whoopOf[r.id] ? whoopOf[r.id].strain : null, hr: whoopOf[r.id] ? whoopOf[r.id].hr : 0 });
  });
  var strainStats=progStrainStats_(hist);
  Object.keys(hist).forEach(function(k) { hist[k].sort(function(a, b) { return (b.date + b.end).localeCompare(a.date + a.end); }); hist[k] = hist[k].slice(0, 40); });
  // Each session's comment thread (with photos), the same comments system as the feed.
  var pics = {};
  readTable_(TAB.PHOTOS).forEach(function(x) { var t = str_(x.target_id); if (t.indexOf('c_') === 0) (pics[t] = pics[t] || []).push({ id: x.photo_id, fileId: x.file_id, pid: x.participant_id }); });
  readTable_(TAB.COMMENTS).forEach(function(c) {
    var t = str_(c.target_id); if (t.indexOf('ses_') !== 0 || !ids[t.slice(4)]) return;
    (threads[t.slice(4)] = threads[t.slice(4)] || []).push({ id: c.comment_id, pid: c.participant_id, name: people[c.participant_id] || '', text: c.text, ts: c.created_at, photos: pics[c.comment_id] || [] });
  });
  Object.keys(threads).forEach(function(k) { threads[k].sort(function(a, b) { return String(a.ts).localeCompare(String(b.ts)); }); });
  return { tables: mine, shared: shared, history: hist, strainStats: strainStats, threads: threads, me: me.pid, hasAi: !!scrubKey_() };
}

function progWrite_(me, req, settings) {
  var ops = req.ops;
  if (typeof ops === 'string') { try { ops = JSON.parse(ops); } catch (e) { ops = null; } }
  if (!ops || !ops.length) return { ok: true };
  if (ops.length > 200) throw new Error('Too many changes at once.');
  var rows = progRows_(), idx = {}, admin = isAdmin_(me, settings), add = [], dels = [], refused = [];
  rows.forEach(function(r) { idx[r.owner + '|' + r.tbl + '|' + r.id] = r; });
  // One bad or refused change never blocks the others (the phone saves in a queue): it is skipped and reported back.
  ops.forEach(function(op) { try { one(op); } catch (e) { refused.push({ t: str_(op.t), id: str_(op.del != null ? op.del : (op.row || {}).id), error: e.message }); } });
  function one(op) {
    var t = str_(op.t);
    if (PROG_TABLES.indexOf(t) === -1) throw new Error('Unknown table ' + t);
    if (op.del != null) {
      var key = me.pid + '|' + t + '|' + str_(op.del), hit = idx[key];
      if (!hit) return;
      if (t === 'Sessions' && !admin) {
        var used = rows.some(function(r) { return r.tbl === 'Workouts' && r.owner !== me.pid && str_(r.data.sessionId) === hit.id && r.data.status === 'done'; });
        if (used) throw new Error('Someone else has done this session, so it stays in the library.');
      }
      dels.push(hit._row); delete idx[key];
      return;
    }
    var row = op.row || {}, id = str_(row.id);
    if (!id || id.length > 80) throw new Error('Bad record id.');
    var json = JSON.stringify(row);
    if (json.length > 45000) throw new Error('That is too big to save.');
    var k2 = me.pid + '|' + t + '|' + id, old = idx[k2];
    var rec = { owner: me.pid, tbl: t, id: id, data: json, updated: nowIso_() };
    if (old && old._row) updateRow_(TAB.PROG, old._row, rec);
    else { add.push(rec); idx[k2] = { owner: me.pid, tbl: t, id: id, data: row }; }
  }
  appendRows_(TAB.PROG, add);
  dels.sort(function(a, b) { return b - a; }).forEach(function(r) { tab_(TAB.PROG).deleteRow(r); });
  return { ok: true, refused: refused };
}

// Any text in, session-format text out (checked and previewed by the app before anything is saved).
// Two jobs, one call each:
//  import (default): any text in, the session format out, plus the card details for each session.
//  describe (req.describe): a session already in the format (the form builder, an edited session): only the card details.
// Card details per session, in "#" order: name, summary (3 to 6 words), minutes (realistic total), tags.
var PROG_DETAILS_SCHEMA = { type: 'array', items: { type: 'object', properties: {
  name: { type: 'string' }, summary: { type: 'string' }, minutes: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } }, difficulty: {type:'integer'}, category:{type:'string'}, intensity:{type:'string'}, equipment:{type:'array',items:{type:'string'}}, muscles:{type:'array',items:{type:'string'}} },
  required: ['name', 'summary', 'minutes', 'tags','difficulty','category','intensity','equipment','muscles'], additionalProperties: false } };
var PROG_DETAILS_RULES = '"sessions" has one entry per session, in the same order as the "#" headings: "name" (the heading, or a short name if there is none), ' +
  '"summary" (a plain 3 to 6 word description for a list, e.g. "basic kettlebell routine", "heavy squat day with EMOM finisher"), ' +
  '"minutes" (a realistic estimate of the whole session in minutes, counting warm-up, sets, rest and transitions), ' +
  '"tags" (2 to 4 short lowercase tags, e.g. "kettlebell", "legs", "conditioning"), "difficulty" (1–5 overall challenge), "category" (strength, conditioning, mobility, hybrid), "intensity" (easy, moderate, hard), "equipment" (short list), and "muscles" (main target groups).';
function progMeta_(x) { return {difficulty:Math.max(1,Math.min(5,Math.round(Number(x.difficulty)||1))),category:['strength','conditioning','mobility','hybrid'].indexOf(x.category)>=0?x.category:'',intensity:['easy','moderate','hard'].indexOf(x.intensity)>=0?x.intensity:'',equipment:(x.equipment||[]).map(function(t){return str_(t).slice(0,40);}).slice(0,8),muscles:(x.muscles||[]).map(function(t){return str_(t).slice(0,40);}).slice(0,8)}; }
function progImport_(me, req, settings) {
  var key = scrubKey_(), text = str_(req.text), describe = !!req.describe;
  if (!key) return { ok: true, noAi: true };
  if (text.length < 3) throw new Error(describe ? 'Add at least one movement.' : 'Paste a workout first.');
  if (text.length > 20000) throw new Error('That is too long. Paste one program at a time.');
  var cache = CacheService.getScriptCache(), ck = 'progimp_' + (describe ? 'd_' : '') + me.pid + '_' + todayIso_(settings.timezone || 'America/New_York'), n = parseInt(cache.get(ck) || '0', 10);
  if (n >= PROG_IMPORTS_PER_DAY * (describe ? 3 : 1)) throw new Error('That is the limit for today. Try again tomorrow.');
  cache.put(ck, String(n + 1), 86400);
  var schema = describe
    ? { type: 'object', properties: { sessions: PROG_DETAILS_SCHEMA }, required: ['sessions'], additionalProperties: false }
    : { type: 'object', properties: { text: { type: 'string' }, sessions: PROG_DETAILS_SCHEMA, note: { type: 'string' } }, required: ['text', 'sessions', 'note'], additionalProperties: false };
  var body = {
    model: str_(settings.program_model) || 'claude-opus-5-5', max_tokens: describe ? 2000 : 16000,
    system: PROG_SYNTAX + '\n\nReturn JSON. ' + (describe ? '' : '"text" is the formatted sessions (one "#" heading per session, never a code fence). "note" is one short sentence about anything you had to guess, or empty. ') + PROG_DETAILS_RULES,
    messages: [{ role: 'user', content: (describe ? 'Describe this session (already in the session format):\n\n' : 'Rewrite this workout in the session format:\n\n') + text }],
    output_config: { effort: describe ? 'low' : 'medium', format: { type: 'json_schema', schema: schema } }
  };
  var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body) });
  if (r.getResponseCode() !== 200) { logRun_('prog_import_error', 0, r.getResponseCode() + ' ' + truncate_(r.getContentText(), 300)); throw new Error('The AI could not read that right now (' + r.getResponseCode() + '). Try again.'); }
  var j = JSON.parse(r.getContentText());
  if (j.stop_reason === 'refusal') throw new Error('The AI would not read that one.');
  var blk = (j.content || []).filter(function(b) { return b.type === 'text'; })[0], out = null;
  try { out = JSON.parse(blk.text); } catch (e) {}
  if (!out || (!describe && !str_(out.text))) throw new Error('The AI did not return a workout. Try again.');
  var sessions = (out.sessions || []).map(function(x) {
    var m = parseInt(x.minutes, 10);
    return Object.assign({ name: str_(x.name).slice(0, 80), summary: str_(x.summary).slice(0, 80), minutes: m > 0 && m < 600 ? m : 0,
      tags: (x.tags || []).map(function(t) { return str_(t).toLowerCase().slice(0, 24); }).filter(String).slice(0, 4) },progMeta_(x));
  });
  return describe ? { ok: true, sessions: sessions }
    : { ok: true, text: String(out.text).replace(/^```[a-z]*\n?|```$/g, '').trim(), note: str_(out.note), sessions: sessions };
}

// Import workout plan: any text (a coach's program, a spreadsheet paste, a description) in; a whole plan out:
// the sessions (in the session format), the blocks (a week of sessions), and the order of weeks. The app saves it from the preview.
var PROG_PLAN_IMPORTS_PER_DAY = 6;
function progPlanImport_(me, req, settings) {
  var key = scrubKey_(), text = str_(req.text);
  if (!key) return { ok: true, noAi: true };
  if (text.length < 10) throw new Error('Paste or describe the plan first.');
  if (text.length > 30000) throw new Error('That is too long. Try one program at a time.');
  var cache = CacheService.getScriptCache(), ck = 'progplan_' + me.pid + '_' + todayIso_(settings.timezone || 'America/New_York'), n = parseInt(cache.get(ck) || '0', 10);
  if (n >= PROG_PLAN_IMPORTS_PER_DAY) throw new Error('That is the limit for today. Try again tomorrow.');
  cache.put(ck, String(n + 1), 86400);
  var schema = { type: 'object', additionalProperties: false, required: ['sessions', 'blocks', 'weeks', 'note'], properties: {
    sessions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ref', 'text', 'summary', 'minutes', 'tags','difficulty','category','intensity','equipment','muscles'], properties: {
      ref: { type: 'string' }, text: { type: 'string' }, summary: { type: 'string' }, minutes: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } },difficulty:{type:'integer'},category:{type:'string'},intensity:{type:'string'},equipment:{type:'array',items:{type:'string'}},muscles:{type:'array',items:{type:'string'}} } } },
    blocks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'days'], properties: {
      name: { type: 'string' }, days: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['sessions'], properties: { sessions: { type: 'array', items: { type: 'string' } } } } } } } },
    weeks: { type: 'array', items: { type: 'string' } },
    note: { type: 'string' } } };
  var body = {
    model: str_(settings.program_model) || 'claude-opus-5-5', max_tokens: 24000,
    system: PROG_SYNTAX + '\n\nYou are building a whole training plan. Return JSON:\n' +
      '- "sessions": every distinct workout in the plan. "ref" is a short unique id you make up (e.g. "w1d1"). "text" is that ONE session in the session format above (starts with a "# Name" heading, never a code fence). ' +
      '"summary" is a plain 3 to 6 word description, "minutes" a realistic estimate of the whole session, "tags" 2 to 4 short lowercase tags. Include difficulty 1–5, category (strength, conditioning, mobility, hybrid), intensity (easy, moderate, hard), equipment and muscles arrays. If the same workout repeats, list it once and reuse its ref.\n' +
      '- "blocks": a block is ONE week of training. "name" (e.g. "Week 1" or "Heavy week"), "days" is exactly 7 entries, Monday first to Sunday last; each entry has "sessions": the refs done that day in order, or an empty list for a rest day. If several weeks are identical, make one block and repeat it in "weeks".\n' +
      '- "weeks": the order of the program, one entry per calendar week: the NAME of the block for that week.\n' +
      '- "note": one short sentence about anything you had to guess (units, which day each workout falls on), or empty.\n' +
      'If the plan gives no days of the week, spread the sessions sensibly across Monday to Sunday with rest days.',
    messages: [{ role: 'user', content: 'Build the plan from this:\n\n' + text }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema } }
  };
  var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body) });
  if (r.getResponseCode() !== 200) { logRun_('prog_plan_error', 0, r.getResponseCode() + ' ' + truncate_(r.getContentText(), 300)); throw new Error('The AI could not build that right now (' + r.getResponseCode() + '). Try again, or paste a shorter plan.'); }
  var j = JSON.parse(r.getContentText());
  if (j.stop_reason === 'refusal') throw new Error('The AI would not read that one.');
  if (j.stop_reason === 'max_tokens') throw new Error('That plan is too big for one go. Import a few weeks at a time.');
  var blk = (j.content || []).filter(function(b) { return b.type === 'text'; })[0], out = null;
  try { out = JSON.parse(blk.text); } catch (e) {}
  if (!out || !(out.sessions || []).length) throw new Error('The AI did not return a plan. Try again.');
  var refs = {};
  var sessions = out.sessions.slice(0, 80).map(function(x) {
    var m = parseInt(x.minutes, 10); refs[str_(x.ref)] = true;
    return Object.assign({ ref: str_(x.ref).slice(0, 40), text: String(x.text || '').replace(/^```[a-z]*\n?|```$/g, '').trim(), summary: str_(x.summary).slice(0, 80), minutes: m > 0 && m < 600 ? m : 0,
      tags: (x.tags || []).map(function(t) { return str_(t).toLowerCase().slice(0, 24); }).filter(String).slice(0, 4) },progMeta_(x));
  });
  var blocks = (out.blocks || []).slice(0, 30).map(function(b) {
    var days = []; for (var i = 0; i < 7; i++) days.push(((b.days || [])[i] || { sessions: [] }).sessions.map(str_).filter(function(x) { return refs[x]; }));
    return { name: str_(b.name).slice(0, 60) || 'Block', days: days };
  });
  return { ok: true, sessions: sessions, blocks: blocks, weeks: (out.weeks || []).slice(0, 60).map(str_), note: str_(out.note) };
}

// Guided workouts in the feed: the session name and one line per card, from the log saved when it was finished.
function progFeedMap_() {
  var out = {}, sessions = Object.create(null), rows = progRows_();
  rows.forEach(function(r) { if (r.tbl === 'Sessions' && str_(r.data.text)) sessions[r.id] = true; });
  rows.forEach(function(r) {
    if (r.tbl !== 'Workouts') return;
    var d = r.data, sid = str_(d.sessionId);
    if (d && d.status === 'done') out[r.id] = { name: str_(d.name), lines: (d.summary || []).slice(0, 40), notes: str_(d.notes), sessionId: sessions[sid] ? sid : '' };
  });
  return out;
}

var PROG_SYNTAX = "WORKOUT SESSION FORMAT\nInstructions for an AI assistant (ChatGPT, Claude, etc.)\n\nYou will be given a workout in any form (notes, a photo transcript, a program from a book or website). Rewrite it in the format below so it can be pasted into the app. Reply with ONLY the formatted text in a single code block, no explanations. If something does not fit the format, put it on a \"> \" note line rather than leaving it out.\n\n------------------------------------------------------------\nSTRUCTURE\n------------------------------------------------------------\n# Session name             Starts a session. Several sessions in one reply are fine, one \"#\" each\n                           (e.g. a 4-week program = \"# Week 1 Day 1\", \"# Week 1 Day 2\", ...).\ntags: strength, barbell    Optional, right under the session name.\nnotes: anything            Optional session note.\n## Phase name              Starts a phase: Warm-up, Strength, Conditioning, Cool-down, etc.\nCard line                  A line that does NOT start with \"-\" is a card (one exercise or one block).\n- detail line              Lines starting with \"- \" belong to the card above.\n  - nested line            Indented \"- \" lines belong to the item above (parts of a complex, alternatives).\n> note                     Shown to the athlete during the workout.\n// comment                 Ignored.\n\n------------------------------------------------------------\nONE EXERCISE WITH SETS\n------------------------------------------------------------\nBack Squat 5x5 @ 225 lb rest 3:00\nIncline DB Press 4x8-10 @ 70 lb RIR 2 rest 2:00 tempo 3-1-1-0\nPress 3x5+ @ 115 lb             \"+\" = last set as many reps as possible\nPull-up 3x8                     no load = body weight\nPlank 3x30s\nPistol Squat 3x5/side\n\nWhen sets differ, write the name alone, then one \"- \" line per set:\nDeadlift\n- warmup 5 @ 135 lb\n- warmup 3 @ 225 lb\n- 5 @ 75% TM\n- 3 @ 85% TM\n- 1+ @ 95% TM\nrest: 3:00\n\nSet line kinds: warmup, backoff, top, drop, mini, amrap (default is a working set).\n- backoff 3x5 @ -10%                    (percent of the set before)\n- drop 10 @ 50 lb > 8 @ 40 lb > max @ 30 lb\n- mini 5 x 5 rest 5s                    (myo-rep mini sets)\nTrap Bar Jump 3 x 6/2 @ 95 lb           (cluster: 3 sets of 6 done in clusters of 2)\nintra-rest: 20s\n\n------------------------------------------------------------\nLOADS (after \"@\")\n------------------------------------------------------------\n@ 225 lb   @ 100 kg   @ 24kg   @ 2x24kg (two kettlebells)   @ 95/65 lb (Rx men/women)\n@ 75%      (of 1 rep max)      @ 75% TM (of training max)\n@ RPE 8    RIR 2\n@ BW       @ BW+25 lb          @ BW-30 lb (assisted)\n@ red band   @ damper 6   @ level 8   @ 5K pace   @ split 1:55, 28 spm   @ 250 W   @ zone 2\nUnits: lb or kg. Times: 90s, 1:30, 2 min. Distances: 400m, 1 km, 1 mi, 50 ft. Calories: 15 cal.\n\n------------------------------------------------------------\nBLOCKS (card line is the format, \"- \" lines are the movements)\n------------------------------------------------------------\nSuperset x3 rest 90s\n- A1 Pull-up 8-10\n- A2 Dip 8-10\n\nCircuit 3 rounds rest 60s\n- 10 Push-up\n- 15 Air Squat\n- 30s Plank\n\nComplex 5 sets @ 2x24kg rest 90s\n- 2 Double Clean\n- 1 Double Press\n- 3 Double Front Squat\n\nEMOM 12                         every minute on the minute, 12 minutes\n- 12 KB Swing @ 24kg            (no prefix = every minute)\nE2MOM 20                        every 2 minutes for 20 minutes\nEMOM 12\n- odd: 12 Swing @ 24kg          alternate by minute\n- even: 6/side Goblet Lunge @ 16kg\nEMOM 15\n- 1: 10 Burpee                  rotate: minute 1, 2, 3, then repeat\n- 2: 15 Wall Ball @ 20 lb\n- 3: 12 Cal Row\n\nAMRAP 20:00\n- 5 Pull-up\n- 10 Push-up\n- 15 Air Squat\n\nFor time cap 20:00 @ vest 20 lb\n- 1 mi Run\n- 100 Pull-up\n- 1 mi Run\n\n5 rounds for time\n- 400m Run\n- 15 Overhead Squat @ 95 lb\n\n21-15-9 for time cap 10:00\n- Thruster @ 95/65 lb\n- Pull-up\nscaled: Thruster @ 65 lb, Ring Row\n\nDeath by Burpee                 1 rep the first minute, 2 the second... until you can't\n\nTabata                          8 rounds of 20s on / 10s off\n- Air Bike\n\nIntervals 6 x 30s on / 90s off\n- Row @ damper 6\nIntervals 10 x 40s on / 20s off\n- odd: KB Swing @ 24kg\n- even: Burpee\nIntervals 8 x 400m on / 90s off      (distance or calorie work is ended with a \"Lap done\" button)\n- Run @ 5K pace\nIntervals 6 x 15 cal on / 1:00 off\n- Echo Bike\nPyramid 1:00 / 2:00 / 3:00 / 2:00 / 1:00 on, rest = work\n- Bike @ 250 W\n\nSteady 45:00 zone 2\n- Bike\nSteady 5 km\n- Run @ easy\nRow 500m easy                   a single steady piece can also be one line\n\nTest 5:00                       finish the work inside the time\n- 100 One-Arm Swing @ 24kg\n\n------------------------------------------------------------\nOPTIONS (put under any card)\n------------------------------------------------------------\nrest: 2:00        tempo: 3-1-1-0        score: rounds+reps        scaled: ...\n- alt: Knee Push-up | Push-up | Diamond Push-up     (progression options, under a movement, indented)\n\n------------------------------------------------------------\nFULL EXAMPLE\n------------------------------------------------------------\n# Upper Strength A\ntags: barbell, upper\n\n## Warm-up\nRow 500m easy\nCircuit 2 rounds\n- 10 Band Pull-apart\n- 10 Push-up\n\n## Strength\nBench Press\n- warmup 5 @ 45%\n- 5 @ 75% TM\n- 3 @ 85% TM\n- 1+ @ 95% TM\nrest: 3:00\n> Last set: stop one rep short of failure.\n\nSuperset x3 rest 90s\n- A1 Weighted Pull-up 5 @ BW+25 lb\n- A2 DB Row 10/side @ 70 lb\n\n## Conditioning\nEMOM 10\n- odd: 12 KB Swing @ 24kg\n- even: 10 Burpee\n";
