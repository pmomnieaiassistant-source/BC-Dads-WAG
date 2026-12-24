'use strict';

const $ = selector => document.querySelector(selector);
const app = $('#app');
const sheet = $('#sheet');
const tabs = $('#tabs');
const actions = Object.create(null);
let fuel, insights, view = 'capture', selected, calendarMonth, search = '', period = 30;
let panel = '', entryId = '', queue = [], sendingId = '', draft = {}, reply = {};
let asking = false, askHistory = [], syncing = false, loadingInsights = false, insightsError = '';
const zone = () => fuel?.zone || 'America/New_York';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
const format = (value, precision = 1) => value == null ? '—' :
  Number(value).toLocaleString('en-US', { maximumFractionDigits: precision });
const dateOf = iso => new Date(iso + 'T12:00:00Z');
const add = (iso, count) => new Date(+dateOf(iso) + count * 86400000).toISOString().slice(0, 10);
const dateName = (iso, options = { month: 'short', day: 'numeric' }) =>
  dateOf(iso).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
const fullDate = iso => dateName(iso, { weekday: 'short', month: 'short', day: 'numeric' });
const dayName = iso => iso === today() ? 'Today' : iso === add(today(), -1) ? 'Yesterday' : fullDate(iso);
let clockFormat;
const nowLocal = () => {
  if (!clockFormat || clockFormat.resolvedOptions().timeZone !== zone()) {
    clockFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: zone(), hourCycle: 'h23', year: 'numeric',
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  const parts = clockFormat.formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
};
function today() {
  const stamp = nowLocal();
  return add(stamp.slice(0, 10), stamp.slice(11, 13) < '04' ? -1 : 0);
}
function clock(minutes) {
  if (minutes == null) return '—';
  const hour = Math.floor(minutes / 60) % 24;
  return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hour < 12 ? ' am' : ' pm');
}
const timeName = time => clock(Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)));
const duration = minutes => minutes == null ? '—' : Math.floor(minutes / 60) + 'h ' + Math.round(minutes % 60) + 'm';
const findEntry = id => fuel?.entries.find(e => e.id === id);
const jpeg = base64 => 'data:image/jpeg;base64,' + esc(base64);
const newId = () => crypto.randomUUID();
const sum = (list, key) => list.reduce((value, item) => value + (item[key] || 0), 0);
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const iconPaths = {
  camera: 'M3 7h4l2-3h6l2 3h4q1 0 1 1v11q0 1-1 1H3q-1 0-1-1V8q0-1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  image: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m5 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
  insights: 'M4 20v-6m5 6V8m6 12V4m5 16V10',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
  plate: 'M3 3v5q0 4 3 4t3-4V3M6 3v18M19 21V3q-5 2-5 11h5',
  snack: 'M20 12a9 9 0 1 1-9-9q-1 5 4 5 0 5 5 4M8 10h.2M12 16h.2M6 15h.2',
  coffee: 'M3 9h14v5q0 6-6 6H9q-6 0-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M7 3v2m4-3v3m4-2v2',
  alcohol: 'M6 3h12l1 6a7 7 0 0 1-14 0ZM6 8h12M12 16v5m-4 0h8',
  drink: 'M5 5h14l-2 16H7ZM6 11h12',
  weight: 'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3M7 8q5-3 10 0M12 12l2-4',
  close: 'M6 6l12 12M18 6 6 18', check: 'M4 12l5 5L20 6', plus: 'M12 5v14M5 12h14',
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', arrow: 'M12 20V4m-7 7 7-7 7 7',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  pin: 'M6 21V5q0-2 2-2h8q2 0 2 2v16l-6-4Z',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-7 4v7m4-7v7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  sparkle: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9M19 2v6m-3-3h6',
  heart: 'M2 12h5l3-8 4 16 3-8h5',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  moon: 'M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12Z',
  sync: 'M3 11a9 9 0 0 1 15-6l3 3m0-6v6h-6m6 5a9 9 0 0 1-15 6l-3-3m0 6v-6h6',
  trial: 'M8 3h8M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.4M3 12h.4M3 18h.4',
  book: 'M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1v14',
  edit: 'M17 3l4 4L8 20l-5 1 1-5ZM14 6l4 4',
  stop: 'M6 6h12v12H6Z',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0'
};
function icon(name, size = 21) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + iconPaths[name] + '"/></svg>';
}
function btn(action, label, cls = '', id = '', extra = '') {
  return '<button type="button" data-act="' + action + '" data-id="' + esc(id) + '" class="' + cls + '" ' + extra + '>' + label + '</button>';
}
function tool(action, glyph, label, id = '', cls = 'tool') {
  return btn(action, icon(glyph), cls, id, 'aria-label="' + esc(label) + '" title="' + esc(label) + '"');
}
function section(title, right = '') {
  return '<div class="section"><h2>' + title + '</h2>' + right + '</div>';
}
function empty(title, note = '') {
  return '<div class="empty"><strong>' + title + '</strong>' + (note ? '<p>' + note + '</p>' : '') + '</div>';
}
function openSheet(name, title, body, keepScroll = false) {
  const position = keepScroll ? sheet.scrollTop : 0;
  panel = name;
  sheet.innerHTML = '<div class="sheet-head"><h2 id="sheetTitle">' + esc(title) + '</h2>' + tool('close', 'close', 'Close') +
    '</div><div class="sheet-body">' + body + '</div>';
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = position;
}
function closeSheet() {
  if (sheet.open) sheet.close();
  panel = '';
}
let toastTimer;
function toast(message, bad = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', bad);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, bad ? 6500 : 3000);
}
function notice(message) {
  if (sheet.open) {
    let box = $('#dialogStatus');
    if (!box) {
      box = document.createElement('p');
      box.id = 'dialogStatus';
      box.setAttribute('role', 'status');
      $('.sheet-body').append(box);
    }
    box.textContent = message;
    box.scrollIntoView({ block: 'nearest' });
  } else toast(message, true);
}
function keepFocus(refresh) {
  const active = document.activeElement;
  const id = active.id;
  const caret = active.selectionStart;
  refresh();
  if (id && caret != null && document.getElementById(id)) {
    const field = document.getElementById(id);
    field.focus({ preventScroll: true });
    field.setSelectionRange(caret, caret);
  }
}
