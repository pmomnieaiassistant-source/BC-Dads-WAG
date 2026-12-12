// First-party usage counters. No content, target IDs, location, device identifiers or timing of individual taps.
var USAGE_CATALOG_ = {"pages":{"feed":"Feed","tracker":"Tracker","ledger":"Ledger & bank","workout":"Workout","challenges":"Challenges","me":"Me","planner":"Planner","blocks":"Training blocks","sessions":"Session library"},"features":{"profile":"View profiles","badge":"View badges","week":"View weekly results","bet_detail":"View side bets","pot_detail":"View pots","challenge_detail":"View challenges","connections":"View connections","settings":"View settings","session_detail":"View workout sessions","exercise_guide":"Exercise guides","exercise_library":"Exercise library","session_builder":"Open session builder","plan_builder":"Open plan builder","guided_start":"Start guided workout","guided_log":"Save guided workout","manual_log":"Log workout","post":"Publish post","comment":"Post comment","reaction":"Change reaction","photo":"Add photo","bet_create":"Propose side bet","bet_place":"Place side bet","challenge_join":"Join challenge","challenge_create":"Create challenge","challenge_check":"Challenge check-in","pot_join":"Join pot","pot_create":"Create pot","payment":"Record payment","weight":"Log weight","sync":"Manual sync","feedback":"Send feedback","ai_import":"AI session import","ai_plan":"AI plan generation"}};
function usageEventCounts_(input) {
  var out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  Object.keys(USAGE_CATALOG_).forEach(function(group) {
    Object.keys(USAGE_CATALOG_[group]).forEach(function(name) {
      var key = group + '.' + name, n = input[key];
      if (typeof n === 'number' && isFinite(n) && n > 0 && n === Math.floor(n)) out[key] = Math.min(100, n);
    });
  });
  return out;
}
function usageTrack_(me, req) {
  var id = str_(req.batch), counts = usageEventCounts_(req.counts);
  if (!/^[a-z0-9_-]{12,80}$/.test(id) || !Object.keys(counts).length) return {ok:false,error:'Invalid usage batch'};
  // A separate, short, best-effort write. Never hold up workout saves or full state requests.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(100)) return {ok:false,error:'busy'};
  try {
    appendRows_('Usage_Metrics', [{batch_id:id, participant_id:me.pid, day:todayIso_(readSettings_().timezone || 'America/New_York'), counts_json:JSON.stringify(counts)}]);
    return {ok:true};
  } finally { lock.releaseLock(); }
}
function usageMetricsSummary_(ctx, records) {
  var active = {}, people = {}, seen = {}, since = '';
  ctx.people.forEach(function(p) { if(p.active) { active[p.pid]=true; people[p.pid]={d7:{},d30:{}}; } });
  var cut7 = addDays_(ctx.today,-6), cut30 = addDays_(ctx.today,-29);
  records.forEach(function(r) {
    if(!active[r.participant_id] || !r.batch_id) return;
    var day = isoOf_(r.day,ctx.tz);
    if (!day || day > ctx.today) return;
    if (!since || day < since) since=day;
    if (day < cut30) return;
    var id=r.participant_id+'|'+r.batch_id;
    if(seen[id]) return;
    var counts;
    try { counts=usageEventCounts_(JSON.parse(r.counts_json)); } catch(e) { return; }
    if(!Object.keys(counts).length) return;
    seen[id]=true;
    var dest=people[r.participant_id];
    Object.keys(counts).forEach(function(k) {
      dest.d30[k]=(dest.d30[k]||0)+counts[k];
      if(day>=cut7) dest.d7[k]=(dest.d7[k]||0)+counts[k];
    });
  });
  return {catalog:USAGE_CATALOG_, since:since, people:people};
}
function usageMetrics_(ctx) { return usageMetricsSummary_(ctx,readTable_('Usage_Metrics')); }
