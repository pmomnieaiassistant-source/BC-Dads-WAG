// WAG's ordinary connect flow keeps its own scopes. Request additional reads
// only after the person chooses to link them from inside Fuel.
function fuelConnect_(me) {
  var nonce = 'fuel_' + Utilities.getUuid().replace(/-/g, '').slice(0, 26);
  CacheService.getScriptCache().put(nonce, me.pid, 900);
  var params = {
    client_id: WHOOP_CLIENT_ID, redirect_uri: getRedirectUri_(), response_type: 'code',
    scope: WHOOP_SCOPES + ' read:sleep read:recovery read:body_measurement', state: nonce
  };
  return WHOOP_AUTH_URL + '?' + Object.keys(params).map(function(key) {
    return key + '=' + encodeURIComponent(params[key]);
  }).join('&');
}

function fuelWhoopCallback_(params) {
  var state = str_(params.state), cache = CacheService.getScriptCache();
  function retry(message) { return page_('Fuel Log', '#FFAD6A', '<p>' + message + ' Reopen Insights to try again.</p>'); }
  if (params.error || !params.code || !/^fuel_[a-z0-9]{26}$/.test(state)) return retry('WHOOP access was not granted.');
  return fuelLocked_(function() {
    var pid = cache.get(state);
    if (!pid) return retry('This link was already used or expired.');
    cache.remove(state);
    var me = readPeople_().find(function(p) { return p.active && p.pid === pid; });
    if (!me || !fuelAllowed_(me, readSettings_())) return retry('Fuel access is unavailable.');
    var response = tokenRequest_({ grant_type: 'authorization_code', code: params.code,
      redirect_uri: getRedirectUri_(), client_id: WHOOP_CLIENT_ID, client_secret: getWhoopClientSecret_() });
    var tokens = fuelJson_(response.body, {});
    if (response.code !== 200 || !tokens.access_token || !tokens.refresh_token) return retry('WHOOP could not connect.');
    var profile = whoopGet_(WHOOP_API_BASE + '/v2/user/profile/basic', tokens.access_token);
    var userId = str_(fuelJson_(profile.body, {}).user_id);
    var previous = getTokens_(pid);
    var priorId = fuelWhoopMeta_(me).userId;
    if (!priorId && previous && !previous.dead) {
      var prior = whoopGet_(WHOOP_API_BASE + '/v2/user/profile/basic', previous.access_token);
      priorId = str_(fuelJson_(prior.body, {}).user_id);
    }
    if (!userId || (priorId && userId !== priorId)) return retry('Use your linked WHOOP account.');
    if (tokens.scope && !fuelScopes_(tokens)) return retry('Allow sleep and recovery in WHOOP.');
    if (!tokens.scope) tokens.scope = WHOOP_SCOPES + ' read:sleep read:recovery read:body_measurement';
    saveTokens_(pid, tokens, { needs_backfill: true });
    fuelWriteMeta_(me, { userId: userId });
    return page_('WHOOP connected', '#FFAD6A', '<p>Return to Fuel Log to see your sleep and recovery.</p>');
  });
}

function fuelWhoopMeta_(me) {
  return fuelJson_(PropertiesService.getScriptProperties().getProperty('fuel_sync_' + me.pid), {});
}

function fuelWriteMeta_(me, data) {
  PropertiesService.getScriptProperties().setProperty('fuel_sync_' + me.pid, JSON.stringify(data));
}

function fuelScopes_(tokens) {
  var scopes = str_(tokens.scope).split(/[ ,]+/);
  return scopes.indexOf('read:sleep') >= 0 && scopes.indexOf('read:recovery') >= 0;
}

function fuelWhoopState_(me) {
  var meta = fuelWhoopMeta_(me), tokens = getTokens_(me.pid);
  return { connected: !!(tokens && !tokens.dead), enabled: !!(tokens && meta.userId && !tokens.dead && fuelScopes_(tokens)),
    synced: meta.synced || '', weight: meta.weight, height_in: meta.height_in, backfilling: !!meta.before };
}

function fuelHealthRows_(me) {
  return readTable_('Fuel_Whoop').filter(function(r) { return r.participant_id === me.pid; });
}

// Assign main sleep and its recovery to wake date, regardless of midnight.
// Evening food is compared to the following morning, not the preceding one.
function fuelMapHealth_(data, tz) {
  var days = {}, sleepDate = {}, cycleDate = {};
  function get(d) { return days[d] || (days[d] = { minutes: 0, activities: [] }); }
  function number(val) { return val == null || !isFinite(+val) ? undefined : round2_(+val); }
  data.sleep.forEach(function(s) {
    if (s.nap || !s.end || !s.score) return;
    var date = isoOf_(new Date(s.end), tz), d = get(date), sc = s.score;
    sleepDate[s.id] = date;
    cycleDate[s.cycle_id] = date;
    var stages = sc.stage_summary || {};
    var light = stages.total_light_sleep_time_milli, deep = stages.total_slow_wave_sleep_time_milli, rem = stages.total_rem_sleep_time_milli;
    if (light != null && deep != null && rem != null) {
      d.sleep = Math.round((light + deep + rem) / 60000);
      d.deep = Math.round(deep / 60000);
      d.rem = Math.round(rem / 60000);
    }
    d.sleepScore = number(sc.sleep_performance_percentage);
    d.efficiency = number(sc.sleep_efficiency_percentage);
    d.breaths = number(sc.respiratory_rate);
  });
  data.cycles.forEach(function(c) {
    if (!c.start || !c.score) return;
    var date = cycleDate[c.id] || isoOf_(new Date(Date.parse(c.start) + 12 * 3600000), tz);
    cycleDate[c.id] = date;
    var d = get(date);
    d.strain = number(c.score.strain);
    if (c.score.kilojoule != null) d.burn = Math.round(c.score.kilojoule / 4.184);
    d.avgHr = number(c.score.average_heart_rate);
    d.maxHr = number(c.score.max_heart_rate);
  });
  data.recovery.forEach(function(r) {
    var date = sleepDate[r.sleep_id] || cycleDate[r.cycle_id];
    if (!date || !r.score) return;
    var d = get(date);
    d.recovery = number(r.score.recovery_score);
    d.rhr = number(r.score.resting_heart_rate);
    d.hrv = number(r.score.hrv_rmssd_milli);
    d.oxygen = number(r.score.spo2_percentage);
    d.skin = number(r.score.skin_temp_celsius);
  });
  data.workouts.forEach(function(w) {
    if (!w.start || !w.end) return;
    var d = get(isoOf_(new Date(w.start), tz));
    d.minutes += Math.max(0, Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000));
    d.activities.push(str_(w.sport_name || 'Workout'));
  });
  return days;
}

function fuelHealthWindow_(token, from, to, tz) {
  var paths = { sleep: '/v2/activity/sleep', recovery: '/v2/recovery', cycles: '/v2/cycle', workouts: '/v2/activity/workout' };
  var data = {};
  Object.keys(paths).forEach(function(key) {
    var response = whoopCollection_(paths[key], addDays_(from, -2), addDays_(to, 2), token);
    if (!response.ok) throw new Error(response.code === 403 ? 'Reconnect WHOOP to allow sleep and recovery.' : 'WHOOP is unavailable. Retry in a few minutes.');
    data[key] = response.records;
  });
  var days = fuelMapHealth_(data, tz);
  Object.keys(days).forEach(function(d) { if (d < from || d > to) delete days[d]; });
  return days;
}

function fuelSaveHealth_(me, days, from, to) {
  var existing = fuelHealthRows_(me), months = {};
  for (var date = from; date <= to; date = addDays_(date, 1)) {
    var month = date.slice(0, 7);
    if (!months[month]) {
      var row = existing.find(function(r) { return r.month === month; });
      months[month] = { row: row, data: fuelJson_(row && row.data, {}) };
    }
    if (days[date]) months[month].data[date] = days[date];
  }
  Object.keys(months).forEach(function(month) {
    var block = months[month];
    if (!Object.keys(block.data).length) return;
    var fields = { participant_id: me.pid, month: month, data: JSON.stringify(block.data), updated_at: nowIso_() };
    if (!block.row) appendRows_('Fuel_Whoop', [fields]);
    else if (fields.data !== block.row.data) updateRow_('Fuel_Whoop', block.row._row, fields);
  });
}

function fuelSyncHealth_(me, tz, hourly) {
  var meta = fuelWhoopMeta_(me);
  if (!fuelWhoopState_(me).enabled) throw new Error('Connect WHOOP for sleep and recovery.');
  var token = fuelLocked_(function() { return getAccessToken_(me.pid, false); });
  if (!token) throw new Error('Please reconnect WHOOP.');
  var today = todayIso_(tz);
  var profile = whoopGet_(WHOOP_API_BASE + '/v2/user/profile/basic', token);
  if (str_(fuelJson_(profile.body, {}).user_id) !== meta.userId) throw new Error('Reconnect your linked WHOOP account.');
  var body = whoopGet_(WHOOP_API_BASE + '/v2/user/measurement/body', token);
  var measured = fuelJson_(body.body, {}), kg = measured.weight_kilogram;
  if (kg > 0) meta.weight = Math.round(kg * 22.046226) / 10;
  // Height does not change: keep the first reading.
  if (!meta.height_in && measured.height_meter > 0) meta.height_in = Math.round(measured.height_meter * 393.7008) / 10;
  // Refresh recent scores, then advance by one historical window per hourly run.
  var first = !meta.synced;
  var from = addDays_(today, first ? -59 : -5);
  var days = fuelHealthWindow_(token, from, today, tz);
  if (first) meta.before = from;
  var older;
  if (!first && hourly && meta.before) {
    var end = addDays_(meta.before, -1), start = addDays_(end, -59);
    older = { from: start, to: end, days: fuelHealthWindow_(token, start, end, tz) };
    meta.empty = Object.keys(older.days).length ? 0 : (meta.empty || 0) + 1;
    meta.before = meta.empty >= 3 ? '' : start;
  }
  fuelLocked_(function() {
    if (fuelWhoopMeta_(me).synced !== meta.synced) return;
    fuelSaveHealth_(me, days, from, today);
    if (older) fuelSaveHealth_(me, older.days, older.from, older.to);
    meta.synced = nowIso_();
    fuelWriteMeta_(me, meta);
  });
}
