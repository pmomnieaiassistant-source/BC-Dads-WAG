'use strict';

let chartMode = 'cal', healthRequest = 0;
const trialNames = {
  caffeine: 'Last caffeine by', food: 'Finish eating by', alcohol: 'Alcohol-free days',
  snack: 'No eating after 11 pm', protein: 'Daily protein minimum'
};
const targets = { caffeine: 720, food: 1200, alcohol: 0, snack: 1380, protein: 90 };
async function loadInsights(force = false) {
  const token = ++healthRequest;
  loadingInsights = true;
  if (force) syncing = true;
  insightsError = '';
  if (view === 'insights') render();
  try {
    const result = await api(force ? 'fuelSync' : 'fuelInsights');
    if (token !== healthRequest) return;
    insights = result.insights;
    cache({ insights });
    const status = insights.whoop;
    if (!force && status.enabled && !status.synced) return loadInsights(true);
    if (force) { toast('WHOOP synced'); refresh(true); }
  } catch (err) {
    if (token === healthRequest) insightsError = err.message;
  } finally {
    if (token === healthRequest) {
      loadingInsights = syncing = false;
      if (view === 'insights') render();
      if (panel === 'whoop') showWhoop();
    }
  }
}
function series() {
  const data = insights?.days || {};
  const end = today();
  const days = Object.keys(data).filter(day => day <= end).sort();
  const start = period ? add(end, 1 - period) : days[0] || end;
  return days.filter(day => day >= start).map(date => ({ ...data[date], date }));
}
function metric(label, value, detail = '') {
  return '<div class="metric"><small>' + label + '</small><strong>' + value + '</strong>' +
    (detail ? '<small>' + detail + '</small>' : '') + '</div>';
}
function statLine(name, value) {
  return '<div class="summary-line"><span>' + name + '</span><b>' + value + '</b></div>';
}
function average(days, key) {
  return mean(days.map(day => day[key]).filter(v => Number.isFinite(v)));
}
function pointsBetween(days, key) {
  return days.filter(d => Number.isFinite(d[key]));
}
function weightSeries(start) {
  const weights = Object.entries(fuel.weight).sort((a, b) => a[0].localeCompare(b[0]));
  return weights.filter(([day]) => day >= start).map(([date, weight]) => ({
    date, weight, rolling: mean(weights.filter(([d]) => d >= add(date, -6) && d <= date).map(x => x[1]))
  }));
}
function chart(data, field, line = false) {
  const points = pointsBetween(data, field);
  if (!points.length) return empty('No data in this period');
  const values = points.map(d => d[field]);
  const low = line ? Math.min(...values) - 0.5 : 0;
  const high = Math.max(...values) + (line ? 0.5 : 1);
  const start = period ? add(today(), 1 - period) : points[0].date;
  const end = today();
  const days = Math.round((dateOf(end) - dateOf(start)) / 86400000) + 1;
  const width = Math.max(0.8, Math.min(24, 304 / days * 0.75));
  const coords = points.map(d => {
    const offset = Math.round((dateOf(d.date) - dateOf(start)) / 86400000);
    return [8 + (offset + 0.5) * 304 / days, 99 - 86 * (d[field] - low) / (high - low)];
  });
  const chartId = 'area-' + field;
  const paths = coords.map(([x, y], i) => {
    const label = esc(fullDate(points[i].date)) + ' · ' + format(points[i][field]);
    if (line) return '<circle cx="' + x + '" cy="' + y + '" r="' + (days > 100 ? 1.3 : 3) +
      '" fill="var(--mint)"><title>' + label + '</title></circle>';
    return '<rect x="' + (x - width / 2) + '" y="' + y + '" width="' + width + '" height="' + Math.max(1, 99 - y) +
      '" rx="' + Math.min(4, width / 2) + '" fill="' + (points[i].complete || field === 'burn' ? 'var(--gold)' : 'var(--bar-muted)') +
      '"><title>' + label + '</title></rect>';
  });
  let fill = '';
  if (line && points.length > 1) {
    const shape = coords.map(c => c.join(',')).join(' ');
    fill = '<defs><linearGradient id="' + chartId + '" x2="0" y2="1"><stop stop-color="var(--mint)" stop-opacity=".4"/>' +
      '<stop offset="1" stop-color="var(--mint)" stop-opacity="0"/></linearGradient></defs>' +
      '<polygon fill="url(#' + chartId + ')" points="' + coords[0][0] + ',99 ' + shape + ' ' + coords.at(-1)[0] + ',99"/>' +
      '<polyline fill="none" stroke="var(--mint)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="' + shape + '"/>';
  }
  return '<div class="chart"><svg viewBox="0 0 320 104" role="img" aria-label="' + esc(field) + ' from ' +
    format(Math.min(...values)) + ' to ' + format(Math.max(...values)) + '"><path d="M3 15H317M3 56H317M3 99H317" stroke="currentColor" stroke-dasharray="3 5"/>' +
    fill + paths.join('') + '</svg><div class="spread sub"><small>' + dateName(start) + '</small><small>' + dateName(end) + '</small></div></div>';
}
function weightCard() {
  const weights = weightSeries(period ? add(today(), 1 - period) : '0001-01-01');
  const last = weights.at(-1);
  const delta = weights.length > 1 ? last.weight - weights[0].weight : null;
  return section('Weight', btn('weight', icon('plus', 16) + 'Weigh in', 'link')) +
    '<div class="card pad">' + (!last ? empty('Track your weight over time', 'Add a weigh-in to start your seven-day average.') :
      '<div class="metrics">' + metric('Latest', format(last.weight) + ' lb', dateName(last.date)) +
      metric('7-day avg', format(last.rolling) + ' lb') + metric('Change', delta == null ? '—' : (delta > 0 ? '+' : '') + format(delta) + ' lb') +
      '</div>' + chart(weights, 'rolling', true) + btn('weights', 'Weigh-ins & rolling average ' + icon('right', 16), 'link')) + '</div>';
}
function energyCard(days, logged, completed) {
  const values = chartMode === 'cal' ? (completed.length ? completed : logged) : pointsBetween(days, 'burn');
  const label = chartMode === 'cal' ? (completed.length ? 'completed days' : 'logged days') : 'WHOOP days';
  const avg = average(values, chartMode);
  return section('Daily energy', btn('daily', 'View days ' + icon('right', 16), 'link')) +
    '<div class="card pad"><div class="switch">' + btn('energy', 'Intake', chartMode === 'cal' ? 'on' : '', 'cal') +
    btn('energy', 'WHOOP burn', chartMode === 'burn' ? 'on' : '', 'burn') + '</div>' +
    (values.length ? '<div class="energy"><b class="big">' + format(avg, 0) + ' <small>kcal</small></b>' +
      '<span class="sub">Average · ' + values.length + ' ' + label + '</span></div>' +
      chart(days, chartMode) + (chartMode === 'cal' ? '<small>Faded bars indicate partial days.</small>' : '<small>WHOOP estimates include activity and rest.</small>') :
      empty(chartMode === 'cal' ? 'Log a meal to start your chart' : 'No energy readings', chartMode === 'cal' ? '' : 'Connect WHOOP for daily estimates.')) + '</div>';
}
function habits(logged, full) {
  const windows = full.filter(d => d.first != null && d.food >= 2);
  const span = mean(windows.map(d => d.last - d.first));
  const drinks = sum(logged, 'drinks');
  const late = logged.filter(d => d.late).length;
  const items = [['Alcohol', 'alcoholCal'], ['Snacks & desserts', 'snacks'], ['Coffee additions', 'coffeeExtras'], ['Condiments', 'condiments']];
  const total = sum(logged, 'cal');
  const parts = items.map(([name, field]) => {
    const value = sum(logged, field);
    return '<div class="breakdown">' + statLine(name, format(value, 0) + ' kcal') + '<meter max="' + (total || 1) + '" value="' + value + '"></meter></div>';
  });
  return section('Patterns') + '<div class="card pad">' +
    (logged.length ? '<div class="metrics">' + metric('Alcohol', format(drinks), format(sum(logged, 'alcohol')) + ' std. drinks') +
      metric('Coffee', format(sum(logged, 'coffee')), format(average(logged, 'caffeine'), 0) + ' mg/day¹') +
      metric('After 11 pm', format(late), 'nights') + '</div><small>¹ Total caffeine per logged day.</small>' +
      ['sugar','addedSugar'].map(k => {
        const known = logged.filter(d => d[k] != null && !d[k + 'Partial']);
        return statLine(k === 'sugar' ? 'Total sugar' : 'Added sugar', known.length ?
          format(average(known, k)) + ' g/day · ' + known.length + ' days' : '—');
      }).join('') + '<small>Only logged days with values for every item. May include estimates.</small>' +
      statLine('Avg. eating window', span == null ? '—' : duration(Math.round(span))) +
      (windows.length ? '<small>First to last food on ' + windows.length + ' complete days with 2+ meals or snacks.</small>' :
        '<small>Mark a day with two or more food entries complete to see your eating window.</small>') +
      btn('windows', 'Eating times ' + icon('right', 16), 'link') : empty('Your patterns will appear here')) + '</div>' +
    (logged.length ? section('Where calories add up') + '<div class="card pad">' + parts.join('') +
      '<p class="sub">Across ' + format(total, 0) + ' logged kcal. Additions reflect ingredients identified in each entry.</p></div>' : '');
}
function comparisons(full) {
  const data = insights?.days || {};
  const complete = full.filter(d => d.date < today());
  function groups(title, filter, metric, labels, suffix) {
    const a = [], b = [];
    for (const d of complete) {
      const value = metric(d);
      if (value != null) (filter(d) ? a : b).push(value);
    }
    if (a.length < 2 || b.length < 2) return '';
    return '<div class="comparison"><strong>' + title + '</strong>' +
      [a, b].map((group, i) => statLine(labels[i] + ' · ' + group.length + ' days', format(mean(group)) + suffix)).join('') + '</div>';
  }
  const next = d => data[add(d.date, 1)] || {};
  const html = [
    groups('Average intake', d => [0, 6].includes(dateOf(d.date).getUTCDay()), d => d.cal, ['Weekend', 'Weekday'], ' kcal'),
    groups('Intake & activity', d => d.minutes > 0, d => d.minutes != null || d.strain != null ? d.cal : null, ['Workout', 'Rest'], ' kcal'),
    groups('Next-morning recovery', d => d.alcohol > 0, d => next(d).recovery, ['Alcohol', 'No alcohol'], '%'),
    groups('Sleep after caffeine', d => d.lastCaffeine > 720, d => next(d).sleep, ['After noon', 'Earlier or none'], ' min'),
    groups('Sleep after late eating', d => d.late, d => next(d).sleep, ['After 11 pm', 'Earlier'], ' min'),
    groups('Late-night eating frequency', d => d.sleep < 420, d => d.sleep == null ? null : d.late ? 100 : 0, ['Under 7 h sleep', '7+ h sleep'], '%')
  ].join('');
  return section('Personal comparisons') + '<div class="card pad">' +
    (html || empty('More complete days needed')) +
    '<p class="sub">Each group needs at least two complete days with readings. Other habits may also explain a difference.</p></div>';
}
function whoopCard(days) {
  const state = insights?.whoop || {};
  const sleep = average(days, 'sleep');
  return section('WHOOP', btn('whoop', (state.enabled ? 'Manage' : 'Connect') + icon('right', 16), 'link')) +
    '<div class="card pad"><div class="metrics">' + metric('Sleep', sleep != null ? duration(Math.round(sleep)) : '—') +
    metric('Recovery', average(days, 'recovery') == null ? '—' : format(average(days, 'recovery'), 0) + '%') +
    metric('Strain', format(average(days, 'strain'))) + '</div>' +
    statLine('Workout time', duration(sum(days, 'minutes'))) +
    (state.enabled ? btn('readings', 'Daily readings ' + icon('right', 16), 'link') :
      '<p class="sub">Allow sleep and recovery to compare evenings with the following morning.</p>') + '</div>';
}
function insightsScreen() {
  const data = series(), logged = data.filter(d => d.cal != null), complete = logged.filter(d => d.complete);
  const report = insights?.reports?.[0] || insights?.current;
  const html = btn('tab', icon('left', 16) + 'Log', 'link back', 'log') + '<div class="page-title"><h1>Insights</h1>' +
    btn('ask', icon('sparkle', 18) + 'Ask Fuel', 'pill highlight') + '</div>' +
    (insightsError ? '<div class="card pad warning">' + esc(insightsError) + btn('reloadInsights', 'Retry', 'link') + '</div>' : '') +
    '<div class="switch period">' + [7, 30, 90, 0].map(p => btn('period', p ? p + ' days' : 'All time', p === period ? 'on' : '', p)).join('') + '</div>';
  if (!insights && loadingInsights) return html + '<div class="opening"><span class="spinner"></span>Reading your journal…</div>';
  return html + '<div class="columns"><div>' +
    btn('report', '<small>' + (report ? dateName(report.start) + ' – ' + dateName(report.end) : 'Every Sunday') + '</small>' +
      '<strong>Weekly review</strong><span>Open report ' + icon('right', 16) + '</span>', 'report') +
    energyCard(data, logged, complete) + weightCard() + whoopCard(data) +
    '</div><div>' + section('Experiments', btn('newTrial', icon('plus', 16) + 'New', 'link')) + trialList() +
    habits(logged, complete) + comparisons(complete) + '</div></div>';
}
function showWhoop() {
  const status = insights?.whoop || {};
  const message = status.enabled ? 'Sleep and recovery connected' : status.connected ? 'Workouts and strain connected' : 'Connect WHOOP';
  openSheet('whoop', 'WHOOP', '<h3>' + message + '</h3>' +
    '<p class="sub">Fuel uses your WAG connection. Workouts sync to WAG. Sleep and recovery are only shown in Fuel. Spreadsheet editors have access to the records.</p>' +
    (status.synced ? '<p>Last sync · ' + esc(new Date(status.synced).toLocaleString()) + '</p>' : '') +
    (status.backfilling ? '<p class="sub">Earlier history imports hourly.</p>' : '') +
    (insightsError ? '<p class="warning">' + esc(insightsError) + '</p>' : '') +
    (status.enabled ? btn('sync', icon('sync') + (syncing ? 'Syncing…' : 'Sync now'), 'primary wide', '', syncing ? 'disabled' : '') : '') +
    btn('connect', status.enabled ? 'Reconnect WHOOP' : 'Allow sleep & recovery', (status.enabled ? 'secondary' : 'primary') + ' wide'));
}
function openReport(id) {
  const reports = insights?.reports || [];
  const r = id === 'current' ? insights?.current : reports.find(item => item.end === id) || reports[0] || insights?.current;
  if (!r) return openSheet('report', 'Weekly review', empty('Your first review is coming', 'Start logging to see a rolling summary. Weekly reports are generated on Sundays.'));
  const label = report => dateName(report.start) + ' – ' + dateName(report.end);
  const archive = reports.filter(item => item.end !== r.end);
  if (insights.current && r.end !== insights.current.end) archive.unshift({ ...insights.current, rolling: true });
  openSheet('report', 'Weekly review', '<div class="report"><small>' + label(r) + '</small><strong>' + format(r.calories) +
    ' kcal</strong><span>' + r.complete + ' complete · ' + r.logged + ' logged days</span></div>' +
    r.sentences.map(line => '<p>' + esc(line) + '</p>').join('') + section('Try an experiment') +
    btn('newTrial', icon('trial', 19) + trialTitle({ metric: r.metric, limit: targets[r.metric] }) + icon('right', 16), 'secondary wide', r.metric) +
    (archive.length ? section('Other periods') + archive.map(item => btn('report', (item.rolling ? 'Last 7 days' : label(item)) +
      icon('right', 17), 'text-row', item.rolling ? 'current' : item.end)).join('') : ''));
}

function trialTitle(trial) {
  const { metric, limit } = trial;
  if (metric === 'protein') return 'At least ' + limit + 'g protein';
  if (['caffeine', 'food'].includes(metric)) return trialNames[metric] + ' ' + clock(limit);
  return trialNames[metric];
}
function metTarget(trial, day) {
  const { metric, limit } = trial;
  if (metric === 'alcohol') return !day.alcohol;
  if (metric === 'snack') return !day.late;
  if (metric === 'protein') return day.protein >= limit;
  if (metric === 'food') return day.last != null && day.last <= limit;
  return !day.lastCaffeine || day.lastCaffeine <= limit;
}
function trialResults(trial) {
  const data = insights?.days || {};
  const now = today();
  function values(offset) {
    const result = [], checks = [];
    for (let i = 0; i < trial.length; i++) {
      const date = add(trial.start, offset + i), d = data[date];
      if (date > now || !d?.complete || d.cal == null) { checks.push(null); continue; }
      const next = data[add(date, 1)] || {};
      checks.push(metTarget(trial, d));
      result.push({ cal: d.cal, protein: d.protein, weight: d.weight, sleep: next.sleep, recovery: next.recovery, hrv: next.hrv });
    }
    return { values: result, checks, met: checks.filter(Boolean).length };
  }
  return { baseline: values(-trial.length), run: values(0), end: add(trial.start, trial.length - 1) };
}
function trialList() {
  const trials = Object.entries(fuel.trials).sort((a, b) => b[1].start.localeCompare(a[1].start));
  if (!trials.length) return btn('newTrial', icon('trial', 24) +
    '<span><b>Try a caffeine cutoff</b><small>Compare sleep and recovery over 14 days</small></span>' + icon('right'), 'card suggestion', 'caffeine');
  return trials.map(([id, trial]) => {
    const { run, end } = trialResults(trial);
    return btn('trial', '<strong>' + trialTitle(trial) + '</strong><div class="progress">' +
      run.checks.map(v => '<i class="' + (v === null ? '' : v ? 'met' : 'missed') + '"></i>').join('') +
      '</div><small>' + (today() > end ? 'Finished' : 'Through ' + dateName(end)) + ' · Met on ' +
      run.met + ' of ' + run.values.length + ' complete days</small>', 'card trial pad', id);
  }).join('');
}
function openTrial(id) {
  const trial = fuel.trials[id], { baseline, run, end } = trialResults(trial);
  const metrics = [['cal', 'Calories', ''], ['protein', 'Protein', 'g'], ['sleep', 'Sleep', ' min'],
    ['recovery', 'Recovery', '%'], ['hrv', 'HRV', ' ms'], ['weight', 'Weight', ' lb']];
  function result(group, field, unit) {
    const list = pointsBetween(group.values, field);
    return list.length ? format(average(list, field)) + unit + '<small>' + list.length + ' days</small>' : '—';
  }
  openSheet('trial', trialTitle(trial), '<p>' + fullDate(trial.start) + ' – ' + fullDate(end) + '</p><p>Target met on ' +
    run.met + ' of ' + run.values.length + ' complete days.</p><table><thead><tr><th>Average</th><th>Prior ' + trial.length +
    ' days</th><th>Experiment</th></tr></thead><tbody>' + metrics.map(([field, name, unit]) =>
      '<tr><td>' + name + '</td><td>' + result(baseline, field, unit) + '</td><td>' + result(run, field, unit) + '</td></tr>').join('') +
    '</tbody></table><p class="sub">Uses complete days and available readings. Sleep, HRV and recovery are from the following morning.</p>' +
    btn('removeTrial', 'Remove experiment', 'secondary wide danger', id));
}
function newTrial(metric = 'caffeine', preset) {
  if (!Object.hasOwn(trialNames, metric)) metric = 'caffeine';
  const options = Object.entries(trialNames).map(([key, value]) =>
    '<option value="' + key + '"' + (key === metric ? ' selected' : '') + '>' + value + '</option>').join('');
  openSheet('newTrial', 'New experiment', '<label for="metric">Habit</label><select id="metric">' + options + '</select><div id="limit"></div>' +
    '<label for="length">Starting today</label><select id="length">' + [7, 14, 21, 28].map(n => '<option value="' + n + '"' +
      (n === 14 ? ' selected' : '') + '>' + n + ' days</option>').join('') + '</select><p class="sub">Mark your days complete to compare intake, weight and WHOOP readings with the prior period.</p>' +
    btn('startTrial', 'Start experiment', 'primary wide'));
  function setLimit() {
    const name = $('#metric').value;
    $('#limit').innerHTML = name === 'protein' ? '<label for="threshold">Grams per day</label><input type="number" id="threshold" min="1" max="500" value="90">' :
      ['food', 'caffeine'].includes(name) ? '<label for="threshold">Cutoff</label><input type="time" id="threshold" min="04:00" value="' +
      (name === 'food' ? '20:00' : '12:00') + '">' : '';
  }
  setLimit(); $('#metric').onchange = setLimit;
  if (preset?.metric === metric) {
    $('#length').value = preset.length;
    const field = $('#threshold');
    if (field && Number.isInteger(preset.limit)) {
      field.valueAsNumber = field.type === 'time' ? preset.limit * 60000 : preset.limit;
    }
  }
}
function showWeight(id) {
  const day = id || today();
  openSheet('weight', 'Weigh in', '<label for="pounds">Weight in pounds</label><input type="number" id="pounds" min="1" max="1999" step="0.1" inputmode="decimal" value="' +
    (fuel.weight[day] || '') + '" placeholder="lb">' +
    (insights?.whoop?.weight ? btn('useWeight', 'Use WHOOP profile · ' + format(insights.whoop.weight) + ' lb', 'link') : '') +
    '<label for="weightDate">Date</label><input type="date" id="weightDate" value="' + day + '" max="' + today() + '">' +
    btn('saveWeight', 'Save weight', 'primary wide') + (fuel.weight[day] ? btn('deleteWeight', 'Delete weigh-in', 'secondary wide danger', day) : ''));
  $('#weightDate').onchange = event => { if (event.target.value && event.target.value <= today()) showWeight(event.target.value); };
}
function showDays(type) {
  const readings = type === 'readings', times = type === 'windows';
  const days = series().reverse().filter(d => readings ? d.sleep != null || d.strain != null || d.minutes :
    times ? d.first != null : d.cal != null || d.burn != null);
  openSheet('days', readings ? 'WHOOP readings' : times ? 'Eating times' : 'Daily energy', days.length ?
    days.map(d => {
      let values = times ? clock(d.first) + ' – ' + clock(d.last) : format(d.cal) + ' in · ' + format(d.burn) + ' burned';
      if (readings) values = duration(d.sleep) + ' sleep · ' + format(d.recovery) + '% recovery';
      return btn('dayDetail', '<span><b>' + fullDate(d.date) + '</b><small>' + values + '</small></span>' + icon('right'), 'text-row', d.date);
    }).join('') : empty('No readings in this period'));
}
function showDayDetail(date) {
  const d = insights.days[date];
  const fields = [['cal', 'Intake', ' kcal'], ['burn', 'WHOOP estimate', ' kcal'], ['strain', 'Strain', ''],
    ['minutes', 'Workouts', ' min'], ['recovery', 'Recovery', '%'], ['sleep', 'Sleep', ' min'],
    ['deep', 'Deep sleep', ' min'], ['rem', 'REM sleep', ' min'], ['sleepScore', 'Sleep performance', '%'],
    ['efficiency', 'Sleep efficiency', '%'], ['hrv', 'Heart rate variability', ' ms'], ['rhr', 'Resting heart rate', ' bpm'],
    ['avgHr', 'Average heart rate', ' bpm'], ['maxHr', 'Maximum heart rate', ' bpm'], ['breaths', 'Respiratory rate', ' /min'],
    ['skin', 'Skin temperature', ' °C'], ['oxygen', 'Blood oxygen', '%']];
  openSheet('detail', fullDate(date), fields.filter(([key]) => d[key] != null).map(([key, label, unit]) =>
    statLine(label, format(d[key]) + unit)).join('') + (d.activities?.length ? '<p>' + esc(d.activities.join(', ')) + '</p>' : '') +
    btn('openDay', 'See this day’s meals', 'primary wide', date) +
    btn('openDay', 'See the previous evening', 'secondary wide', add(date, -1)));
}

let questionDraft = '';
function showAsk() {
  const prompts = ['Do I eat more on workout days?', 'How do drinks relate to my sleep?', 'What changed last week?'];
  openSheet('ask', 'Ask Fuel', '<p class="sub">Your question and journal summaries, including available WHOOP readings, go to Claude.</p>' +
    (!askHistory.length ? prompts.map(q => btn('prompt', q + icon('right', 15), 'text-row', q)).join('') : '') +
    conversation(askHistory) + (asking ? '<span class="spinner"></span>' : '') +
    (askHistory.at(-1)?.trial ? btn('proposal', icon('trial') + 'Review experiment', 'secondary wide') : '') +
    '<form id="askForm"><textarea rows="3" id="askText" placeholder="Ask about your habits…" aria-label="Your question" maxlength="1500" required>' +
    esc(questionDraft) + '</textarea><button type="submit" class="primary wide"' + (asking ? ' disabled' : '') + '>Ask Fuel ' + icon('sparkle') +
    '</button></form>' + (askHistory.length ? btn('clearAsk', 'Clear conversation', 'link') : ''));
  $('#askText').oninput = e => { questionDraft = e.target.value; };
  sheet.scrollTop = sheet.scrollHeight;
}
async function askFuel() {
  const text = $('#askText').value.trim();
  if (!text || asking) return;
  asking = true;
  questionDraft = '';
  askHistory.push({ user: text });
  showAsk();
  try {
    const response = await api('fuelAsk', { history: askHistory.slice(-7, -1), text });
    askHistory.at(-1).assistant = response.answer;
    askHistory.at(-1).trial = response.trial;
    askHistory = askHistory.slice(-50);
    cache({ askHistory });
  } catch (err) {
    if (key) { askHistory.pop(); questionDraft = text; }
    asking = false;
    if (panel === 'ask') showAsk();
    return notice(err.message);
  }
  asking = false;
  if (panel === 'ask') showAsk();
}
Object.assign(actions, {
  ask: showAsk,
  prompt(q) { $('#askText').value = q; return askFuel(); },
  clearAsk() { if (!asking) { askHistory = []; cache({ askHistory }); showAsk(); } },
  period(id) { period = +id; render(); },
  energy(id) { chartMode = id; render(); },
  readings: () => showDays('readings'), daily: () => showDays('daily'), windows: () => showDays('windows'),
  dayDetail: showDayDetail,
  openDay(id) { selected = id; calendarMonth = id.slice(0, 7) + '-01'; showMonth = true; navigate('history'); },
  whoop() { showWhoop(); if (!insights) loadInsights(); },
  reloadInsights: () => loadInsights(),
  sync() { if (!syncing) return loadInsights(true); },
  async connect() {
    const result = await api('fuelConnect');
    const target = new URL(result.url);
    if (target.origin !== 'https://api.prod.whoop.com') throw new Error('Check your WHOOP connection.');
    openSheet('whoopLink', 'Connect WHOOP', '<p>Authorize WHOOP, then return here to sync.</p>' +
      '<a class="primary wide" href="' + esc(target.href) + '" target="_blank" rel="noopener noreferrer">Continue to WHOOP</a>' +
      btn('connected', 'I’ve connected', 'secondary wide'));
  },
  connected() { navigate('insights'); },
  report: openReport,
  trial: openTrial, newTrial: metric => newTrial(metric),
  proposal() {
    const preset = askHistory.at(-1)?.trial;
    if (preset) newTrial(preset.metric, preset);
  },
  startTrial() {
    const metric = $('#metric').value;
    const field = $('#threshold');
    if (field && (!field.value || !field.reportValidity())) return;
    let limit = targets[metric];
    if (field?.type === 'time') limit = Math.round(field.valueAsNumber / 60000);
    if (field?.type === 'number') limit = field.valueAsNumber;
    return change({ kind: 'trial', id: newId(), day: today(), length: Number($('#length').value), metric, limit });
  },
  removeTrial(id) { if (confirm('Remove this experiment?')) return change({ kind: 'trial', day: today(), id, value: null }); },
  weight: showWeight,
  weights() {
    openSheet('weights', 'Weigh-ins', weightSeries('0001-01-01').reverse().map(d =>
      btn('weight', '<span>' + fullDate(d.date) + '<small>7-day average · ' + format(d.rolling) + ' lb</small></span>' + format(d.weight) + ' lb',
        'text-row', d.date)).join(''));
  },
  useWeight() { $('#pounds').value = insights.whoop.weight; },
  saveWeight() {
    if (!$('#pounds').value || !$('#pounds').reportValidity()) return notice('Enter your weight.');
    return change({ kind: 'weight', day: $('#weightDate').value, value: $('#pounds').valueAsNumber });
  },
  deleteWeight(day) { if (confirm('Delete this weigh-in?')) return change({ kind: 'weight', day, value: null }); }
});
