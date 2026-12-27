'use strict';

// Daily log, weekly coaching and target settings.
let logDay = '', planResult = null, planning = false, planDraft = '';

// Only today's active plan has a known target. Match Plan's baseline rule
// for tracking and history without using later days or filling gaps with zero.
function logBenchmark(day) {
  if (day === today() && hasTargets() && !fuel.targets.tracking) {
    return { ...fuel.targets, planned: true };
  }
  const logged = Array.from({ length: 7 }, (_, i) => add(day, -i - 1))
    .filter(date => fuel.days[date]?.cal != null);
  const finished = logged.filter(date => fuel.complete?.[date]);
  const dates = finished.length ? finished : logged;
  const values = dates.map(date => fuel.days[date]);
  const avg = field => Math.round(average(values, field) || 0);
  return { dates, complete: !!finished.length, calories: avg('cal'),
    protein: avg('protein'), carbs: avg('carbs'), fat: avg('fat') };
}
function ring(label, grams, reference, color) {
  const value = Math.max(0, Math.round(grams || 0));
  const pct = reference > 0 ? Math.min(100, value * 100 / reference) : 0;
  const caption = reference > 0 ? ' / ' + format(reference, 0) + ' g' : 'grams';
  return '<div class="ring"><div class="dial"><svg viewBox="0 0 80 80" aria-hidden="true">' +
    '<circle cx="40" cy="40" r="34" class="track"/>' +
    (pct ? '<circle cx="40" cy="40" r="34" pathLength="100" stroke="' + color +
      '" stroke-dasharray="' + pct.toFixed(2) + ' 100"/>' : '') + '</svg>' +
    '<div class="ring-copy"><b>' + format(value, 0) + '</b><small>' + caption +
    '</small></div></div><span>' + label + '</span></div>';
}
function hasTargets() { return !!fuel?.targets?.calories; }
function calorieMeter(consumed, ref, day) {
  const kcal = Math.max(0, Math.round(consumed || 0));
  const goal = ref.calories;
  const number = '<b>' + format(kcal) + '</b>';
  if (!goal) {
    const setup = day === today() && !fuel.targets?.tracking;
    return '<div class="spread energy-total"><span>' + number + ' kcal</span>' +
      (setup ? btn('profile', 'Set targets ' + icon('right', 14), 'link') : '') + '</div>' +
      '<small>No previous intake to compare in the prior seven days.</small>';
  }
  const gap = goal - kcal;
  const pct = Math.round(100 * kcal / goal);
  const status = gap === 0 ? (ref.planned ? 'Target reached' : 'At average') :
    format(Math.abs(gap)) + ' kcal ' + (ref.planned ? (gap > 0 ? 'left' : 'over') : (gap > 0 ? 'below' : 'above'));
  const label = ref.planned ? 'Daily target' : ref.dates.length === 1 ? dateName(ref.dates[0]) + ' intake' : 'Prior average';
  const fill = Math.min(100, kcal * 100 / goal);
  return btn('breakdown',
    '<span class="gauge"><svg viewBox="0 0 200 110" aria-hidden="true">' +
      '<path d="M10 100 A90 90 0 0 1 190 100"/>' +
      (fill ? '<path class="' + (gap < 0 ? 'over' : 'filled') +
        '" d="M10 100 A90 90 0 0 1 190 100" pathLength="100" stroke-dasharray="' + fill + ' 100"/>' : '') +
      '</svg><span class="energy-total">' + number + 'of ' + format(goal) + ' kcal</span></span>' +
    '<strong>' + format(pct) + '%</strong>' +
    '<span class="spread"><span>' + status + '</span><span class="energy-source">' + label + icon('right', 14) + '</span></span>',
    'energy-meter', day);
}
function ringsCard(day) {
  const d = fuel.days[day] || {}, ref = logBenchmark(day);
  return '<div class="card log-summary" id="dayRings">' + calorieMeter(d.cal, ref, day) +
    '<div class="rings">' + ring('Protein', d.protein, ref.protein, '#ff913e') +
    ring('Carbs', d.carbs, ref.carbs, '#ffc28d') + ring('Fat', d.fat, ref.fat, '#a7bada') +
    '</div></div>';
}
function showAverage(ref) {
  const n = ref.dates.length;
  openSheet('breakdown', 'Your benchmark',
    '<p>Fuel compares calories and macros with ' + n + (ref.complete ? ' complete' : ' logged') +
    (n === 1 ? ' day' : ' days') + ' from the prior seven days.' +
    (ref.complete ? ' Only days marked complete count.' : ' These averages may include partial days.') + '</p>' +
    statLine('Calories', format(ref.calories) + ' kcal') + statLine('Protein', format(ref.protein) + ' g') +
    statLine('Carbs', format(ref.carbs) + ' g') + statLine('Fat', format(ref.fat) + ' g') +
    section('Days included') + ref.dates.map(date => statLine(fullDate(date), format(fuel.days[date].cal, 0) + ' kcal')).join(''));
}
function weekDrinks(day) {
  const sunday = add(day, -dateOf(day).getUTCDay());
  let total = 0;
  for (let i = 0; i < 7; i++) total += fuel.days[add(sunday, i)]?.alcohol || 0;
  return total;
}
function chips(day) {
  const d = fuel.days[day] || {}, current = day === today() && !fuel.targets?.tracking;
  const a = current ? fuel.coaching?.active : null, goal = current ? fuel.profile?.drinks_week : null;
  const sugar = field => d[field] == null ? '—' : format(d[field]) + ' g' + (d[field + 'Partial'] ? '+' : '');
  const cap = (limit, unit, alt) => limit != null ? 'Goal ≤ ' + format(limit) + unit : alt;
  return '<div class="today-stats">' +
    metric('Caffeine', format(d.caffeine || 0, 0) + ' mg', cap(a?.caffeine, ' mg', d.lastCaffeine ? 'last ' + clock(d.lastCaffeine) : 'logged')) +
    metric('Weekly drinks', format(weekDrinks(day)) + (goal != null ? ' / ' + format(goal) : ''), 'standard · Sun–Sat') +
    metric('Added sugar', sugar('addedSugar'), cap(a?.addedSugar, ' g', 'Total ' + sugar('sugar'))) + '</div>' +
    '<div class="spread sub"><small>' + (a?.addedSugar != null ? 'Total sugar ' + sugar('sugar') + ' · ' : '') +
    (d.addedSugarPartial || d.sugarPartial ? '+ partial · — unknown' : 'Includes estimated nutrition') + '</small>' +
    (current && hasTargets() ? btn('ideas', 'Meal ideas ' + icon('sparkle', 16), 'link') : '') + '</div>';
}
// Keep the date strip in place when stepping through a week.
function logDates(now) {
  const age = Math.round((dateOf(now) - dateOf(logDay)) / 86400000);
  const end = add(now, -7 * Math.floor(age / 7));
  return '<div class="date-strip" role="group" aria-label="Select a day">' +
    Array.from({ length: 7 }, (_, i) => {
      const date = add(end, i - 6);
      return btn('selectLogDate', '<small>' + dateName(date, {weekday:'short'}) +
        '</small><b>' + Number(date.slice(-2)) + '</b>', fuel.days[date] ? 'logged' : '', date,
        'aria-label="' + fullDate(date) + (fuel.days[date] ? ', meals logged' : '') +
        '" aria-pressed="' + (date === logDay) + '"');
    }).join('') + '</div>';
}
function logScreen() {
  const now = today();
  logDay = logDay && logDay <= now ? logDay : now;
  const list = fuel.entries.filter(e => e.day === logDay);
  const heading = logDay === now ? 'Today' : dateName(logDay);
  return '<div class="page-title log-title"><h1>' + heading + '</h1><div class="day-switch">' +
    tool('logDay', 'left', 'Previous day', '-1') +
    btn('logDay', icon('right'), 'tool', '1', 'aria-label="Next day" ' + (logDay >= now ? 'disabled' : '')) +
    btn('tab', icon('insights', 18) + 'Insights', 'pill', 'insights') + '</div></div>' +
    '<div class="columns log-layout"><div>' + logDates(now) +
    ringsCard(logDay) + chips(logDay) + '</div><div>' +
    section('Meals', list.length ? '<span class="sub">' + list.length + (list.length === 1 ? ' entry' : ' entries') + '</span>' : '') +
    timeline(list) + (list.length ? checkout(logDay) : '') +
    (logDay !== now ? btn('past', icon('plus') + 'Add to ' + dateName(logDay), 'secondary wide', logDay) : '') + '</div></div>';
}

function idea(it) {
  return '<div class="idea"><div class="spread"><b>' + esc(it.name) + '</b><b>' + format(it.calories) + ' <small>kcal</small></b></div>' +
    '<p class="sub">' + (it.usual ? '<span class="mint">Your usual</span> · ' : '') + esc(it.why) + '</p>' +
    '<div class="spread"><div class="macros">' + macro('P', it.protein_g, 'ruby') + macro('C', it.carbs_g, 'gold') + macro('F', it.fat_g, 'mint') +
    '</div>' + btn('logIdea', icon('plus', 16) + 'I ate this', 'link', it.name) + '</div></div>';
}
function openIdeas() {
  openSheet('ideas', 'Meal ideas', section('What to eat', planResult ? btn('suggest', icon('sync', 16) + 'Refresh', 'link') : '') +
    (planning ? '<div class="opening small"><span class="spinner"></span>Planning…</div>' :
      planResult ? '<div class="card pad"><p>' + esc(planResult.answer) + '</p>' + planResult.ideas.map(idea).join('') + '</div>' :
      btn('suggest', icon('sparkle', 20) + 'Suggest what to eat', 'primary wide')) +
    '<form id="planForm" class="card compose"><div class="note-wrap"><textarea rows="2" id="planText" maxlength="600" ' +
    'aria-label="Ask about today" placeholder="What if I get a burrito for dinner?">' + esc(planDraft) + '</textarea>' +
    '<div class="spread">' + tool('speak', 'mic', 'Dictate a question', 'plan') +
    '<button type="submit" class="submit"' + (planning ? ' disabled' : '') + '>Ask ' + icon('arrow', 16) + '</button></div></div></form>' +
    '<p class="sub">Your targets, today’s meals and saved foods go to Claude.</p>');
}
async function suggest(text = '') {
  if (planning) return;
  planning = true;
  if (panel === 'ideas') openIdeas();
  let failure;
  try {
    const result = await api('fuelPlan', { text });
    planResult = { answer: result.answer, ideas: result.ideas || [], question: text };
    planDraft = '';
  } catch (err) {
    failure = err.message;
  } finally {
    planning = false;
    if (panel === 'ideas') openIdeas();
    if (failure) notice(failure);
  }
}

function openProfile() {
  const p = fuel.profile || {}, t = fuel.targets || {};
  const heightNote = t.heightIn && !p.height_in ? 'From WHOOP · ' + format(t.heightIn) + ' in' : 'Inches, e.g. 70 for 5′10″';
  const summary = t.calories ? '<div class="report"><small>Daily target</small><strong>' + format(t.calories) + ' kcal</strong><span>' +
    format(t.protein) + 'g protein · ' + format(t.carbs) + 'g carbs · ' + format(t.fat) + 'g fat</span></div>' +
    '<p class="sub">Maintenance ' + format(t.maintenance) + ' kcal from ' + (t.source === 'whoop' ? 'your WHOOP burn over the last ' + t.whoopDays + ' days' :
      'your height, weight, age and sex (until WHOOP has three recent days)') + (t.adjust ? ', calibrated ' + (t.adjust > 0 ? '+' : '') + t.adjust : '') + '.' +
    (t.toGo ? ' ' + format(t.toGo) + ' lb to your goal' + (t.weeks ? ', about ' + t.weeks + ' weeks at this deficit.' : '. Add a deficit to see a timeline.') : '') + '</p>' :
    '<p class="sub">Add what’s missing below. Once WHOOP has a few days of burn, targets follow it.</p>';
  openSheet('profile', 'Your targets', summary +
    '<label for="deficit">Daily deficit · <b id="deficitValue">' + format(p.deficit || 0) + ' kcal</b></label>' +
    '<input type="range" id="deficit" min="0" max="500" step="25" value="' + (p.deficit || 0) + '">' +
    '<small>Zero means maintenance. Manual targets override the current weekly macro and alcohol goals.</small>' +
    '<label>Macro split · <span id="splitSum">' + (p.protein_pct + p.carbs_pct + p.fat_pct) + '%</span></label><div class="split">' +
    [['protein_pct', 'Protein'], ['carbs_pct', 'Carbs'], ['fat_pct', 'Fat']].map(([k, name]) =>
      '<span><input type="number" id="' + k + '" min="5" max="70" step="1" inputmode="numeric" value="' + p[k] + '"><small>' + name + ' %</small></span>').join('') +
    '</div><label for="goal_lb">Goal weight</label><input type="number" id="goal_lb" min="60" max="600" step="0.5" inputmode="decimal" placeholder="lb" value="' + (p.goal_lb ?? '') + '">' +
    (t.weight ? '<small>Current ' + format(t.weight.lb) + ' lb · ' + (t.weight.source === 'whoop' ? 'WHOOP profile' : 'weigh-in ' + dateName(t.weight.day)) + '</small>' : '') +
    '<label for="drinks_week">Alcoholic drinks per week (goal)</label><input type="number" id="drinks_week" min="0" max="50" step="1" inputmode="numeric" placeholder="No goal" value="' + (p.drinks_week ?? '') + '">' +
    '<label for="sex">Sex</label><select id="sex"><option value=""' + (!p.sex ? ' selected' : '') + '>Choose</option><option value="male"' +
    (p.sex === 'male' ? ' selected' : '') + '>Male</option><option value="female"' + (p.sex === 'female' ? ' selected' : '') + '>Female</option></select>' +
    '<label for="birth">Birthday</label><input type="date" id="birth" value="' + esc(p.birth) + '" max="' + today() + '">' +
    '<label for="height_in">Height</label><input type="number" id="height_in" min="48" max="96" step="0.5" inputmode="decimal" placeholder="' +
    (t.heightIn ? format(t.heightIn) : 'in') + '" value="' + (p.height_in ?? '') + '"><small>' + heightNote + '</small>' +
    btn('saveProfile', 'Save targets', 'primary wide') +
    (p.adjust ? btn('calibrate', 'Reset calibration (' + (p.adjust > 0 ? '+' : '') + p.adjust + ' kcal)', 'secondary wide', 'reset') : '') +
    btn('weight', icon('plus', 16) + 'Weigh in', 'secondary wide'));
  $('#deficit').oninput = e => { $('#deficitValue').textContent = format(e.target.valueAsNumber) + ' kcal'; };
  const total = () => { $('#splitSum').textContent = ['protein_pct', 'carbs_pct', 'fat_pct'].reduce((n, k) => n + (Number($('#' + k).value) || 0), 0) + '%'; };
  ['protein_pct', 'carbs_pct', 'fat_pct'].forEach(k => { $('#' + k).oninput = total; });
}

// Swipe the rings to move between days.
let swipeStart = null;
document.addEventListener('touchstart', e => {
  swipeStart = e.target.closest('#dayRings') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!swipeStart || view !== 'log') return;
  const dx = e.changedTouches[0].clientX - swipeStart.x, dy = e.changedTouches[0].clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
  actions.logDay(dx > 0 ? '-1' : '1');
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'planForm') return;
  e.preventDefault();
  const text = $('#planText').value.trim();
  if (text) suggest(text);
});
document.addEventListener('input', e => { if (e.target.id === 'planText') planDraft = e.target.value; });

Object.assign(actions, {
  profile: openProfile, ideas: openIdeas,
  breakdown(day) {
    const ref = logBenchmark(day || today());
    if (!ref.planned) return showAverage(ref);
    const t = fuel.targets;
    openSheet('breakdown', 'Today’s calories',
      '<div class="report"><small>Daily target</small><strong>' + format(t.calories) + ' kcal</strong><span>Estimated, updated daily</span></div>' +
      statLine(t.source === 'whoop' ? 'WHOOP · ' + t.whoopDays + ' of 14 prior days' : 'Profile estimate', format(t.base ?? t.maintenance - t.adjust)) +
      (t.adjust ? statLine('Calibration', format(t.adjust)) : '') + statLine('Maintenance', format(t.maintenance)) +
      statLine('Agreed deficit', '−' + format(t.deficit)) + statLine('Target', format(t.calories)) +
      (t.calories > t.maintenance - t.deficit ? '<small>Lower limit applied.</small>' : '') +
      '<p class="sub">WHOOP includes rest and activity. We average available readings from the previous 14 days, excluding today. With fewer than three readings we use your profile. Workouts are counted once.</p>' +
      btn('profile', 'Edit targets', 'secondary wide'));
  },
  selectLogDate(date) {
    if (date <= today()) { logDay = date; render(); }
  },
  logDay(step) {
    const next = add(logDay || today(), +step);
    if (next > today()) return;
    logDay = next;
    render();
  },
  suggest: () => suggest(),
  logIdea(name) {
    return enqueue({ action: 'fuelLog', text: 'I had the suggested ' + name + '.', about: '' }, 'idea').then(() => {
      planResult = null;
      navigate('capture');
    });
  },
  calibrate(value) {
    const adjust = value === 'reset' ? 0 : (fuel.profile.adjust || 0) + Number(value);
    return change({ kind: 'profile', value: { adjust } });
  },
  saveProfile() {
    const number = id => $('#' + id).value === '' ? null : Number($('#' + id).value);
    const value = { deficit: $('#deficit').valueAsNumber, protein_pct: number('protein_pct'), carbs_pct: number('carbs_pct'),
      fat_pct: number('fat_pct'), goal_lb: number('goal_lb'), drinks_week: number('drinks_week'),
      sex: $('#sex').value, birth: $('#birth').value, height_in: number('height_in') };
    if (value.protein_pct + value.carbs_pct + value.fat_pct !== 100) return notice('Macro percentages must add up to 100.');
    planResult = null;
    return change({ kind: 'profile', value });
  }
});

// The strategy and each week have separate server-backed conversations.
const weekLabel = day => dateName(day) + ' – ' + dateName(add(day, 6));
function habitRows(a) {
  if (!a) return '';
  if (a.tracking) return '<p class="mint">Tracking only · no daily targets</p>';
  const values = [
    ['Daily deficit', a.deficit, ' kcal'], ['Protein', a.protein, ' g/day'],
    ['Caffeine', a.caffeine, ' mg/day'], ['Added sugar', a.addedSugar, ' g/day'],
    ['Standard drinks', a.drinks_week, ' /week']
  ];
  return '<div class="habit-rows">' + values.map(([label, value, suffix]) =>
    statLine(label, value == null ? 'Track' : format(value) + suffix)).join('') + '</div>';
}
function coachPreview(a) {
  if (!a) return '';
  return '<div class="coach-copy"><h3>' + esc(a.title) + '</h3>' +
    (a.win ? '<p class="mint">' + esc(a.win) + '</p>' : '') +
    '<p>' + esc(a.focus) + '</p>' + habitRows(a) +
    '<p class="rules">' + esc(a.rules) + '</p>' +
    (a.tip ? '<p class="coach-tip">' + esc(a.tip) + '</p>' : '') + '</div>';
}
function planScreen() {
  const c = fuel.coaching;
  const header = '<div class="page-title"><h1>Plan</h1>' + btn('coach', icon('target', 18) + 'My Plan', 'pill', 'master') + '</div>';
  if (!c) return header + empty('Connect to load your plan', 'Your saved meals are still available.');
  const {week, cards, evidence} = c;
  const card = cards[week] || {}, a = card.draft || card.approved;
  const status = card.draft ? 'Review proposal' : card.approved ? 'View plan & chat' : 'Start check-in';
  const baseline = evidence.baseline, prior = Object.keys(cards).filter(k => k < week && /^\d{4}-\d\d-\d\d$/.test(k)).sort().reverse();
  const result = '<div class="week-card card">' +
    btn('coach', '<small>This week · ' + weekLabel(week) + '</small><strong>' +
      esc(a?.title || (cards.master?.approved ? 'Your weekly check-in' : 'Start where you are')) + '</strong><span>' +
      status + icon('right', 17) + '</span>', 'report', week) +
    '<div class="pad">' + (a ? '<div class="eyebrow">' + (card.draft ? 'Proposed · awaiting approval' : 'Approved') +
      '</div><p>' + esc(a.focus) + '</p>' + habitRows(a) :
      '<p>' + (cards.master?.approved ? 'Review your last week and choose a small next step.' :
        'Choose your pace in My Plan. Your Sunday check-in will use that strategy and your recent log.') + '</p>' +
      btn('coach', cards.master?.approved ? 'Open this week' : 'Build my strategy', 'primary wide', cards.master?.approved ? week : 'master')) +
    '</div></div>';
  const w = evidence.weightFirst7, last = evidence.weightLast7;
  const sampleDays = baseline.complete || baseline.logged;
  return header + '<div class="columns"><div>' + result +
    c.inbox.map(x => btn('opieReview', icon('sparkle') + '<span>From Opie<small>' + esc(x.text) + '</small></span>' + icon('right'), 'card suggestion wide', x.id)).join('') +
    '</div><div>' + section('Your baseline', '<small>Prior 7 days</small>') +
    '<div class="card pad baseline">' + (baseline.logged ?
      '<div class="metrics">' + metric('Calories', format(baseline.cal, 0), 'kcal/day') + metric('Protein', format(baseline.protein) + ' g', 'per day') +
      metric('Weekly drinks', format(baseline.standardDrinks), 'std. drinks') + '</div>' +
      '<p class="sub">Daily averages use ' + (baseline.complete ? baseline.complete + ' complete' : baseline.logged + ' logged') +
      (sampleDays === 1 ? ' day.' : ' days.') + ' Drinks include all logged days.</p>' +
      statLine('Caffeine', format(baseline.caffeine) + ' mg/day') +
      statLine('Added sugar', baseline.addedSugar == null ? 'Unknown' : format(baseline.addedSugar) + ' g/day') :
      '<p>Log a day to establish a starting point. Mark complete days in Log for better comparisons.</p>') +
    '</div>' + section('Weight trend', btn('weight', 'Weigh in ' + icon('plus', 16), 'link')) +
    '<div class="card pad">' + (w != null && last != null ? statLine('First vs. last week', (last > w ? '+' : '') + format(last - w) + ' lb') :
      '<p class="sub">Add weigh-ins in the first and last seven days of a 28-day window to see the trend.</p>') +
    (fuel.targets?.weight ? statLine('Latest', format(fuel.targets.weight.lb) + ' lb') : '') + '</div>' +
    (prior.length ? section('Earlier weeks') + prior.map(k => btn('coach', '<span><b>' + weekLabel(k) +
      '</b><small>' + esc(cards[k].approved?.title || cards[k].draft?.title || 'Conversation') + '</small></span>' +
      icon('right'), 'card suggestion wide', k)).join('') : '') +
    btn('opieHelp', 'Using Fuel with Opie ' + icon('right', 16), 'link wide') +
    btn('profile', 'Profile & base targets ' + icon('right', 16), 'link wide') + '</div></div>';
}

let coaching = false;
function coachSheet(id, inbox) {
  const c = fuel.coaching;
  if (!c) return notice('Connect to refresh your plan.');
  const master = id === 'master', current = master || id === c.week;
  const card = c.cards[id] || {}, draftPlan = card.draft, approved = card.approved;
  const history = conversation(card.chat || []);
  const proposal = draftPlan ? '<div class="card pad proposal"><div class="eyebrow">' +
    (current ? 'Proposed changes' : 'Unapproved draft') + '</div>' + coachPreview(draftPlan) +
    (current ? '<p class="sub">' + (master ? 'Guides future check-ins. Weekly targets still need approval.' :
      draftPlan.temporary ? 'Only through ' + dateName(add(id, 6)) + '. Previous goals resume Sunday.' : 'These goals carry forward until you approve a change.') + '</p>' +
    (master ? '<label class="auto-week"><input id="autoWeek" type="checkbox" ' + (approved?.automatic === false ? '' : 'checked') +
      '> Draft my Sunday check-in automatically</label>' : '') +
    btn('coachApprove', master ? 'Approve strategy' : 'Approve this week', 'primary wide', id) +
    btn('coachDiscard', 'Discard proposal', 'link wide', id) : '') + '</div>' : '';
  openSheet('coach', master ? 'My Plan' : weekLabel(id),
    (approved ? (draftPlan ? '<details><summary>Current plan</summary>' : '<small class="mint">Approved</small>') +
      coachPreview(approved) + (draftPlan ? '</details>' : '') : '') +
    (!approved && !draftPlan ? '<p>' + (master ?
      'Set a direction for each habit. Tell Fuel what to prioritize, how quickly to move, and when to pause.' :
      'Look back at your week, then decide what feels manageable. Only approved changes affect Log.') + '</p>' : '') +
    (approved && master && !draftPlan ? '<small>Sunday drafts ' + (approved.automatic ? 'on' : 'off') + '</small>' + btn('coach', 'This week’s check-in ' + icon('right'), 'secondary wide', c.week) : '') +
    (card.evidence?.logged ? '<details class="plan-evidence"><summary>What Fuel used</summary>' +
      '<small>' + dateName(card.evidence.start) + ' – ' + dateName(card.evidence.end) + ' · ' + card.evidence.complete + ' complete / ' + card.evidence.logged + ' logged days</small>' +
      statLine('Calories / day', format(card.evidence.cal, 0)) +
      statLine('Protein / day', format(card.evidence.protein) + ' g') +
      statLine('Caffeine / day', format(card.evidence.caffeine) + ' mg') +
      statLine('Added sugar / day', format(card.evidence.addedSugar) + ' g') +
      statLine('Standard drinks logged', format(card.evidence.standardDrinks)) +
      '<small>Averages use complete days if available. Unknown sugar values are excluded.</small></details>' : '') +
    (history ? '<div class="coach-chat">' + history + '</div>' : '') + proposal +
    (current ? '<label for="coachText">' + (master ? 'Discuss your strategy' : 'Talk about this week') + '</label>' +
      '<textarea id="coachText" maxlength="1200" rows="3" placeholder="' +
      (master ? 'Ease up on caffeine changes. Keep alcohol steady for two weeks…' : 'I’m traveling. Just track this week…') + '">' + esc(inbox?.text) + '</textarea>' +
      btn('coachSend', icon('sparkle', 17) + (approved || draftPlan ? 'Send' : master ? 'Draft my strategy' : 'Draft this week'), 'primary wide', id) +
      (approved || draftPlan ? btn('coachDraft', 'Request a fresh proposal', 'link wide', id) : '') +
      '<small>Fuel shares your recent nutrition summaries, weight trend, targets and this conversation with Claude. Suggestions are estimates.</small>' : ''));
  sheet.dataset.revision = card.revision || '';
  sheet.dataset.coach = id;
  sheet.dataset.inbox = inbox?.id || '';
  if ((history && !approved && !draftPlan) || inbox) sheet.scrollTop = sheet.scrollHeight;
  else if (draftPlan) sheet.querySelector('.proposal').scrollIntoView({block: 'start'});
}
async function coachRequest(id, op) {
  if (coaching || changing || sendingId) return notice('Finish syncing first.');
  const input = $('#coachText'), text = input.value.trim(), revision = sheet.dataset.revision;
  const thread = fuel.coaching.cards[id] || {};
  if (op === 'chat' && !thread.approved && !thread.draft) op = 'draft';
  if (op === 'chat' && !text) return notice('Enter a message first.');
  const owner = key;
  coaching = true;
  const request = { id, revision, op, automatic: !!$('#autoWeek')?.checked };
  if (op === 'chat' || op === 'draft') {
    request.text = text;
    if (text) request.inbox = sheet.dataset.inbox;
  }
  input.disabled = true;
  notice(op === 'chat' || op === 'draft' ? 'Reviewing your log…' : 'Saving…');
  try {
    const result = await api('fuelCoach', request);
    if (key !== owner) return;
    // Merge plan fields without replacing meals synced during a longer AI call.
    fuel.coaching = result.fuel.coaching;
    if (op === 'approve') {
      planResult = null;
      fuel.profile = result.fuel.profile;
      fuel.targets = result.fuel.targets;
      fuel.left = result.fuel.left;
    }
    if (!sendingId && !changing) generation++;
    cache({fuel});
    render();
    if (panel === 'coach' && $('#coachText') === input) {
      coachSheet(id);
      if (op === 'chat' && !fuel.coaching.cards[id]?.draft) sheet.scrollTop = sheet.scrollHeight;
    }
  } finally { coaching = false; input.disabled = false; }
}
Object.assign(actions, {
  coach: id => coachSheet(id),
  opieHelp() {
    openSheet('opieHelp', 'Using Fuel with Opie',
      '<p>In ChatGPT with Google Drive connected, ask Opie to review your Fuel Log in the BC Dads WAG spreadsheet.</p>' +
      '<p class="coach-tip">Compare my last two weeks of protein with my approved goals.</p>' +
      '<p>For changes, ask Opie to send a proposal to Fuel using the ' +
      '<a class="link" href="https://github.com/pmomnieaiassistant-source/BC-Dads-WAG/blob/main/docs/FUEL-OPIE.md" target="_blank" rel="noopener noreferrer">Opie guide</a>. Reopen Plan to review it. Only you approve new targets here.</p>' +
      '<small>This uses existing spreadsheet permissions. Fuel does not send your data to a new service when you open this page.</small>');
  },
  opieReview(id) {
    const note = fuel.coaching.inbox.find(x => x.id === id);
    if (note) coachSheet(note.scope, note);
  },
  coachSend: id => coachRequest(id, 'chat'),
  coachDraft: id => coachRequest(id, 'draft'),
  coachApprove: id => coachRequest(id, 'approve'),
  coachDiscard: id => coachRequest(id, 'discard')
});
