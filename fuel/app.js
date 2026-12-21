'use strict';

const API_URL = 'https://script.google.com/macros/s/AKfycbx0_onfzr9j-zB3Hz9PWI-44Cpq6WqUrrbkX5whhMvhQAVcAXgoC4gRjNyKftjaQ1D1/exec';
const url = new URL(location.href);
let key = (url.searchParams.get('k') || localStorage.getItem('fuel_key') || '').trim();
if (url.searchParams.has('k')) {
  url.searchParams.delete('k');
  history.replaceState(null, '', url);
}
localStorage.removeItem('fuel_state'); // v1 cache was shared across sign-ins
const vault = new Promise((resolve, reject) => {
  const request = indexedDB.open('fuel-journal', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('local');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
let generation = 0, changing = false, recorder, photoTarget = '', workingPhoto = false;

async function locally(changes, account = key) {
  const db = await vault;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('local', changes ? 'readwrite' : 'readonly');
    const store = tx.objectStore('local'), result = {};
    if (changes) {
      for (const [name, data] of Object.entries(changes)) {
        if (data === null) store.delete(account + '/' + name);
        else store.put(data, account + '/' + name);
      }
    } else {
      for (const name of ['fuel', 'queue', 'draft', 'insights', 'askHistory']) {
        const read = store.get(account + '/' + name);
        read.onsuccess = () => { result[name] = read.result; };
      }
    }
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error('Phone storage is full. Make space and try again.'));
  });
}
function saveDraft() {
  if (key) locally({ draft }).catch(err => notice(err.message));
}
// A camera shot alone is enough. Persist the scheduled submission before
// starting the countdown, so an interrupted capture resumes on next launch.
let autoTimer;
function pausePhoto() {
  clearTimeout(autoTimer);
  if (!draft.autoAt) return;
  delete draft.autoAt;
  $('#countdown')?.remove();
  saveDraft();
}
function schedulePhoto() {
  clearTimeout(autoTimer);
  if (!draft.autoAt || !draft.image || !fuel) return;
  const left = Math.ceil((draft.autoAt - Date.now()) / 1000);
  if (left <= 0 && !workingPhoto && !saving) {
    sendLog(false).catch(err => { pausePhoto(); notice(err.message); });
    return;
  }
  if ($('#seconds')) $('#seconds').textContent = 'Logging photo in ' + Math.max(1, left) + 's';
  autoTimer = setTimeout(schedulePhoto, 500);
}
function cache(changes) {
  locally(changes).catch(() => notice('Unable to update the offline copy.'));
}
async function api(action, data = {}) {
  const owner = key, controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 115000);
  try {
    const response = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...data, k: owner, action }), signal: controller.signal, cache: 'no-store' });
    const result = await response.json();
    if (key !== owner) throw new Error('Session changed.');
    if (result.error === 'bad_key' || result.error === 'not_allowed') {
      const msg = result.error === 'bad_key' ? 'Check your personal code.' : 'Fuel is not enabled for this account.';
      signOut(msg, false);
      throw new Error(msg);
    }
    if (!result.ok) throw new Error(result.error || 'Please try again.');
    return result;
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('Connection interrupted. Please retry.');
    }
    throw error;
  } finally { clearTimeout(timer); }
}
function accept(next) {
  if (next?.version !== 2) throw new Error('The server is updating. Try again shortly.');
  const prior = new Map((fuel?.entries || []).map(e => [e.id, e]));
  next.entries.forEach((e, i) => {
    if (i < 18 || !e.hasPhoto) e.loaded = true;
    else if (prior.get(e.id)?.updated === e.updated) {
      const old = prior.get(e.id);
      Object.assign(e, { thumb: old.thumb, photo2: old.photo2, extra: old.extra, loaded: old.loaded });
    }
  });
  fuel = next;
  localStorage.setItem('fuel_key', key);
  cache({ fuel });
}
async function refresh() {
  if (!key || changing || sendingId) return;
  if (!navigator.onLine && fuel) return;
  const current = ++generation;
  try {
    const result = await api('fuelState');
    if (current !== generation) return;
    accept(result.fuel);
    render();
    drain();
    if (view === 'insights') loadInsights();
  } catch (err) {
    if (current !== generation) return;
    if (fuel) toast('Showing your saved journal. ' + err.message, true);
    else renderLogin(err.message);
  }
}
function signOut(message = '', erase = true) {
  generation++;
  clearTimeout(autoTimer);
  wanted.clear();
  if (erase) cache({ fuel: null, insights: null, queue: null, draft: null, askHistory: null });
  localStorage.removeItem('fuel_key');
  key = '';
  fuel = insights = null;
  queue = []; askHistory = []; draft = {}; reply = {};
  view = 'capture'; search = ''; selected = null; calendarMonth = null;
  closeSheet();
  renderLogin(message);
}
async function start() {
  if (!key) return renderLogin();
  try {
    const local = await locally();
    queue = local.queue || []; draft = local.draft || {}; askHistory = local.askHistory || [];
    if (local.fuel?.version === 2) {
      fuel = local.fuel;
      insights = local.insights;
      render();
      schedulePhoto();
    }
  } catch (err) { toast('Please enable local storage to save captures.', true); }
  await refresh();
  if (draft.autoAt) schedulePhoto();
}
function navigate(name) {
  if (recorder) recorder.stop();
  closeSheet();
  if (view !== name) search = '';
  view = name;
  render();
  window.scrollTo(0, 0);
  app.scrollTop = 0;
  if (name === 'insights') loadInsights();
}
async function change(fields, reopen = '', action = 'fuelChange') {
  if (changing || sendingId) return notice('Finish syncing the current entry first.');
  changing = true;
  generation++;
  try {
    const result = await api(action, fields);
    accept(result.fuel);
    render();
    if (reopen) openEntry(reopen, true);
    else closeSheet();
    if (view === 'insights') loadInsights();
    if (!reopen) toast(action === 'fuelDelete' ? 'Deleted' : 'Saved');
  } finally { changing = false; drain(); }
}

// Persist the full request before clearing the composer. A retry carries the
// same ID even when the first response was lost after the server saved it.
let saving = false;
async function enqueue(fields, source) {
  if (saving || workingPhoto || !key) return;
  saving = true;
  try {
    const item = { ...fields, requestId: newId(), captured: fields.captured || nowLocal() };
    queue.push(item);
    try {
      await locally({ queue, ...(source === 'main' ? { draft: {} } : {}) });
    } catch (err) {
      queue = queue.filter(q => q !== item);
      throw err;
    }
    if (source === 'main') { clearTimeout(autoTimer); draft = {}; }
    if (source === 'reply') reply = {};
    if (source === 'repeat') closeSheet();
    render();
    if (source === 'reply') {
      openEntry(item.about, true);
      sheet.scrollTop = sheet.scrollHeight;
    }
    toast(navigator.onLine ? 'Saved on this device' : 'Saved offline');
  } finally { saving = false; }
  drain();
}
function repeat(id, index) {
  const entry = findEntry(id);
  return enqueue({ action: 'fuelRepeat', id, index, when: nowLocal(),
    text: index == null ? entry.summary : entry.items[index].name, thumb: entry.thumb }, 'repeat');
}
async function drain() {
  if (sendingId || changing || !key || !navigator.onLine || !fuel) return;
  const q = queue.find(item => !item.error);
  if (!q) return;
  sendingId = q.requestId;
  generation++;
  render();
  try {
    const { action, ...data } = q;
    const result = await api(action, data);
    accept(result.fuel);
    queue = queue.filter(item => item.requestId !== q.requestId);
    if (panel === 'entry' && entryId === result.entry) {
      keepFocus(() => openEntry(entryId, true));
      sheet.scrollTop = sheet.scrollHeight;
    } else toast(result.message || 'Logged');
    if (view === 'insights') loadInsights();
  } catch (err) {
    q.error = err.message;
    if (panel === 'entry' && q.about === entryId) notice('Saved for retry in Capture. ' + err.message);
  } finally {
    sendingId = '';
    if (key) cache({ queue });
    render();
    drain();
  }
}
function sendLog(chat) {
  const data = chat ? reply : draft;
  if ((!data.text?.trim() && !data.image) || workingPhoto) return;
  return enqueue({ ...data, action: 'fuelLog', about: chat ? entryId : '' }, chat ? 'reply' : 'main');
}
const fetching = new Set();
let photoTimer;
const wanted = new Set();
const observer = new IntersectionObserver(entries => {
  entries.forEach(item => {
    const id = item.target.dataset.photo;
    if (item.isIntersecting && !fetching.has(id)) wanted.add(id);
  });
  if (wanted.size) {
    clearTimeout(photoTimer);
    photoTimer = setTimeout(loadPhotos, 120);
  }
}, { rootMargin: '120px' });
function watchPhotos() {
  observer.disconnect();
  document.querySelectorAll('[data-photo]').forEach(node => observer.observe(node));
}
async function loadPhotos() {
  if (!fuel || !navigator.onLine) return;
  const ids = [...wanted].splice(0, 30);
  ids.forEach(id => { wanted.delete(id); fetching.add(id); });
  try {
    const result = await api('fuelPhotos', { ids });
    for (const photo of result.photos) {
      const entry = findEntry(photo.id);
      if (!entry) continue;
      Object.assign(entry, photo, { loaded: true });
      document.querySelectorAll('[data-photo]').forEach(el => {
        if (el.dataset.photo === photo.id) el.outerHTML = foodThumb(entry, el.classList.contains('mini') ? 'mini' : '');
      });
      if (panel === 'entry' && entryId === photo.id) keepFocus(() => openEntry(entryId, true));
    }
  } catch (err) { toast('Some photos could not be loaded.', true); }
  finally { ids.forEach(id => fetching.delete(id)); }
  if (wanted.size) loadPhotos();
}
async function photoData(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    function scaled(max, quality, limit) {
      const canvas = document.createElement('canvas');
      const ratio = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      let jpeg;
      do {
        jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1];
        quality -= 0.1;
      } while (jpeg.length > limit && quality >= 0.25);
      if (jpeg.length > limit) throw new Error('Please choose a smaller photo.');
      return jpeg;
    }
    return { image: scaled(1568, 0.83, 4000000), thumb: scaled(260, 0.73, 40000) };
  } finally { URL.revokeObjectURL(url); }
}
async function onPhoto(event) {
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length || workingPhoto) return;
  const chat = photoTarget === 'reply', data = chat ? reply : draft;
  workingPhoto = true;
  try {
    const room = chat || data.image ? 1 : 2;
    for (const file of files.slice(0, room)) {
      const { image, thumb } = await photoData(file);
      if (data.image) {
        data.image2 = image; data.thumb2 = thumb; data.pair = 'after';
      } else {
        data.image = image; data.thumb = thumb;
        if (!chat) data.captured = nowLocal();
        else data.pair = 'detail';
      }
      if (!chat) {
        if (event.target.id === 'camera' && !data.image2 && !data.text?.trim() && !data.when) data.autoAt = Date.now() + 6000;
        await locally({ draft: data });
      }
    }
    if (files.length > room) notice('Only the first ' + room + ' photo(s) were added.');
  } catch (err) { notice('Could not add the photo. ' + err.message); }
  finally { workingPhoto = false; refreshComposer(); schedulePhoto(); }
}
function speak(target) {
  if (recorder) return recorder.stop();
  const input = $(target === 'reply' ? '#replyText' : target === 'plan' ? '#planText' : '#note');
  const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!speech) {
    input.focus();
    return notice('Use the microphone on your keyboard to dictate.');
  }
  const original = input.value;
  const mic = document.querySelector('[data-act="speak"][data-id="' + target + '"]');
  recorder = new speech();
  recorder.lang = 'en-US';
  recorder.interimResults = true;
  recorder.onstart = () => { mic.innerHTML = icon('stop'); mic.classList.add('listening'); };
  recorder.onresult = event => {
    if (!input.isConnected) return;
    input.value = (original + ' ' + Array.from(event.results, r => r[0].transcript).join(' ')).trim();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  recorder.onend = () => { recorder = null; mic.innerHTML = icon('mic'); mic.classList.remove('listening'); };
  recorder.onerror = () => { input.focus(); notice('Use keyboard dictation or allow microphone access.'); };
  recorder.start();
}
Object.assign(actions, {
  close: closeSheet, tab: navigate, speak,
  pause: pausePhoto,
  settings() {
    openSheet('settings', 'Fuel Log', '<p>Signed in as <b>' + esc(fuel.name) + '</b></p>' +
      btn('profile', icon('target') + 'Targets & goals', 'secondary wide') +
      '<p class="sub">Days run from 4 am to 4 am in ' + esc(zone()) + '. Fuel records are stored in the WAG spreadsheet and visible to its editors.</p>' +
      btn('whoop', icon('heart') + 'WHOOP connection', 'secondary wide') +
      btn('signOut', 'Sign out on this device', 'secondary wide'));
  },
  signOut() {
    if (queue.length) return notice('Sync or discard the saved entries first.');
    if ((draft.text || draft.image) && !confirm('Discard the unsent draft and sign out?')) return;
    signOut();
  },
  log: () => sendLog(false), reply: () => sendLog(true),
  camera(target) { photoTarget = target; $('#camera').click(); },
  photos(target) { photoTarget = target; $('#photos').click(); },
  retry(id) { const q = queue.find(x => x.requestId === id); if (q) { delete q.error; cache({ queue }); drain(); } },
  editQueued(id) {
    const q = queue.find(x => x.requestId === id);
    if (!q) return;
    openSheet('queued', 'Saved entry', '<label for="savedText">Notes</label><textarea id="savedText" maxlength="2000">' + esc(q.text) + '</textarea>' +
      btn('resend', 'Save and retry', 'primary wide', id));
  },
  resend(id) {
    const q = queue.find(x => x.requestId === id);
    if (!q) return;
    q.text = $('#savedText').value;
    closeSheet();
    actions.retry(id);
  },
  drop(id) {
    if (!confirm('Discard this saved request?')) return;
    queue = queue.filter(q => q.requestId !== id);
    cache({ queue }); render();
  }
});
document.addEventListener('click', async event => {
  const element = event.target.closest('button[data-act]');
  if (!element || element.disabled) return;
  const action = actions[element.dataset.act];
  if (!action) return;
  if (element.closest('#composer') && element.dataset.act !== 'log') pausePhoto();
  try {
    const result = action(element.dataset.id, element);
    if (result instanceof Promise) {
      element.disabled = true;
      element.setAttribute('aria-busy', 'true');
      await result;
    }
  } catch (err) { notice(err.message); }
  finally {
    if (element.hasAttribute('aria-busy')) {
      element.disabled = false;
      element.removeAttribute('aria-busy');
    }
  }
});
document.addEventListener('focusin', event => { if (event.target.id === 'note') pausePhoto(); });
document.addEventListener('input', event => {
  const el = event.target;
  if (el.id === 'note' || el.id === 'replyText') {
    if (el.id === 'note') pausePhoto();
    const data = el.id === 'note' ? draft : reply;
    data.text = el.value;
    el.parentElement.querySelector('.submit').disabled = !(data.image || el.value.trim());
    if (data === draft) saveDraft();
  }
  if (el.id === 'query') { search = el.value; render(); }
});
document.addEventListener('submit', async event => {
  event.preventDefault();
  if (event.target.id === 'login') {
    key = $('#code').value.trim();
    if (!key) return;
    const button = event.target.querySelector('button');
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Opening journal';
    await start();
  }
  if (event.target.id === 'askForm') askFuel();
});
sheet.addEventListener('cancel', () => { panel = ''; });
sheet.addEventListener('click', e => {
  const rect = sheet.getBoundingClientRect();
  if (e.target === sheet && (e.clientY < rect.top || e.clientX < rect.left || e.clientX > rect.right)) closeSheet();
});
$('#camera').addEventListener('change', onPhoto);
$('#photos').addEventListener('change', onPhoto);
window.addEventListener('online', () => { drain(); refresh(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && key) { schedulePhoto(); refresh(); }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
start();

// Long-press the Capture tab to open the camera. iOS only lets a file input
// open from a touch handler, so the press arms on a timer and the camera opens
// on release.
let longPress = null;
function clearPress() {
  if (!longPress) return;
  clearTimeout(longPress.timer);
  longPress.button.classList.remove('armed');
  longPress = null;
}
tabs.addEventListener('touchstart', event => {
  const button = event.target.closest('.tab.capture');
  clearPress();
  if (!button || event.touches.length > 1) return;
  const touch = event.touches[0];
  longPress = { button, x: touch.clientX, y: touch.clientY, armed: false };
  longPress.timer = setTimeout(() => {
    if (!longPress) return;
    longPress.armed = true;
    button.classList.add('armed');
    navigator.vibrate?.(15);
  }, 450);
}, { passive: true });
tabs.addEventListener('touchmove', event => {
  const touch = event.touches[0];
  if (longPress && Math.hypot(touch.clientX - longPress.x, touch.clientY - longPress.y) > 12) clearPress();
}, { passive: true });
tabs.addEventListener('touchcancel', clearPress);
tabs.addEventListener('touchend', event => {
  if (!longPress) return;
  const armed = longPress.armed;
  clearPress();
  if (!armed) return;
  event.preventDefault(); // no click, so the tab doesn't also re-render
  photoTarget = '';
  $('#camera').click();
  if (view !== 'capture') navigate('capture');
});
tabs.addEventListener('contextmenu', event => { if (event.target.closest('.tab.capture')) event.preventDefault(); });
