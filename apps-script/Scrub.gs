// ================================================================
// BC Dads WAG - Scrub.gs: Claude cleans up and matches workouts
//
// After every hourly sync, Claude looks at each person's recent workouts that the normal same-day rules cannot settle on
// their own (a workout logged on the wrong day, a texted entry next to a WHOOP one, two logs of the same session, a Peloton ride
// that Strava, WHOOP and the app all recorded) and decides which rows are the SAME session. Duplicates are folded into one
// card, with every source's data on it, and count once toward the week.
//
// Nothing is ever deleted: a duplicate only gets "merged_into" (the id of the main workout) in the Workouts tab.
// Every decision is written to the Scrub_Log tab, and Me > Admin > Workout matching has an Undo button for each one.
//
// Setup (once): Apps Script > Project Settings > Script properties > add ANTHROPIC_API_KEY (from console.anthropic.com).
// Optional Settings tab rows:
//   scrub_mode    apply (default: high-confidence matches are applied)  |  suggest (only logs what it would do)  |  off
//   scrub_model   the Claude model to use (default claude-opus-5-5; claude-haiku-5-5 is the cheapest)
//   scrub_days    how many days back to look (default 14)
// ================================================================

var SCRUB_DEFAULT_MODEL = 'claude-opus-5-5';
var SCRUB_MAX_CLUSTERS = 20;      // questions per run
var SCRUB_API_VERSION = '2023-06-01';

var SCRUB_SYSTEM =
  'You clean up a private workout-accountability app for a group of friends. Each person logs workouts three ways: typed into the app ("app"), ' +
  'copied automatically from a WHOOP strap ("whoop"), from Strava ("strava", which also carries Peloton classes), or a text message that only says he worked out ("sms"). ' +
  'The same real-world workout often shows up in more than one source. You get small clusters of ONE person\'s workouts that are close together in time. ' +
  'For each cluster decide which rows are the very same workout session and should be merged into one.\n\n' +
  'Rules:\n' +
  '- Merge only when it is clearly one session: similar actual timing (allow for a late-night workout landing on the next day in UTC) and a compatible kind of activity. Duration is secondary: a human may estimate incorrectly, so never reject a clear time match just because the durations differ. WHOOP is the authoritative duration when matched. A Peloton ride and a cycling or ride row are the same thing; "Strength", "Weightlifting" and "Functional Fitness" can be the same; a walk and a run are not.\n' +
  '- For app entries, submitted_at is the time the human saved the entry, not a workout start. When submitted within 10 minutes after a WHOOP end, with no incompatible activity or competing candidate, this is strong evidence of a duplicate even when WHOOP says generic activity or the entered duration differs substantially. Do not treat a backdated submission or guessed time as an actual start. Consider other nearby sessions and explicit no-merge choices.\n' +
  '- Two real, separate sessions on the same day (a morning run and an evening lift) must NOT be merged, even from different sources.\n' +
  '- An "sms" row only says he worked out that day. Merge it into a real workout of the same day when there is one; otherwise leave it alone.\n' +
  '- Rows with different dates may still be the same session only if the start times show it (for example 11:40 pm and 12:30 am, or an app log entered a day late for a workout WHOOP recorded).\n' +
  '- Never merge a row marked do_not_merge. Distinct sessions from the same wearable are separate unless there is clear evidence of a duplicate.\n' +
  '- primary_id is the row to keep: prefer the "app" row (a human wrote it), then "whoop", then "strava", then "sms". duplicate_ids are the rows folded into it.\n' +
  '- confidence "high" only when you would bet on it. Use "medium" or "low" when unsure; those are never applied.\n' +
  '- If nothing in a cluster should be merged, return no groups for it. Keep each reason to one short sentence.';

var SCRUB_SCHEMA = {
  type: 'object',
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cluster: { type: 'integer' },
          primary_id: { type: 'string' },
          duplicate_ids: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          reason: { type: 'string' }
        },
        required: ['cluster', 'primary_id', 'duplicate_ids', 'confidence', 'reason'],
        additionalProperties: false
      }
    }
  },
  required: ['groups'],
  additionalProperties: false
};

function scrubKey_() { return str_(PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY')); }
function scrubMode_(ctx) { var m = str_(ctx.settings.scrub_mode).toLowerCase(); return m === 'suggest' || m === 'off' ? m : 'apply'; }
function scrubRank_(w) { var s = str_(w.source).toLowerCase(); return s === 'whoop' ? 1 : s === 'strava' ? 2 : s === 'sms' ? 3 : 0; }
function scrubHash_(s) { var h = 5381, i; for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

function scrubStart_(w, tz) {
  var t = Date.parse(str_(w.workout_start));
  if (isNaN(t)) return null;
  return t;
}
function scrubLocal_(ms, tz) {
  try { return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd HH:mm'); } catch (e) { return new Date(ms).toISOString(); }
}

// Groups one person's recent workouts into small clusters worth a second opinion (the same-day rules already handle the easy pairs).
function scrubClusters_(ctx, days) {
  var cutoff = dayNum_(addDays_(ctx.today, -days)), byPid = {}, out = [];
  ctx.workouts.forEach(function(w) {
    if (!w._date || dayNum_(w._date) < cutoff || str_(w.merged_into) || !ctx.byPid[w.participant_id] || !ctx.byPid[w.participant_id].active) return;
    (byPid[w.participant_id] = byPid[w.participant_id] || []).push(w);
  });
  Object.keys(byPid).forEach(function(pid) {
    var rows = byPid[pid], parent = rows.map(function(x, i) { return i; });
    function find(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
    for (var i = 0; i < rows.length; i++) for (var j = i + 1; j < rows.length; j++) {
      var dd = Math.abs(dayNum_(rows[i]._date) - dayNum_(rows[j]._date));
      if (dd > 1) continue;
      var a = scrubStart_(rows[i], ctx.tz), b = scrubStart_(rows[j], ctx.tz);
      if (a !== null && b !== null && Math.abs(a - b) > 16 * 3600000) continue;
      if (dd === 1 && str_(rows[i].source) === str_(rows[j].source)) continue;   // the same source on two days is two workouts
      parent[find(i)] = find(j);
    }
    var comp = {};
    rows.forEach(function(w, k) { (comp[find(k)] = comp[find(k)] || []).push(w); });
    Object.keys(comp).forEach(function(k) {
      var c = comp[k];
      if (c.length < 2 || c.length > 8) return;
      var srcs = {}; c.forEach(function(w) { srcs[str_(w.source).toLowerCase()] = true; });
      var kinds = Object.keys(srcs);
      if (kinds.length === 1 && (kinds[0] === 'whoop' || kinds[0] === 'strava')) return;   // separate sessions from one device
      if (c.length === 2) {
        var x = c[0], y = c[1], sameDay = x._date === y._date, dx = parseFloat(x.duration_minutes), dy = parseFloat(y.duration_minutes);
        var ratio = !isNaN(dx) && !isNaN(dy) && dx > 0 && dy > 0 ? Math.min(dx, dy) / Math.max(dx, dy) : 0;
        if (sameDay && kinds.length === 2 && ratio >= 0.6 && !((str_(x.source)==='app' && str_(y.source)==='whoop') || (str_(y.source)==='app' && str_(x.source)==='whoop'))) return;                     // the normal rules pair these already
        if (sameDay && (str_(x.source) === 'sms' || str_(y.source) === 'sms')) return; // a text under a real workout is hidden by the rules
      }
      c.sort(function(p, q) { return String(p.workout_start || p.created_at).localeCompare(String(q.workout_start || q.created_at)); });
      out.push({ pid: pid, rows: c, newest: c.reduce(function(m, w) { return w._date > m ? w._date : m; }, '') });
    });
  });
  out.sort(function(a, b) { return b.newest.localeCompare(a.newest); });
  return out;
}


// Only unambiguous app/WHOOP pairs qualify for the deterministic timestamp rule.
// Generic WHOOP labels are not evidence of a different activity.
function scrubSportFamily_(v) {
  var x = str_(v).toLowerCase();
  if (/^(?:activity|workout|other|unknown|exercise)?$/.test(x)) return 'generic';
  if (/strength|weightlift|weight training|functional fitness|kettlebell|powerlift|resistance/.test(x)) return 'strength';
  if (/cycl|bik|spinning/.test(x)) return 'cycling';
  if (/run|jog/.test(x)) return 'running';
  if (/walk|hiking|hike/.test(x)) return 'walking';
  if (/swim/.test(x)) return 'swimming';
  if (/row|erg/.test(x)) return 'rowing';
  if (/yoga|pilates|stretch|mobility/.test(x)) return 'mobility';
  return x;
}
function scrubTimestampPair_(a, w, tz) {
  if (str_(a.source).toLowerCase() !== 'app' || str_(w.source).toLowerCase() !== 'whoop' ||
      a.participant_id !== w.participant_id || !a._date || a._date !== w._date ||
      str_(a.merged_into) || str_(w.merged_into) || str_(a.link_to) === 'none' || str_(w.link_to) === 'none' ||
      (str_(a.link_to) && str_(a.link_to) !== w.workout_id) ||
      str_(a.entered_by) || str_(a.edited_at)) return null;
  var t = Date.parse(str_(a.created_at)), en = Date.parse(str_(w.workout_end)), st = Date.parse(str_(w.workout_start));
  if (isNaN(t) || isNaN(en) || isNaN(st) || en <= st || isoOf_(new Date(t), tz) !== a._date) return null;
  var lag = (t - en) / 60000, ad = parseFloat(a.duration_minutes), wd = parseFloat(w.duration_minutes);
  if (lag < 0 || lag > 10 || !(ad > 0 && wd > 0)) return null; // timing takes precedence over manually estimated duration
  var af = scrubSportFamily_(a.activity), wf = scrubSportFamily_(w.activity);
  if (af !== 'generic' && wf !== 'generic' && af !== wf) return null;
  // An explicit start time is stronger than a submission-time inference.
  var ast = Date.parse(str_(a.workout_start));
  if (!isNaN(ast) && Math.abs(ast - st) > 15 * 60000) return null;
  return { app: a, whoop: w, lag: lag };
}

// Feed pairing uses the same timing evidence as the scrubber. Manual submission is not
// a measured start time; a late log stays available to the AI instead of being silently
// paired to a different session just because its duration happens to match.
function scrubFeedWhoopCost_(a,w,tz) {
  if (str_(a.link_to)==='none' || str_(w.link_to)==='none') return null;
  if (str_(a.link_to)) return str_(a.link_to)===w.workout_id ? -20000 : null;
  var hit=scrubTimestampPair_(a,w,tz);
  if (hit) return -10000+hit.lag;
  var af=scrubSportFamily_(a.activity), wf=scrubSportFamily_(w.activity);
  if (af!=='generic' && wf!=='generic' && af!==wf) return null;
  var ast=Date.parse(str_(a.workout_start)), wst=Date.parse(str_(w.workout_start));
  if (!isNaN(ast)&&!isNaN(wst)) return Math.abs(ast-wst)<=15*60000 ? -5000+Math.abs(ast-wst)/60000 : null;
  var t=Date.parse(str_(a.created_at)), en=Date.parse(str_(w.workout_end));
  if (!isNaN(t)&&!isNaN(en)&&isoOf_(new Date(t),tz)===a._date) return null;
  // Legacy records without usable timing may still match by similar durations.
  var ad=parseFloat(a.duration_minutes), wd=parseFloat(w.duration_minutes);
  return ad>0&&wd>0&&Math.min(ad,wd)/Math.max(ad,wd)>=0.75 ? Math.abs(ad-wd) : null;
}
function matchedWhoopMinutes_(manual,wearable) {
  var m=wearable&&parseFloat(wearable.duration_minutes);
  if (m>0&&isFinite(m)) return m;
  var own=parseFloat(manual.duration_minutes);
  return own>0&&isFinite(own)?own:null;
}

function scrubTimestampPairs_(ctx, days, undone) {
  var cutoff = dayNum_(addDays_(ctx.today, -days)), buckets = {}, out = [];
  ctx.workouts.forEach(function(w) {
    if (!w._date || dayNum_(w._date) < cutoff || !ctx.byPid[w.participant_id] || !ctx.byPid[w.participant_id].active || str_(w.merged_into)) return;
    var k = w.participant_id + '|' + w._date;
    (buckets[k] = buckets[k] || []).push(w);
  });
  Object.keys(buckets).forEach(function(k) {
    var rows = buckets[k], apps = rows.filter(function(w){return str_(w.source).toLowerCase()==='app';}),
        whoops = rows.filter(function(w){return str_(w.source).toLowerCase()==='whoop';});
    // Conservative: multiple manual or wearable entries that day require review rather than guessing.
    if (apps.length !== 1 || whoops.length !== 1 || rows.some(function(w){return str_(w.source).toLowerCase()==='strava';})) return;
    var a = apps[0], w = whoops[0];
    if (undone[a.workout_id] || undone[w.workout_id] || !a._ok) return;
    var hit = scrubTimestampPair_(a,w,ctx.tz);
    if (hit) out.push(hit);
  });
  return out;
}

function scrubRowJson_(ctx, w) {
  var st = scrubStart_(w, ctx.tz);
  var o = { id: w.workout_id, source: str_(w.source), date: w._date, start: st === null ? '' : scrubLocal_(st, ctx.tz), minutes: w.duration_minutes === '' ? null : Math.round(num_(w.duration_minutes, 0)), activity: str_(w.activity) };
  var end = Date.parse(str_(w.workout_end)), submitted = Date.parse(str_(w.created_at));
  if (!isNaN(end)) o.end = scrubLocal_(end, ctx.tz);
  if (str_(w.source).toLowerCase() === 'app' && !isNaN(submitted)) o.submitted_at = scrubLocal_(submitted, ctx.tz);
  if (str_(w.link_to) === 'none') o.do_not_merge = true;
  if (w.strain !== '' && w.strain !== undefined) o.strain = num_(w.strain, 0);
  if (str_(w.title)) o.title = str_(w.title);
  if (str_(w.device)) o.device = str_(w.device);
  if (str_(w.note)) o.note = str_(w.note).substring(0, 120);
  if (num_(w.distance_m, 0) > 0) o.miles = Math.round(num_(w.distance_m, 0) / 1609.344 * 10) / 10;
  if (num_(w.avg_hr, 0) > 0) o.avg_hr = Math.round(num_(w.avg_hr, 0));
  return o;
}

// One call to Claude. Returns { ok, data, error }.
function scrubAsk_(key, model, clusters, ctx) {
  var payload = clusters.map(function(c, i) { return { cluster: i, person: (ctx.byPid[c.pid] || {}).name || c.pid, workouts: c.rows.map(function(w) { return scrubRowJson_(ctx, w); }) }; });
  var body = {
    model: model, max_tokens: 8000, system: SCRUB_SYSTEM,
    messages: [{ role: 'user', content: 'Timezone: ' + ctx.tz + '. Times are local. Clusters:\n' + JSON.stringify(payload) }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCRUB_SCHEMA } }
  };
  var r;
  try {
    r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': SCRUB_API_VERSION }, payload: JSON.stringify(body) });
  } catch (e) { return { ok: false, error: 'fetch failed: ' + e.message }; }
  var code = r.getResponseCode(), text = r.getContentText();
  if (code !== 200) return { ok: false, error: 'Claude API ' + code + ': ' + truncate_(text, 300) };
  var j; try { j = JSON.parse(text); } catch (e2) { return { ok: false, error: 'unreadable answer' }; }
  if (j.stop_reason === 'refusal') return { ok: false, error: 'Claude declined' };
  var blk = (j.content || []).filter(function(b) { return b.type === 'text'; })[0];
  if (!blk) return { ok: false, error: 'no answer (' + str_(j.stop_reason) + ')' };
  try { return { ok: true, data: JSON.parse(blk.text), usage: j.usage || {} }; } catch (e3) { return { ok: false, error: 'answer was not JSON' }; }
}

function scrubLog_() { return readTable_(TAB.SCRUB); }

// Runs the scrub. Never throws. Returns { asked, merged, suggested, skipped, error }.
function scrubRun_(ctx) {
  var res = { asked: 0, merged: 0, suggested: 0, skipped: 0, error: '' };
  try {
    var mode = scrubMode_(ctx), key = scrubKey_();
    if (mode === 'off' || !key) { res.error = !key ? 'no ANTHROPIC_API_KEY' : 'off'; return res; }
    var days = parseInt(ctx.settings.scrub_days, 10) || 14, model = str_(ctx.settings.scrub_model) || SCRUB_DEFAULT_MODEL;
    var log = scrubLog_(), seen = {}, undone = {};
    log.forEach(function(l) {
      if (str_(l.fingerprint)) seen[l.fingerprint] = true;
      if (str_(l.status) === 'undone') str_(l.duplicate_ids).split(',').forEach(function(id) { if (id) undone[id] = true; });
    });
    var now = nowIso_(), logRows = [], matched = {}, todo = [];
    // Deterministic high-confidence cases use the same audit/undo path, respecting suggest/off mode.
    scrubTimestampPairs_(ctx, days, undone).forEach(function(p) {
      var fp = 'timestamp-v2:' + scrubHash_([p.app.workout_id,p.whoop.workout_id,p.app.created_at,p.whoop.workout_end,p.app.duration_minutes,p.whoop.duration_minutes].join('|'));
      if (seen[fp]) return;
      var action = mode === 'apply' ? 'merged' : 'suggested';
      if (action === 'merged') { p.whoop.merged_into=p.app.workout_id; updateRow_(TAB.WORKOUTS,p.whoop._row,p.whoop); res.merged++; }
      else res.suggested++;
      matched[p.app.workout_id]=true; matched[p.whoop.workout_id]=true;
      res.asked++;
      logRows.push({log_id:'sc_'+shortId_(),created_at:now,participant_id:p.app.participant_id,status:action,primary_id:p.app.workout_id,duplicate_ids:p.whoop.workout_id,confidence:'high',reason:'Manual entry saved '+Math.round(p.lag*10)/10+' min after WHOOP ended; compatible activity, unique same-day pair. WHOOP duration takes precedence.',fingerprint:fp});
    });
    if (logRows.length) { appendRows_(TAB.SCRUB,logRows); logRun_('scrub_timestamp',res.merged,'matched='+res.asked+'; merged='+res.merged+'; suggested='+res.suggested); logRows=[]; }
    scrubClusters_(ctx, days).forEach(function(c) {
      if (c.rows.some(function(w){return matched[w.workout_id];})) return;
      // Revisit prior uncertain app/WHOOP decisions once with the new timestamps.
      var timed = c.rows.some(function(w){return str_(w.source)==='app';}) && c.rows.some(function(w){return str_(w.source)==='whoop';});
      c.fp = (timed?'timing-v3:':'') + scrubHash_(c.rows.map(function(w) { return [w.workout_id,w.duration_minutes,w._date,w.workout_start].concat(timed?[w.workout_end,w.created_at,w.activity,w.link_to]:[]).join('~'); }).join('|'));
      if (!seen[c.fp] && todo.length < SCRUB_MAX_CLUSTERS) todo.push(c);
    });
    if (!todo.length) return res;
    res.asked += todo.length;
    var ans = scrubAsk_(key, model, todo, ctx);
    var byId = {};
    ctx.workouts.forEach(function(w) { byId[w.workout_id] = w; });
    if (!ans.ok) { res.error = ans.error; logRun_('scrub_error', 0, ans.error); return res; }
    var decided = {};
    (ans.data.groups || []).forEach(function(g) {
      var c = todo[g.cluster]; if (!c) return;
      decided[g.cluster] = true;
      var ids = c.rows.map(function(w) { return w.workout_id; });
      var dups = (g.duplicate_ids || []).filter(function(id) { return ids.indexOf(id) !== -1 && id !== g.primary_id; });
      if (ids.indexOf(g.primary_id) === -1 || !dups.length) return;
      // Keep the most "human" row as the main one, whatever Claude picked.
      var group = [byId[g.primary_id]].concat(dups.map(function(id) { return byId[id]; }));
      group.sort(function(a, b) { return scrubRank_(a) - scrubRank_(b); });
      var primary = group[0], dupRows = group.slice(1);
      var protect = !primary._ok && dupRows.some(function(w) { return w._ok; });            // never take a counting workout away
      var blocked = group.some(function(w) { return undone[w.workout_id] || str_(w.link_to)==='none' || (str_(w.merged_into) && w !== primary); });
      var action = blocked ? 'skipped' : g.confidence !== 'high' ? 'suggested' : protect ? 'skipped' : mode === 'apply' ? 'merged' : 'suggested';
      var why = str_(g.reason) + (protect ? ' (not applied: the main row would not count by itself)' : blocked ? ' (not applied: prior undo, explicit opt-out, or existing match)' : g.confidence !== 'high' ? ' (' + g.confidence + ' confidence)' : '');
      if (action === 'merged') {
        dupRows.forEach(function(w) { w.merged_into = primary.workout_id; updateRow_(TAB.WORKOUTS, w._row, w); });
        res.merged++;
      } else if (action === 'suggested') res.suggested++; else res.skipped++;
      logRows.push({ log_id: 'sc_' + shortId_(), created_at: now, participant_id: c.pid, status: action, primary_id: primary.workout_id,
        duplicate_ids: dupRows.map(function(w) { return w.workout_id; }).join(','), confidence: g.confidence, reason: truncate_(why, 300), fingerprint: '' });
    });
    // Remember every cluster that was asked about so it is not asked again until a row in it changes.
    todo.forEach(function(c, i) {
      logRows.push({ log_id: 'sc_' + shortId_(), created_at: now, participant_id: c.pid, status: decided[i] ? 'asked' : 'no_match', primary_id: '', duplicate_ids: '',
        confidence: '', reason: decided[i] ? '' : 'Separate workouts', fingerprint: c.fp });
    });
    appendRows_(TAB.SCRUB, logRows);
    logRun_('scrub', res.merged, 'asked=' + res.asked + '; merged=' + res.merged + '; suggested=' + res.suggested + '; skipped=' + res.skipped + '; model=' + model);
  } catch (err) { res.error = String(err && err.message || err); try { logRun_('scrub_error', 0, res.error); } catch (e) {} }
  return res;
}

// What the admin screen shows: the decisions, newest first, with the workouts' own details.
function scrubList_(ctx) {
  var byId = {};
  ctx.workouts.forEach(function(w) { byId[w.workout_id] = w; });
  function nm(id) { var w = byId[id]; return w ? (str_(w.activity) || 'Workout') + ' ' + (w._date || '') + (w.duration_minutes !== '' ? ', ' + Math.round(num_(w.duration_minutes, 0)) + ' min' : '') + ' (' + str_(w.source) + ')' : id; }
  return scrubLog_().filter(function(l) { return ['merged', 'suggested', 'skipped', 'undone'].indexOf(str_(l.status)) !== -1; })
    .sort(function(a, b) { return String(b.created_at).localeCompare(String(a.created_at)); }).slice(0, 40)
    .map(function(l) {
      var p = ctx.byPid[l.participant_id];
      return { id: l.log_id, ts: l.created_at, pid: l.participant_id, who: p ? p.name : l.participant_id, status: l.status, confidence: l.confidence, reason: l.reason,
        primary: nm(l.primary_id), dups: str_(l.duplicate_ids).split(',').filter(function(x) { return x; }).map(nm) };
    });
}

// Admin: put a merged set of workouts back as separate ones, and never merge them again.
function apiScrubUndo_(me, req, ctx) {
  if (!isAdmin_(me, ctx.settings)) throw new Error('Only the admin can undo a match.');
  var id = str_(req.id), hit = null;
  scrubLog_().forEach(function(l) { if (l.log_id === id) hit = l; });
  if (!hit) throw new Error('That match was not found.');
  var ids = str_(hit.duplicate_ids).split(',').filter(function(x) { return x; });
  ctx.workouts.forEach(function(w) { if (ids.indexOf(w.workout_id) !== -1 && str_(w.merged_into)) { w.merged_into = ''; updateRow_(TAB.WORKOUTS, w._row, w); } });
  hit.status = 'undone';
  updateRow_(TAB.SCRUB, hit._row, hit);
  return 'Put back as separate workouts.';
}

// Sheet menu: BC Dads > Run workout scrub now
function menuScrubNow() {
  var ui = SpreadsheetApp.getUi();
  var ctx = loadCtx_(), r = scrubRun_(ctx);
  ui.alert('Workout scrub', r.error ? 'Did not run: ' + r.error : 'Looked at ' + r.asked + ' group(s) of workouts. Merged ' + r.merged + ', suggested ' + r.suggested + ', skipped ' + r.skipped + '. See the Scrub_Log tab.', ui.ButtonSet.OK);
}
