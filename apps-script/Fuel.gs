// Fuel has its own app, activity history and per-participant access list.
// A journal day runs from 04:00 to 03:59 in the configured time zone.
var FUEL_TAB = 'Fuel_Log';
var FUEL_JOURNAL = 'Fuel_Journal';
var FUEL_DAY_START_HOUR = 4;

function fuelAllowed_(me, settings) { return whoAllowed_(settings.fuel_who, me, settings); }

function fuelLocked_(work) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('The journal is busy. Please retry.');
  try {
    var result = work();
    SpreadsheetApp.flush();
    return result;
  } finally { lock.releaseLock(); }
}

function fuelApi_(me, action, req) {
  var settings = readSettings_();
  if (!fuelAllowed_(me, settings)) return { ok: false, error: 'not_allowed' };
  var tz = settings.timezone || 'America/New_York';
  switch (action) {
    case 'fuelState': return { ok: true, fuel: fuelState_(me, tz) };
    case 'fuelPhotos': return { ok: true, photos: fuelPhotos_(me, req.ids) };
    case 'fuelInsights': return { ok: true, insights: fuelInsights_(me, tz) };
    case 'fuelConnect': return { ok: true, url: fuelConnect_(me) };
    case 'fuelSync':
      fuelSyncHealth_(me, tz, false);
      return { ok: true, insights: fuelInsights_(me, tz) };
    case 'fuelAsk': return fuelAsk_(me, req, settings, tz);
    case 'fuelCoach':
      var response = fuelCoach_(me, req, settings, tz);
      break;
    case 'fuelPlan': return fuelPlan_(me, req, settings, tz);
    case 'fuelLog':
      response = fuelLog_(me, req, settings, tz);
      break;
    case 'fuelRepeat':
    case 'fuelChange':
    case 'fuelDelete':
      response = fuelLocked_(function() { return fuelChange_(me, action, req, tz); });
      break;
    default: throw new Error('Unknown Fuel action.');
  }
  response.fuel = fuelState_(me, tz);
  // After a meal, the reply ends with what is left for today.
  var logged = action !== 'fuelCoach' && action !== 'fuelChange' && action !== 'fuelDelete' &&
    response.fuel.entries.find(function(e) { return e.id === response.entry; });
  if (logged && logged.day === response.fuel.stats.today && response.fuel.left) {
    response.message = str_(response.message).replace(/\s*$/, '') + ' ' + fuelTally_(response.fuel.left);
  }
  return response;
}

function fuelJson_(s, fallback) {
  try { return JSON.parse(s || '') || fallback; } catch (err) { return fallback; }
}

function fuelItems_(r) {
  var items = fuelJson_(r.items, []);
  return Array.isArray(items) ? items : [];
}

function fuelValidDate_(day) {
  return /^\d{4}-\d\d-\d\d$/.test(day) && isoFromDayNum_(dayNum_(day)) === day;
}

function fuelLocal_(date, tz) {
  return Utilities.formatDate(date, tz, "yyyy-MM-dd'T'HH:mm");
}

function fuelDayOf_(when) {
  var day = when.slice(0, 10);
  return Number(when.slice(11, 13)) < FUEL_DAY_START_HOUR ? addDays_(day, -1) : day;
}

function fuelDay_(d, tz) { return fuelDayOf_(fuelLocal_(d, tz)); }

function fuelWhen_(when, tz) {
  var now = fuelLocal_(new Date(), tz);
  if (!when) return now;
  if (!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(when) ||
      !fuelValidDate_(when.slice(0, 10)) || when > now) throw new Error('Choose a valid time up to now.');
  return when;
}

function fuelSetTime_(row, when) {
  row.local_date = fuelDayOf_(when);
  row.local_time = when.slice(11);
}

function fuelWhenOf_(row) {
  var day = +row.local_time.slice(0, 2) < FUEL_DAY_START_HOUR ? addDays_(row.local_date, 1) : row.local_date;
  return day + 'T' + row.local_time;
}

// Avoid reading every photo for every participant on each request. The original
// thumbnail column stays in place. Only load images for the visible entries.
function fuelRows_(me, includeDeleted) {
  var sh = tab_(FUEL_TAB);
  var count = sh.getLastRow() - 1;
  if (count < 1) return [];
  var headers = sheetHeaders_(sh);
  var rows = [];
  var first = sh.getRange(2, 1, count, 6).getValues();
  var rest = sh.getRange(2, 8, count, 11).getValues();
  first.forEach(function(values, index) {
    if (str_(values[1]) !== me.pid || !values[0]) return;
    var row = { _row: index + 2 };
    values.concat([''], rest[index]).forEach(function(cell, i) { row[headers[i]] = cell_(cell); });
    if ((!includeDeleted && row.status === 'deleted') || !fuelValidDate_(row.local_date)) return;
    row._meta = fuelJson_(row.meta, {});
    row._when = fuelWhenOf_(row);
    rows.push(row);
  });
  return rows.sort(function(a, b) { return b._when.localeCompare(a._when) || b.created_at.localeCompare(a.created_at); });
}

function fuelLoadPhotos_(rows) {
  if (!rows.length) return;
  var sh = tab_(FUEL_TAB);
  var sorted = rows.slice().sort(function(a, b) { return a._row - b._row; });
  while (sorted.length) {
    var start = sorted[0]._row;
    var size = 1;
    while (size < sorted.length && sorted[size]._row - start < 40) size++;
    var group = sorted.splice(0, size);
    var values = sh.getRange(start, 1, group[group.length - 1]._row - start + 1, HEAD.Fuel_Log.length).getValues();
    group.forEach(function(r) {
      var cells = values[r._row - start];
      if (str_(cells[0]) !== r.entry_id || str_(cells[1]) !== r.participant_id) throw new Error('Please reload the journal.');
      r.thumb = str_(cells[6]);
      r.photo2 = str_(cells[18]);
    });
  }
  var extra = rows.filter(function(r) { return r._meta.photos && r._meta.photos.length; });
  if (!extra.length) return;
  var images = readTable_('Fuel_Photos');
  extra.forEach(function(row) {
    row.extra = images.filter(function(image) {
      return image.participant_id === row.participant_id && image.entry_id === row.entry_id &&
        row._meta.photos.indexOf(image.photo_id) >= 0;
    }).map(function(image) { return image.thumb; });
  });
}

function fuelAttach_(row, thumb, pair, requestId) {
  if (!row.thumb) row.thumb = thumb;
  else if (!row.photo2) { row.photo2 = thumb; row._meta.pair = pair; }
  else {
    // Keep the original before/after comparison intact as more photos arrive.
    var id = requestId || shortId_();
    var existing = readTable_('Fuel_Photos').some(function(p) {
      return p.participant_id === row.participant_id && p.entry_id === row.entry_id && p.photo_id === id;
    });
    if (!existing) appendRows_('Fuel_Photos', [{ participant_id: row.participant_id, entry_id: row.entry_id, photo_id: id, thumb: thumb }]);
    row._meta.photos = (row._meta.photos || []).concat(id);
  }
  row._meta.hasPhoto = true;
}

function fuelPhotos_(me, ids) {
  var wanted = Array.isArray(ids) ? ids.slice(0, 30) : [];
  var rows = fuelRows_(me).filter(function(r) { return wanted.indexOf(r.entry_id) >= 0; });
  fuelLoadPhotos_(rows);
  return rows.map(function(r) { return { id: r.entry_id, thumb: r.thumb, photo2: r.photo2, extra: r.extra }; });
}

function fuelPublic_(r) {
  var meta = r._meta;
  return { id: r.entry_id, at: r.created_at, day: r.local_date, time: r.local_time, when: r._when,
    text: r.text, thumb: r.thumb, photo2: r.photo2, extra: r.extra, hasPhoto: meta.hasPhoto !== false, pair: meta.pair,
    items: fuelItems_(r), calories: num_(r.calories, 0), summary: r.summary, question: r.question,
    answer: r.answer, chat: meta.chat || [], pinned: !!meta.pinned, confirmed: !!meta.confirmed,
    updated: r.updated_at, requestId: meta.requestId };
}

function fuelJournal_(me) {
  return readTable_(FUEL_JOURNAL).filter(function(r) { return r.participant_id === me.pid; });
}

function fuelNotes_(me) {
  var notes = { weight: {}, complete: {}, trial: {}, report: {}, profile: {}, coach: {}, opie: {} };
  fuelJournal_(me).forEach(function(r) {
    var data = fuelJson_(r.data, null);
    if (data && Object.prototype.hasOwnProperty.call(notes, r.kind) && !Object.prototype.hasOwnProperty.call(Object.prototype, r.id)) notes[r.kind][r.id] = data;
  });
  return notes;
}

function fuelPut_(me, kind, id, value) {
  var prior = fuelJournal_(me).find(function(r) { return r.kind === kind && r.id === id; });
  var row = { participant_id: me.pid, kind: kind, id: id, data: JSON.stringify(value), updated_at: nowIso_() };
  if (prior) updateRow_(FUEL_JOURNAL, prior._row, row);
  else appendRows_(FUEL_JOURNAL, [row]);
}

function fuelState_(me, tz) {
  var rows = fuelRows_(me);
  fuelLoadPhotos_(rows.slice(0, 18));
  var notes = fuelNotes_(me);
  var today = fuelDay_(new Date(), tz);
  var days = fuelNutrition_(rows);
  // Preserve the summary fields for installed copies of the original client.
  var recent = Object.keys(days).filter(function(day) { return day >= addDays_(today, -6); });
  var sunday = fuelWeekStart_(today);
  function sum(keys, field) {
    return round2_(keys.reduce(function(total, d) { return total + (days[d][field] || 0); }, 0));
  }
  var stats = { today: today, calToday: (days[today] || {}).cal || 0, coffeeToday: (days[today] || {}).coffee || 0,
    calAvg7: Math.round(sum(recent, 'cal') / (recent.length || 1)), coffeeAvg7: round2_(sum(recent, 'coffee') / (recent.length || 1)),
    drinks7: sum(recent, 'alcohol'), drinksWeek: sum(recent.filter(function(d) { return d >= sunday; }), 'alcohol'),
    late30: sum(Object.keys(days).filter(function(d) { return d >= addDays_(today, -29); }), 'late') };
  var targets = fuelTargetsFor_(me, notes, days, today);
  return { entries: rows.map(fuelPublic_), stats: stats, days: days, zone: tz, name: me.name,
    weight: notes.weight, complete: notes.complete, trials: notes.trial, version: 2,
    coaching: fuelCoachingState_(notes, days, today), profile: fuelProfile_(notes, today), targets: targets, left: fuelRemaining_(targets, days[today]) };
}

function fuelFind_(rows, id) {
  var row = rows.find(function(r) { return r.entry_id === id && r.status !== 'deleted'; });
  if (!row) throw new Error('This entry is no longer available.');
  return row;
}

function fuelSeen_(rows, requestId) {
  if (!requestId) return null;
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) throw new Error('Invalid request ID.');
  var seen = rows.find(function(r) {
    return r._meta.requestId === requestId || (r._meta.edits || []).indexOf(requestId) >= 0;
  });
  if (seen) return { ok: true, entry: seen.entry_id, message: 'Saved' };
  return null;
}

function fuelNewRow_(me, when, requestId) {
  var row = { participant_id: me.pid, entry_id: 'f_' + me.pid + '_' + shortId_(), created_at: nowIso_(),
    status: 'active', _meta: { requestId: requestId || '', hasPhoto: false } };
  fuelSetTime_(row, when);
  return row;
}

function fuelStore_(row, items) {
  if (items) {
    row.items = JSON.stringify(items);
    row.calories = items.reduce(function(total, it) { return total + it.calories; }, 0);
  }
  row.meta = JSON.stringify(row._meta);
  if (row.meta.length > 49000 || (row.items || '').length > 49000) throw new Error('This entry is full. Try a shorter note.');
  row.updated_at = nowIso_();
  ['text', 'summary', 'question', 'answer'].forEach(function(k) {
    if (/^=/.test(row[k])) row[k] = "'" + row[k];
  });
  if (row._row) updateRow_(FUEL_TAB, row._row, row);
  else appendRows_(FUEL_TAB, [row]);
  return { ok: true, entry: row.entry_id, message: 'Saved' };
}

function fuelOne_(item) {
  var one = Object.assign({}, item);
  var count = fuelCount_(item);
  if (count <= 1) return one;
  one.quantity = round2_(item.quantity / count);
  one.servings = 1;
  ['calories', 'protein_g', 'carbs_g', 'fat_g', 'alcohol_drinks', 'caffeine_mg', 'extras', 'sugar_g', 'added_sugar_g'].forEach(function(k) {
    if (item[k] != null) one[k] = round2_(item[k] / count);
  });
  one.calories = Math.round(one.calories);
  return one;
}

function fuelChange_(me, action, req, tz) {
  var kind = str_(req.kind), day = str_(req.day);
  if (action === 'fuelChange' && kind === 'profile') {
    if (!req.value || typeof req.value !== 'object') throw new Error('Nothing to save.');
    var profile = fuelCleanProfile_(req.value, fuelProfile_(fuelNotes_(me), fuelDay_(new Date(), tz)));
    if ('deficit' in req.value || 'drinks_week' in req.value) profile.manualAt = nowIso_();
    fuelPut_(me, 'profile', 'me', profile);
    return { ok: true, message: 'Saved' };
  }
  if (action === 'fuelChange' && ['weight', 'complete', 'trial'].indexOf(kind) >= 0) {
    var today = fuelDay_(new Date(), tz);
    if (!fuelValidDate_(day) || day > today) throw new Error('Choose today or an earlier day.');
    var value = null;
    if (kind === 'weight' && req.value !== null) {
      value = round2_(Number(req.value));
      if (!(value > 0 && value < 2000)) throw new Error('Enter a weight in pounds.');
    }
    if (kind === 'complete') value = req.value === true;
    var key = day;
    if (kind === 'trial') {
      key = str_(req.id);
      if (!/^[a-z0-9_-]{8,80}$/i.test(key)) throw new Error('Invalid experiment ID.');
      if (req.value !== null) {
        if (['caffeine', 'food', 'alcohol', 'protein', 'snack'].indexOf(req.metric) < 0 ||
          [7, 14, 21, 28].indexOf(req.length) < 0) throw new Error('Choose an experiment and duration.');
        var limit = Number(req.limit);
        if (!Number.isInteger(limit) || limit < 0 || limit > (req.metric === 'protein' ? 500 : 1439)) throw new Error('Check the target.');
        value = { start: day, metric: req.metric, limit: limit, length: req.length };
      }
    }
    fuelPut_(me, kind, key, value);
    return { ok: true, message: 'Saved' };
  }
  var rows = fuelRows_(me, true);
  var duplicate = fuelSeen_(rows, req.requestId);
  if (duplicate) return duplicate;
  var row = fuelFind_(rows, req.id);
  fuelLoadPhotos_([row]);
  if (action === 'fuelRepeat') {
    var items = fuelItems_(row);
    if (!items.length) throw new Error('Add a serving first.');
    var copy = fuelNewRow_(me, fuelWhen_(req.when, tz), req.requestId);
    copy.summary = row.summary;
    if (Number.isInteger(req.index)) {
      if (!items[req.index]) throw new Error('Choose an item to repeat.');
      items = [fuelOne_(items[req.index])];
      copy.summary = items[0].name;
    }
    copy.thumb = row.thumb;
    copy._meta.hasPhoto = !!copy.thumb;
    copy._meta.confirmed = !!row._meta.confirmed;
    copy._meta.repeated = row.entry_id;
    return fuelStore_(copy, items);
  }
  if (action === 'fuelDelete') row.status = 'deleted';
  else if (kind === 'time') fuelSetTime_(row, fuelWhen_(req.when, tz));
  else if (kind === 'pin') row._meta.pinned = req.value === true;
  else if (kind === 'confirm') row._meta.confirmed = req.value === true;
  else throw new Error('Choose an entry action.');
  return fuelStore_(row);
}
