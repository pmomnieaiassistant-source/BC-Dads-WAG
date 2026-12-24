'use strict';

function brand() {
  return '<div class="brand"><img src="icon-180.png" alt="">Fuel Log</div>';
}

function renderLogin(message = '') {
  tabs.hidden = true;
  app.innerHTML = '<div class="login"><div class="cover">' + brand() + '</div>' +
    '<form id="login"><h1>Your food journal</h1><p class="sub">Sign in with your personal WAG code.</p>' +
    '<label for="code">Personal code</label><input id="code" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>' +
    '<button class="primary" type="submit">Continue ' + icon('right') + '</button>' +
    '<p role="alert" class="warning" id="loginMessage">' + esc(message) + '</p></form></div>';
}

function render() {
  if (!fuel) return;
  keepFocus(() => {
    const date = today();
    const header = '<header>' + btn('profile', '<img src="icon-180.png" alt="">Fuel Log', 'brand', '', 'aria-label="Your targets"') +
      '<div class="row">' + btn('pickDay', icon('calendar', 16) + fullDate(date), 'today-link', '', 'aria-label="Calendar and search, ' + fullDate(date) + '"') +
      tool('settings', 'settings', 'Settings') + '</div></header>';
    const screens = { capture: captureScreen, history: historyScreen, insights: insightsScreen, log: logScreen, plan: planScreen };
    app.innerHTML = header + (screens[view] || captureScreen)(date);
    tabs.hidden = false;
    const current = ['history', 'insights'].includes(view) ? 'log' : view;
    const names = { log: 'Log', capture: 'Capture', plan: 'Plan' }, glyphs = { log: 'book', capture: 'camera', plan: 'target' };
    tabs.innerHTML = ['log', 'capture', 'plan'].map(name =>
      btn('tab', '<span>' + icon(glyphs[name], 21) + '</span>' + names[name],
        'tab ' + name, name, name === current ? 'aria-current="page"' : '')).join('');
    watchPhotos();
  });
}

// The number is the cell in pantry.webp, in reading order. Match prepared
// foods before ingredients, e.g. an apple muffin or a cheese sandwich.
const foodArt = [
  ['muffin', 'Muffin', 6, /\bmuffins?\b/],
  ['crackers', 'Crackers', 10, /\bcrackers?\b/],
  ['sandwich', 'Sandwich', 7, /\bsandwich(?:es)?\b/],
  ['quiche', 'Quiche', 9, /\bquiches?\b/],
  ['soup', 'Soup', 8, /\b(?:soups?|broth)\b/],
  ['bites', 'Energy bites', 14, /\b(?:power|energy|protein|oat)\s+(?:bites?|balls?)\b/],
  ['shake', 'Shake', 15, /\b(?:milkshakes?|shakes?|smoothies?|whey)\b/],
  ['seltzer', 'Seltzer', 12, /\b(?:seltzer|sparkling water|club soda)\b/],
  ['latte', 'Iced latte', 4, /\b(?:iced? (?:\w+ ){0,2}(?:latte|macchiato)|(?:iced coffee|cold brew) with (?:\w+ ){0,2}(?:milk|cream))\b/],
  ['black', 'Black coffee', 3, /\b(?:cold brew|iced coffee|black coffee|coffee black)\b/],
  ['coffee', 'Coffee', 'coffee', /\b(?:coffee|espresso|latte|cappuccino|macchiato|americano)\b/],
  ['beer', 'Beer', 'alcohol', /\b(?:beer|ipa|lager|ale|pilsner|stout)s?\b/],
  ['gummies', 'Gummies', 11, /\bgumm(?:y|ies|i)\b/],
  ['mints', 'Mints', 13, /\b(?:mints|breath mint)\b/],
  ['string', 'String cheese', 5, /\b(?:string cheese|cheese sticks?)\b/],
  ['slices', 'Sliced cheese', 2, /\b(?:american cheese|sliced cheese|cheese slices?|slices? (?:of )?cheese)\b/],
  ['berries', 'Raspberries', 1, /\braspberr(?:y|ies)\b/],
  ['apple', 'Apple', 0, /\bapples?\b/],
  ['fruit', 'Fruit', 'snack', /\b(?:fruits?|oranges?|bananas?|berries|grapes?|pears?|strawberr(?:y|ies)|blueberr(?:y|ies))\b/],
  ['meal', 'Meal', 'plate', /\bsalads?\b/]
];
function artFor(entry) {
  const first = entry.items?.[0];
  const category = first?.category;
  const fallback = { coffee: 'coffee', alcohol: 'beer', snack: 'fruit', dessert: 'fruit', drink: 'drink' };
  const name = [first?.name, entry.summary || (!first && entry.text), first?.matched]
    .filter(Boolean).join(' | ').toLowerCase().replace(/[-,]+/g, ' ').replace(/\s+/g, ' ');
  return foodArt.find(row => row[3].test(name)) ||
    foodArt.find(row => row[0] === (fallback[category] || 'meal')) || ['drink', 'Drink', 'drink'];
}
function illustration([id, label, cell], size = '', extra = '') {
  const sprite = typeof cell === 'number';
  const position = sprite ? ' style="background-position:' + (cell % 4 * 100 / 3) + '% ' + (Math.floor(cell / 4) * 100 / 3) + '%"' : '';
  return '<span class="food ' + (sprite ? 'pantry' : cell) + ' ' + size + '" data-art="' + id +
    '" role="img" aria-label="' + label + ' illustration"' + position + extra + '>' +
    (cell === 'drink' ? icon('drink', 23) : '') + '</span>';
}
function awaitingPhoto(e) {
  return !e.thumb && e.hasPhoto && !e.loaded;
}
function foodThumb(entry, size = '') {
  if (entry.thumb) return '<img class="food ' + size + '" src="' + jpeg(entry.thumb) + '" alt="">';
  const lazy = entry.id && awaitingPhoto(entry) ? ' data-photo="' + esc(entry.id) + '"' : '';
  return illustration(artFor(entry), size, lazy);
}
function imageLibrary(tab = '') {
  const pictures = tab === 'photos';
  const illustrated = fuel.entries.filter(e => !e.thumb && !awaitingPhoto(e));
  const entries = pictures ? fuel.entries.filter(e => e.thumb || awaitingPhoto(e)) : illustrated;
  const gallery = '<div class="art-grid">' + foodArt.map(art =>
    '<div>' + illustration(art) + '<span>' + art[1] + '</span></div>').join('') + '</div>';
  const rows = entries.map(e => '<div class="entry">' + btn('entry', foodThumb(e) +
    '<span class="entry-copy"><b>' + esc(e.summary || e.text) + '</b><small>' + fullDate(e.day) +
    ' · ' + (pictures ? timeName(e.time) : artFor(e)[1] + ' illustration') + '</small></span>' +
    icon('right', 16), 'entry-main', e.id) + '</div>').join('');
  openSheet('imageLibrary', 'Image library',
    '<div class="switch">' + btn('imageLibrary', 'Illustrations', pictures ? '' : 'on', 'art', 'aria-pressed="' + !pictures + '"') +
    btn('imageLibrary', 'Your photos', pictures ? 'on' : '', 'photos', 'aria-pressed="' + pictures + '"') + '</div>' +
    (pictures ? '<p class="sub">Open an entry to see all its photos.</p>' :
      '<p class="sub">Fuel uses these illustrations when you log without a photo. Your own photos always take priority.</p>' +
      section('Illustrated entries', '<small>' + illustrated.length + '</small>')) +
    (rows ? '<div class="card rows">' + rows + '</div>' : empty(pictures ? 'No photos yet' : 'No illustrated entries yet')) +
    (pictures ? '' : section('All illustrations', '<small>' + foodArt.length + '</small>') + gallery));
  watchPhotos();
}
function quality(e) {
  if (e.confirmed || e.items.every(i => i.source === 'confirmed')) return 'Confirmed';
  if (e.items.every(i => i.source === 'label')) return 'Label';
  if (e.items.every(i => i.source === 'web')) return 'Web';
  return 'Estimated';
}
function macro(name, value, cls) {
  return '<span class="macro ' + cls + '">' + name + ' <strong>' + format(value || 0, 0) + 'g</strong></span>';
}
function dayCard(d, label) {
  const left = fuel.left;
  const detail = left ? format(Math.abs(left.calories), 0) +
    (left.calories >= 0 ? ' kcal left' : ' kcal over') : 'Open log';
  return btn('todayLog', '<span class="daily-top"><span class="eyebrow">' + label + '</span>' +
    '<span class="calories">' + format(d.cal || 0, 0) + '<small> kcal</small></span>' +
    '<span class="daily-link">' + detail + icon('right', 15) + '</span></span>' +
    '<span class="macros">' + macro('Protein', d.protein, 'ruby') + macro('Carbs', d.carbs, 'gold') +
    macro('Fat', d.fat, 'mint') + '</span>', 'daily', 'log');
}
function entryCard(e) {
  return '<div class="entry">' + btn('entry', foodThumb(e) +
    '<span class="entry-copy"><b>' + esc(e.summary || e.text) + '</b><span class="sub">' + timeName(e.time) +
    ' · ' + (e.question ? '<span class="accent">Question</span>' : quality(e)) + '</span></span>' +
    '<span class="right"><b>' + format(e.calories) + '</b><small> kcal</small></span>', 'entry-main', e.id) +
    tool('more', 'plus', e.items.length > 1 ? 'Repeat an item' : 'One more ' + e.items[0]?.name, e.id, 'circle') + '</div>';
}
function timeline(entries) {
  return entries.length ? '<div class="card rows">' + entries.map(entryCard).join('') + '</div>' :
    empty('No meals logged yet', 'A photo or a few words will do.');
}
function queued() {
  return queue.map(q => {
    const failed = !!q.error;
    const status = failed ? esc(q.error) : !navigator.onLine ? 'Saved offline' :
      q.requestId === sendingId ? 'Logging…' : 'Saved on this device';
    return '<div class="pending card">' + foodThumb(q) + '<div class="grow"><b>' +
      esc(q.text || findEntry(q.id || q.about)?.summary || 'Photo') + '</b><div class="sub">' + status + '</div></div>' +
      (failed ? btn('retry', 'Retry', 'link', q.requestId) + tool('editQueued', 'edit', 'Edit saved entry', q.requestId) +
        tool('drop', 'trash', 'Discard entry', q.requestId) : '<span class="spinner"></span>') + '</div>';
  }).join('');
}
function getUsuals() {
  const map = new Map();
  for (const entry of fuel.entries) {
    const name = entry.items.map(i => i.name.toLowerCase().trim()).sort().join('|');
    if (!name) continue;
    const prior = map.get(name);
    if (!prior) map.set(name, { e: entry, count: 1 });
    else {
      prior.count++;
      if (!prior.e.pinned && (entry.pinned || (entry.confirmed && !prior.e.confirmed))) prior.e = entry;
    }
  }
  return [...map.values()].sort((a, b) => Number(b.e.pinned) - Number(a.e.pinned) || b.count - a.count);
}
function usual(e) {
  return btn('repeat', foodThumb(e, 'mini') + '<span class="usual-info"><b>' + esc(e.summary) +
    '</b><small>' + format(e.calories, 0) + ' kcal</small></span>' + icon('plus', 17),
    'usual', e.id, 'aria-label="Log again, ' + esc(e.summary) + '"');
}
function captureScreen(day) {
  const list = fuel.entries.filter(e => e.day === day);
  const usuals = getUsuals();
  const quick = usuals.filter(x => x.e.pinned || x.count >= 2);
  const recent = quick.length ? quick : usuals;

  return '<div class="columns capture-layout"><div>' + dayCard(fuel.days[day] || {}, 'Today’s intake') +
    '<div id="composer" class="card compose">' + composer(draft) + '</div>' + queued() +
    (recent.length ? section(quick.length ? 'My usuals' : 'Log again', btn('usuals', 'View all ' + icon('right', 15), 'link')) +
      '<div class="rail">' + recent.slice(0, 8).map(x => usual(x.e)).join('') + '</div>' : '') +
    '</div><div>' + section('Recent entries', btn('todayLog', 'Full log ' + icon('right', 15), 'link', 'log')) +
    timeline(list.slice(0, 3)) + '</div></div>';
}
function composer(data, chat = false) {
  const pics = data.image ? [data.image, data.image2].filter(Boolean) : [];
  const hasPicture = pics.length > 0;
  const choose = chat ? 'reply' : 'main';
  const time = data.when ? fullDate(data.when.slice(0, 10)) + ' · ' + timeName(data.when.slice(11)) : 'Now';
  const label = chat ? 'Ask about this meal or correct it…' : 'What did you have?';
  const previews = pics.map((src, index) => '<div class="preview"><img alt="Meal photo ' + (index + 1) + '" src="' + jpeg(src) + '">' +
    tool('removePhoto', 'close', 'Remove photo', index, 'circle') + '</div>').join('');
  const full = pics.length >= (chat ? 1 : 2);
  return (hasPicture ? '<div class="previews">' + previews + '</div>' : '') +
    (data.autoAt ? '<div class="spread" id="countdown"><span class="sub" id="seconds">Logging photo shortly…</span>' + btn('pause', 'Pause', 'link') + '</div>' : '') +
    (hasPicture && (full || chat) ? '<div class="switch">' +
      btn('pair', 'After eating', data.pair === 'after' ? 'on' : '', 'after') +
      btn('pair', 'More detail', data.pair !== 'after' ? 'on' : '', 'detail') + '</div>' : '') +
    (!full ? '<div class="capture-actions' + (chat ? ' compact' : '') + '">' +
      btn('camera', icon('camera', 23) + (hasPicture || chat ? 'Add photo' : 'Take a photo'), chat ? 'secondary' : 'primary', choose) +
      tool('photos', 'image', 'Choose from Photos', choose) + tool('speak', 'mic', 'Dictate a note', choose) + '</div>' : '') +
    '<div class="note-wrap"><textarea rows="2" id="' + (chat ? 'replyText' : 'note') + '" maxlength="2000" aria-label="' + label +
    '" placeholder="' + (hasPicture ? 'Add a note (optional)' : label) + '">' + esc(data.text) + '</textarea>' +
    '<div class="spread">' + (full ? tool('speak', 'mic', 'Dictate a note', choose) : '') +
    (chat ? '<span class="sub">This meal only</span>' :
      btn('when', icon('time', 16) + time, 'time')) + btn(chat ? 'reply' : 'log', (chat ? 'Send' : 'Log it') +
      icon('arrow', 16), 'submit', '', (hasPicture || data.text?.trim()) ? '' : 'disabled') + '</div></div>';
}
function refreshComposer() {
  const responding = panel === 'entry';
  const root = $(responding ? '#response' : '#composer');
  if (root) root.innerHTML = composer(responding ? reply : draft, responding);
}

let showMonth = false;
function historyScreen() {
  selected ||= today();
  calendarMonth ||= selected.slice(0, 7) + '-01';
  return btn('tab', icon('left', 16) + 'Log', 'link back', 'log') + '<div class="page-title"><h1>History</h1>' +
    btn('toggleMonth', icon(showMonth ? 'list' : 'calendar', 18) + (showMonth ? 'List' : 'Calendar'), 'pill') + '</div>' +
    '<div class="search">' + icon('search') + '<input id="query" type="search" aria-label="Search meals" placeholder="Search meals, notes or ingredients" value="' + esc(search) + '"></div>' +
    (search ? '<div id="results">' + searchResults() + '</div>' :
      showMonth ? '<div class="columns"><div>' + monthGrid() + '</div><div id="selectedDay">' + dayList(selected) + '</div></div>' : searchResults());
}
function searchResults() {
  const query = search.toLowerCase().trim();
  const days = new Map();
  fuel.entries.forEach(e => {
    if (query && ![e.summary, e.text, ...e.items.flatMap(it => [it.name, it.details])].join(' ').toLowerCase().includes(query)) return;
    if (!days.has(e.day)) days.set(e.day, []);
    days.get(e.day).push(e);
  });
  if (!days.size) return query ? empty('No matches', 'Try a different food or ingredient.') : empty('Your journal is ready', 'Meals will appear here as you log them.');
  return [...days].map(([day, entries]) => dayList(day, entries)).join('');
}
function dayList(day, entries = fuel.entries.filter(e => e.day === day)) {
  const d = fuel.days[day];
  return section(dayName(day) + (fuel.complete[day] ? ' ' + icon('check', 15) : ''), '<b class="sub">' + format(d?.cal || 0) + ' kcal</b>') +
    timeline(entries) + (entries.length && !search ? checkout(day) : '') +
    (showMonth && !search ? btn('past', icon('plus') + 'Add to ' + dateName(day), 'secondary wide', day) : '');
}
function monthGrid() {
  const first = calendarMonth;
  const start = dateOf(first).getUTCDay();
  const next = add(first, 32).slice(0, 7) + '-01';
  let html = '<div class="calendar card"><div class="spread">' + tool('month', 'left', 'Previous month', '-1') +
    '<strong>' + dateName(first, { month: 'long', year: 'numeric' }) + '</strong>' +
    btn('month', icon('right'), 'tool', '1', 'aria-label="Next month" ' + (next > today() ? 'disabled' : '')) +
    '</div><div class="grid">' + [...'SMTWTFS'].map(c => '<small>' + c + '</small>').join('') + '<i></i>'.repeat(start);
  const covers = {};
  fuel.entries.forEach(e => {
    const prior = covers[e.day];
    if (!prior || (!prior.thumb && (e.thumb || (!prior.hasPhoto && e.hasPhoto)))) covers[e.day] = e;
  });
  const now = today();
  for (let date = first; date < next; date = add(date, 1)) {
    const e = covers[date];
    html += btn('day', (e ? foodThumb(e) : '') + '<span>' + Number(date.slice(-2)) + '</span>',
      'cell' + (date === selected ? ' selected' : '') + (e ? ' populated' : ''), date,
      'aria-label="' + fullDate(date) + '" ' + (date > now ? 'disabled' : ''));
  }
  return html + '</div></div>';
}
function checkout(day) {
  const done = fuel.complete[day];
  return btn('checkout', icon(done ? 'check' : 'book', 17) + (done ? 'Day complete' : 'Review day') + icon('right', 15), 'checkout' + (done ? ' done' : ''), day);
}
function openCheckout(day) {
  const d = fuel.days[day];
  const list = fuel.entries.filter(e => e.day === day);
  openSheet('checkout', 'Review ' + dayName(day).toLowerCase(),
    '<h1>' + format(d.cal) + ' <small>kcal</small></h1><p class="sub">' + list.length + ' entries · ' + format(d.coffee) + ' coffees · ' +
    format(d.alcohol) + ' standard drinks</p>' + list.map(e => '<div class="summary-line">' + esc(e.summary) + '<b>' + format(e.calories) + '</b></div>').join('') +
    '<p>Anything to add? Marking a day complete includes it in comparisons.</p>' +
    btn('past', icon('plus') + 'Add an entry', 'secondary wide', day) +
    btn('complete', (fuel.complete[day] ? 'Reopen day' : 'Mark day complete'), 'primary wide', day));
}
function openUsuals() {
  openSheet('usuals', 'My usuals', '<p class="sub">Repeat a full serving with + or open a meal to pin it.</p>' +
    getUsuals().map(({ e, count }) => '<div class="entry">' + btn('entry', foodThumb(e) +
      '<span class="entry-copy"><b>' + esc(e.summary) + '</b><small>' + (e.pinned ? 'Pinned · ' : '') + count + ' logged · ' +
      format(e.calories) + ' kcal</small></span>', 'entry-main', e.id) + tool('repeat', 'plus', 'Repeat serving', e.id, 'circle') + '</div>').join(''));
}
function itemBreakdown(e) {
  return e.items.map((it, index) => {
    const facts = [format(it.quantity) + ' ' + esc(it.unit), format(it.protein_g) + 'g protein',
      format(it.carbs_g) + 'g carbs', format(it.fat_g) + 'g fat'];
    if (it.alcohol_drinks) facts.push(format(it.alcohol_drinks) + ' std. drinks');
    if (it.sugar_g != null) facts.push(format(it.sugar_g) + 'g total sugar');
    if (it.added_sugar_g != null) facts.push(format(it.added_sugar_g) + 'g added sugar');
    if (it.caffeine_mg) facts.push(format(it.caffeine_mg) + ' mg caffeine');
    return '<div class="ingredient"><div class="spread"><strong>' + esc(it.name) + '</strong><b>' + format(it.calories) + ' kcal</b></div>' +
      '<p class="sub">' + facts.join(' · ') + '</p>' + (it.details ? '<p>' + esc(it.details) + '</p>' : '') +
      (it.webUrl && /^https:\/\/[a-z0-9.-]+\//i.test(it.webUrl) ? '<p><a class="link" target="_blank" rel="noopener noreferrer" href="' +
        esc(it.webUrl) + '">Web source · ' + esc(it.webFacts) + '</a></p>' : '') +
      '<div class="spread"><small>' + (e.confirmed ? 'Confirmed' : esc(it.source || 'estimate')) +
      (it.matched ? ' · ' + esc(it.matched) : '') + '</small>' +
      btn('one', icon('plus', 16) + 'One more', 'link', e.id, 'data-index="' + index + '"') + '</div></div>';
  }).join('');
}
function conversation(turns) {
  return turns.map(turn => (turn.user ? '<div class="bubble mine">' + esc(turn.user) + '</div>' : '') +
    (turn.assistant ? '<div class="bubble">' + esc(turn.assistant) + '</div>' : '')).join('');
}
function openEntry(id, keep = false) {
  const e = findEntry(id);
  if (!e) return closeSheet();
  if (entryId !== id) reply = {};
  entryId = id;
  const chat = e.chat?.length ? e.chat : [{ user: e.text, assistant: e.question }];
  openSheet('entry', e.summary,
    '<div class="spread"><b class="big">' + format(e.calories) + ' <small>kcal</small></b>' +
    btn('move', fullDate(e.when.slice(0, 10)) + ' · ' + timeName(e.time) + icon('edit', 15), 'time', id) + '</div>' +
    (e.thumb ? '<div class="meal-pics"><img src="' + jpeg(e.thumb) + '" alt="Meal">' +
      (e.photo2 ? '<img src="' + jpeg(e.photo2) + '" alt="' + (e.pair === 'after' ? 'Leftovers' : 'Detail') + '">' : '') +
      (e.extra || []).map(image => '<img src="' + jpeg(image) + '" alt="Additional meal detail">').join('') + '</div>' :
      '<div class="row art-detail">' + foodThumb(e) + '<span class="sub">' +
      (awaitingPhoto(e) ? 'Loading photo…' : artFor(e)[1] + ' illustration') + '</span></div>') +
    '<div class="row controls">' + btn('pin', icon('pin', 16) + (e.pinned ? 'Pinned' : 'Pin usual'), e.pinned ? 'pill done' : 'pill', id) +
    btn('confirm', icon('check', 16) + (e.confirmed ? 'Confirmed' : 'Confirm'), e.confirmed ? 'pill done' : 'pill', id) +
    tool('delete', 'trash', 'Delete meal', id, 'tool danger') + '</div>' + itemBreakdown(e) +
    btn('repeat', icon('sync', 18) + 'Log this whole entry again', 'secondary wide', id) +
    section('Meal conversation') + conversation(chat) +
    (queue.some(q => q.about === id) ? '<p class="sub">Reply saved. Check Capture for status.</p>' : '') +
    '<div id="response">' + composer(reply, true) + '</div>', keep);
  if (awaitingPhoto(e)) watchPhotos();
}
function timeDialog(when, id) {
  openSheet('when', 'When did you have it?', '<label for="timeValue">Date and time · ' + esc(zone()) +
    '</label><input type="datetime-local" id="timeValue" value="' + (when || nowLocal()) + '" max="' + nowLocal() + '">' +
    btn('setTime', 'Set time', 'primary wide', id) + (!id ? btn('setNow', 'Use current time', 'secondary wide') : ''));
}
Object.assign(actions, {
  pickDay() { showMonth = true; selected = today(); calendarMonth = selected.slice(0, 7) + '-01'; navigate('history'); },
  toggleMonth() { showMonth = !showMonth; search = ''; render(); },
  month(id) {
    calendarMonth = add(calendarMonth, +id < 0 ? -1 : 32).slice(0, 7) + '-01';
    selected = calendarMonth;
    render();
  },
  day(id) { selected = id; render(); },
  imageLibrary,
  todayLog() { logDay = today(); navigate('log'); },
  entry: id => openEntry(id),
  usuals: openUsuals,
  checkout: openCheckout,
  complete: day => change({ kind: 'complete', day, value: !fuel.complete[day] }),
  past(day) {
    closeSheet();
    draft.when = day === today() ? '' : day + 'T12:00';
    saveDraft();
    navigate('capture');
    if (day !== today()) timeDialog(draft.when);
    else $('#note').focus();
  },
  when: () => timeDialog(draft.when),
  move: id => timeDialog(findEntry(id).when, id),
  setTime(id) {
    const when = $('#timeValue').value;
    if (!when || when > nowLocal()) return notice('Select a time up to now.');
    if (id) return change({ kind: 'time', id, when }, id);
    draft.when = when; saveDraft(); closeSheet(); refreshComposer();
  },
  setNow() { draft.when = ''; saveDraft(); closeSheet(); refreshComposer(); },
  pin: id => change({ kind: 'pin', id, value: !findEntry(id).pinned }, id),
  confirm: id => change({ kind: 'confirm', id, value: !findEntry(id).confirmed }, id),
  delete(id) { if (confirm('Delete this entry from your journal?')) return change({ id }, '', 'fuelDelete'); },
  more(id) {
    if (findEntry(id).items.length === 1) return repeat(id, 0);
    openEntry(id);
  },
  one: (id, el) => repeat(id, Number(el.dataset.index)),
  repeat: id => repeat(id),
  pair(id) { (panel === 'entry' ? reply : draft).pair = id; saveDraft(); refreshComposer(); },
  removePhoto(index) {
    const data = panel === 'entry' ? reply : draft;
    if (+index === 0) { data.image = data.image2; data.thumb = data.thumb2; }
    delete data.image2;
    delete data.thumb2;
    delete data.pair;
    saveDraft(); refreshComposer();
  }
});
