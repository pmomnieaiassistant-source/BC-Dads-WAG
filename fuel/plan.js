'use strict';

// Log (rings + a day's meals), Plan (what's left today) and the profile sheet.
let logDay = '', planResult = null, planning = false, planDraft = '';

function ring(label, value, target, unit, color) {
  const pct = target > 0 ? value / target : 0;
  const over = pct > 1.05;
  const length = 2 * Math.PI * 34;
  const dash = Math.min(1, pct) * length;
  return '<div class="ring"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" class="track"/>' +
    '<circle cx="40" cy="40" r="34" class="fill" stroke="' + (over ? 'var(--rose)' : color) + '" stroke-dasharray="' +
    dash.toFixed(1) + ' ' + length.toFixed(1) + '"/></svg><div class="ring-copy"><b>' + format(value, 0) + '</b><small>/ ' +
    format(target, 0) + unit + '</small></div><span>' + label + '</span></div>';
}
function hasTargets() { return !!fuel?.targets?.calories; }
function setupCard() {
  const missing = fuel?.targets?.missing || [];
  return btn('profile', icon('target', 24) + '<span><b>Set your targets</b><small>' +
    (missing.length ? 'Add your ' + missing.join(', ') : 'Open your profile') + ' to see what’s left each day.</small></span>' +
    icon('right'), 'card suggestion');
}
function ringsCard(day) {
  if (!hasTargets()) return setupCard();
  const d = fuel.days[day] || {}, t = fuel.targets;
  return '<div class="card rings" id="dayRings">' + ring('Calories', d.cal || 0, t.calories, '', 'var(--gold)') +
    ring('Protein', d.protein || 0, t.protein, 'g', 'var(--rose)') + ring('Carbs', d.carbs || 0, t.carbs, 'g', '#f4d35e') +
    ring('Fat', d.fat || 0, t.fat, 'g', 'var(--mint)') + '</div>';
}
function weekDrinks(day) {
  const monday = add(day, -((dateOf(day).getUTCDay() + 6) % 7));
  let total = 0;
  for (let i = 0; i < 7; i++) total += fuel.days[add(monday, i)]?.alcohol || 0;
  return total;
}
function chips(day) {
  const d = fuel.days[day] || {}, goal = fuel.profile?.drinks_week;
  const drinks = weekDrinks(day);
  return '<div class="today-stats">' +
    metric('Caffeine', format(d.caffeine || 0, 0) + ' mg', d.lastCaffeine ? 'last at ' + clock(d.lastCaffeine) : 'none logged') +
    metric('Drinks this week', format(drinks) + (goal != null ? ' / ' + format(goal) : ''),
      goal != null && drinks > goal ? '<span class="warning">over your goal</span>' : 'standard drinks') +
    metric('Weight', fuel.targets?.weight ? format(fuel.targets.weight.lb) + ' lb' : '—',
      fuel.profile?.goal_lb ? 'goal ' + format(fuel.profile.goal_lb) + ' lb' : '') + '</div>';
}
function logScreen() {
  const now = today();
  logDay = logDay && logDay <= now ? logDay : now;
  const list = fuel.entries.filter(e => e.day === logDay);
  return '<div class="page-title"><h1>Log</h1><div class="row">' +
    btn('tab', icon('insights', 18) + 'Insights', 'pill', 'insights') +
    btn('pickDay', icon('calendar', 18), 'pill', '', 'aria-label="Calendar and search"') + '</div></div>' +
    '<div class="day-switch">' + tool('logDay', 'left', 'Previous day', '-1') + '<strong>' + dayName(logDay) + '</strong>' +
    btn('logDay', icon('right'), 'tool', '1', 'aria-label="Next day" ' + (logDay >= now ? 'disabled' : '')) + '</div>' +
    ringsCard(logDay) + chips(logDay) +
    section('Meals', '<b class="sub">' + format(fuel.days[logDay]?.cal || 0) + ' kcal</b>') + timeline(list) +
    (list.length ? checkout(logDay) : '') +
    (logDay !== now ? btn('past', icon('plus') + 'Add to ' + dateName(logDay), 'secondary wide', logDay) : '');
}

function leftLine(name, value, unit, cls) {
  return '<div class="left-line"><span>' + name + '</span><b class="' + (value < 0 ? 'warning' : cls) + '">' +
    format(Math.abs(value), 0) + unit + (value < 0 ? ' over' : ' left') + '</b></div>';
}
function checkinCard() {
  const c = fuel.targets?.checkin;
  if (!c?.suggest) {
    if (!c || c.weighIns) return '';
    return '<div class="card pad"><b>Weekly check-in</b><p class="sub">Weigh in a few times a week and mark days complete. After about two weeks Fuel compares your weight trend with what your logging predicts.</p>' +
      btn('weight', icon('plus', 16) + 'Weigh in', 'link') + '</div>';
  }
  const direction = c.suggest < 0 ? 'lower' : 'raise';
  return '<div class="card pad checkin"><b>Weekly check-in</b><p>Over the last three weeks your logging predicted ' +
    (c.expected <= 0 ? 'a ' + format(-c.expected) + ' lb loss' : 'a ' + format(c.expected) + ' lb gain') +
    '. Your weight changed ' + (c.actual > 0 ? '+' : '') + format(c.actual) + ' lb.</p><p class="sub">WHOOP may be ' +
    (c.suggest < 0 ? 'overestimating' : 'underestimating') + ' your burn, or some food is going unlogged.</p>' +
    btn('calibrate', (c.suggest < 0 ? 'Lower' : 'Raise') + ' my target ' + format(Math.abs(c.suggest)) + ' cal', 'primary wide', c.suggest) +
    '<small>This would ' + direction + ' your maintenance estimate. You can reset it in your profile.</small></div>';
}
function idea(it) {
  return '<div class="idea"><div class="spread"><b>' + esc(it.name) + '</b><b>' + format(it.calories) + ' <small>kcal</small></b></div>' +
    '<p class="sub">' + (it.usual ? '<span class="mint">Your usual</span> · ' : '') + esc(it.why) + '</p>' +
    '<div class="spread"><div class="macros">' + macro('P', it.protein_g, 'ruby') + macro('C', it.carbs_g, 'gold') + macro('F', it.fat_g, 'mint') +
    '</div>' + btn('logIdea', icon('plus', 16) + 'I ate this', 'link', it.name) + '</div></div>';
}
function planScreen() {
  const title = '<div class="page-title"><h1>Today’s plan</h1>' + btn('profile', icon('target', 18) + 'Targets', 'pill') + '</div>';
  if (!hasTargets()) return title + setupCard();
  const left = fuel.left, t = fuel.targets;
  return title + '<div class="columns"><div><div class="card pad plan-left"><div class="eyebrow">Left today</div>' +
    '<div class="calories' + (left.calories < 0 ? ' warning' : '') + '">' + format(Math.abs(left.calories)) + '<small> kcal' +
    (left.calories < 0 ? ' over' : '') + '</small></div>' + leftLine('Protein', left.protein, 'g', 'ruby') +
    leftLine('Carbs', left.carbs, 'g', 'gold') + leftLine('Fat', left.fat, 'g', 'mint') +
    '<small>Target ' + format(t.calories) + ' kcal: ' + (t.source === 'whoop' ? 'WHOOP 7-day burn ' : 'estimated maintenance ') +
    format(t.maintenance) + (t.deficit ? ' minus ' + format(t.deficit) : '') + '.</small></div>' + checkinCard() + '</div><div>' +
    section('What to eat', planResult ? btn('suggest', icon('sync', 16) + 'Refresh', 'link') : '') +
    (planning ? '<div class="opening small"><span class="spinner"></span>Planning…</div>' :
      planResult ? '<div class="card pad"><p>' + esc(planResult.answer) + '</p>' + planResult.ideas.map(idea).join('') + '</div>' :
      btn('suggest', icon('sparkle', 20) + 'Suggest what to eat', 'primary wide')) +
    '<form id="planForm" class="card compose"><div class="note-wrap"><textarea rows="2" id="planText" maxlength="600" ' +
    'aria-label="Ask about today" placeholder="What if I get a burrito for dinner?">' + esc(planDraft) + '</textarea>' +
    '<div class="spread">' + tool('speak', 'mic', 'Dictate a question', 'plan') +
    '<button type="submit" class="submit"' + (planning ? ' disabled' : '') + '>Ask ' + icon('arrow', 16) + '</button></div></div></form>' +
    '<p class="sub">Your targets, today’s meals and saved foods go to Claude.</p></div></div>';
}
async function suggest(text = '') {
  if (planning) return;
  planning = true;
  if (view === 'plan') render();
  try {
    const result = await api('fuelPlan', { text });
    planResult = { answer: result.answer, ideas: result.ideas || [], question: text };
    planDraft = '';
  } catch (err) {
    notice(err.message);
  } finally {
    planning = false;
    if (view === 'plan') render();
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
    '<small>Start at 0 to learn your maintenance, then work up to 300–500.</small>' +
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
  profile: openProfile,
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
