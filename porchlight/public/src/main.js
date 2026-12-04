import * as G from './game.js';
import * as C from './care.js';
import { todayView, planView, careDate, careHint } from './care-view.js';
import { foods, cats, meet, bonds, shots, real, needsBlanket, upgrades, line, ui, careUI as T, filmingUI as F, recordingUI as R, socialUI as S } from './copy.js';
import { createDevice } from './device.js';
import { sceneSvg, catSvg, loafSvg, portraitSvg, faceSvg, GUEST_COAT, heartPath } from './art.js';
import { setSound, unlock, play } from './sound.js';
import { createIOSTransport } from './ios-transport.js';

const SAVE_KEY = 'porchlight.v2';
const $ = id => document.getElementById(id);
const iosHost = window.webkit?.messageHandlers?.porchlight;
const device = createDevice(iosHost ? await createIOSTransport(message => iosHost.postMessage(message)) : undefined);
const params = new URLSearchParams(location.search);

// ---------- state ----------
function load(key = SAVE_KEY) {
  const fresh = G.newState();
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && saved.v === 2) {
      return { ...fresh, ...saved, up: { ...fresh.up, ...saved.up }, real: { ...fresh.real, ...saved.real }, cats: { ...fresh.cats, ...saved.cats }, settings: { ...fresh.settings, ...saved.settings } };
    }
  } catch { /* start over */ }
  return fresh;
}
const state = load();
let saveKey = SAVE_KEY, activeScope = null, careData = null, careError = '', careBusy = false, selectedFood = 0;
let resetting = false;
const save = () => { if (resetting) return; state.lastSeen = Date.now(); try { localStorage.setItem(saveKey, JSON.stringify(state)); } catch { /* storage full: keep playing */ } };

let bridge = { mode: 'simulator', target: null, reachable: true, ssid: '', cameraTwo: true };
let lightsOn = [false, false];           // [nest light, bowl light], as the board reports them
let lightsKnown = false;
let air = null;                          // last good AHT20 reading
let pouring = null, pourProgress = 0;
let testing = null, testProgress = 0, testSeconds = 1, testMessage = '';
let recordingState = { active: false, saving: false, elapsed: 0, streams: [], clips: [], error: '' }, recordingBusy = false, recordingError = '';
let place = 'bowl';                      // which camera the viewfinder is on
let camState = 'off', stopWatch = null, frameUrl = null;
let sheet = null, sheetSig = '', resetArmed = false, linkWarn = '';
let visitingNeighbor = null;
const NEIGHBORS = [
  { id: 'lin', porch: 'Lin’s porch', cat: 'tofu', band: 'dusk', summary: 'Soft blanket and catnip pot by the dusk light.', status: 'Tofu is out by the bowl' },
  { id: 'ken', porch: 'Ken’s porch', cat: 'pepper', band: 'day', summary: 'Warm birch house with a soft blanket.', status: 'Pepper is watching from the fence' }
];
const sentPostcards = {};

const BAND_HOUR = { day: 12, dusk: 18, night: 22 };
const hour = () => (params.has('hour') ? Number(params.get('hour'))
  : bridge.mode === 'simulator' && state.settings.band ? BAND_HOUR[state.settings.band] : new Date().getHours());
const dayKey = () => careData?.care.day.date || C.dateKey(new Date());
const env = () => ({ hour: hour(), day: dayKey(), temperatureC: air ? air.temperatureC : null, bowlLight: lightsOn[1], nestLight: lightsOn[0] });
const name = id => cats[id].name;
const foodOf = kind => foods[G.FOODS[kind].id];
const realName = () => state.real.name || real.fallback;

const careNotifications = new Map();
function applyCare(data) {
  if (activeScope !== data.scope) {
    if (activeScope) save();
    activeScope = data.scope; saveKey = SAVE_KEY + ':' + activeScope;
    const imported = localStorage.getItem(saveKey) ? load(saveKey) : !localStorage.getItem(SAVE_KEY + '.migrated') ? load() : G.newState();
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, imported);
    localStorage.setItem(SAVE_KEY + '.migrated', '1');
  }
  careData = data;
  tell(G.tick(state, 0, env()));
  const credit = G.creditCare(state, data.scope, data.care.totalEarned);
  if (credit.amount) { say(T.earnToast(credit.amount)); bump(); play('chime'); tell(credit.events); }
  state.careFeeds ||= [];
  const ids = [];
  for (const record of data.care.day.records) {
    const id = data.care.day.date + ':' + record.id;
    ids.push(id);
    if (!state.careFeeds.includes(id)) G.addFood(state, record.kind, record.amount);
  }
  state.careFeeds = ids;
  state.careFoods = G.FOODS.map((_, kind) => data.care.day.records.at(-1)?.kind === kind);
  state.careReminded ||= {};
  const tasks = C.tasks(data.care, careDate(data));
  for (const task of tasks) {
    const key = data.care.day.date + ':' + task.id;
    if (task.done) { careNotifications.get(key)?.close(); careNotifications.delete(key); }
    if (!data.care.configured || !task.due || state.careReminded[key]) continue;
    state.careReminded[key] = true;
    const title = task.kind === 'meal' ? T.meal(task.time) : T.water;
    say(T.notify(title), true);
    const notification = notify(title, T.notify(title), 'porchlight-' + key);
    if (notification) careNotifications.set(key, notification);
  }
  state.careReminded = Object.fromEntries(Object.entries(state.careReminded).filter(([key]) => key.startsWith(data.care.day.date)));
  save();
}
let careSyncing = false;
async function syncCare() {
  if (careSyncing || careBusy) return;
  careSyncing = true;
  try { applyCare(await device.careState()); careError = ''; }
  catch { careError = T.offline; }
  finally { careSyncing = false; }
}
async function careAction(action, body = {}) {
  if (careBusy) return false;
  careBusy = true; careError = ''; render(true);
  try {
    const reply = await device.careAction(action, body);
    if (reply.status !== 200) { careError = T.blocks[reply.data.error] || T.invalidPlan; return false; }
    applyCare(reply.data);
    if (action === 'plan') say(reply.data.result === 'tomorrow' ? T.tomorrow : T.saved);
    return true;
  } catch { careError = T.offline; return false; }
  finally { careBusy = false; render(true); }
}

// ---------- small DOM helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  for (const child of children.flat()) if (child != null && child !== false) el.append(child);
  return el;
}
const svgBox = (viewBox, inner) => { const box = h('div'); box.innerHTML = `<svg viewBox="${viewBox}" aria-hidden="true">${inner}</svg>`; return box.firstChild; };
const heart = () => svgBox('0 0 16 16', `<path d="${heartPath}"/>`);
// SVG elements have no .hidden property, so the attribute is set directly.
const show = (el, on) => el.toggleAttribute('hidden', !on);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const again = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };
function pips(el, total, on) {
  const sig = total + ':' + on;
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.replaceChildren(...Array.from({ length: total }, (_, i) => h('i', { class: i < on ? 'on' : '' })));
}

// ---------- narration: what happened, one line at a time; otherwise what to try next ----------
const queue = [];
let lineTimer = 0;
function say(text, quiet = false) {
  if (!text || (quiet && (queue.length || lineTimer))) return;
  if (queue.length > 2) queue.shift();
  queue.push(text);
  if (!lineTimer) pump();
}
function pump() {
  lineTimer = 0;
  const el = $('line');
  if (!queue.length) { renderHint(); return; }
  el.classList.remove('hint');
  el.textContent = queue.shift();
  again(el, 'in');
  lineTimer = setTimeout(pump, 2400);
}
function hintText() {
  if (careData && (!careData.care.configured || careData.care.pending || C.tasks(careData.care, careDate(careData)).some(t => t.due))) return careHint(careData);
  if (G.meowdexCount(state) >= G.MEOWDEX_SIZE) return line.hintFull;
  const e = env();
  if (place === 'bowl' && state.guest?.place === 'bowl' && G.matchReal(state, G.realContext(state, e))) return line.realNow(realName());
  const napping = place === 'nest' && state.napper;
  const goal = G.nextGoal(state, e, napping ? state.napper.id : state.visitor ? state.visitor.id : null, napping ? 'nest' : 'bowl');
  if (goal) {
    if (goal.kind === 'meet') return meet[goal.cat];
    const cat = G.catById(goal.cat);
    return shots[goal.kind].clue(name(goal.cat), cat.likes === null ? '' : foodOf(cat.likes).lower);
  }
  const now = G.band(e.hour);
  const napShots = G.CATS.some(cat => G.unlocked(state, cat) && cat.bands.includes(now) && cat.shots.some(kind => (kind === 'sleep' || kind === 'peek') && !state.cats[cat.id].shots[kind]));
  return !state.up.blanket && napShots ? needsBlanket : line.hintNothing;
}
function renderHint() {
  if (lineTimer) return;
  const el = $('line');
  const text = hintText();
  if (el.textContent !== text || !el.classList.contains('hint')) { el.textContent = text; el.classList.add('hint'); again(el, 'in'); }
}
function floater(x, y, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  el.setAttribute('x', x); el.setAttribute('y', y); el.setAttribute('class', 'floater');
  el.textContent = text;
  $('floaters').append(el);
  setTimeout(() => el.remove(), 1400);
}
function bump() { again($('hearts-box'), 'bump'); }
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- scene ----------
const VISITOR_X = 530, VISITOR_Y = 286, OFFSTAGE_X = 910, DOOR_X = 236;
const SPOT = { bowl: [VISITOR_X - 18, VISITOR_Y - 86], nest: [186, 166] };
let shownVisitor = '', shownNapper = '';

function renderVisitor() {
  const visitor = visitingNeighbor
    ? { id: visitingNeighbor.cat, phase: 'eating', pose: 'look' }
    : state.visitor;
  const el = $('visitor');
  const key = visitor ? visitor.id + ':' + visitor.phase : '';
  if (key !== shownVisitor) {
    const wasId = shownVisitor.split(':')[0];
    shownVisitor = key;
    if (!visitor) { show(el, false); return; }
    if (el.hasAttribute('hidden') || wasId !== visitor.id) {
      $('visitor-art').innerHTML = catSvg(visitor.id);
      $('pet-button').setAttribute('aria-label', ui.aria.pet(name(visitor.id)));
      el.classList.remove('leaving', 'bolt', 'to-nest');
      show(el, true);
      el.style.transition = 'none';
      el.style.transform = `translate(${visitor.phase === 'arriving' ? OFFSTAGE_X : VISITOR_X}px, ${VISITOR_Y}px)`;
      void el.getBoundingClientRect();
      el.style.transition = '';
    }
    el.classList.toggle('leaving', visitor.phase === 'leaving');
    el.classList.toggle('bolt', visitor.phase === 'leaving' && Boolean(visitor.bolt));
    el.classList.toggle('to-nest', visitor.phase === 'toNest');
    const x = visitor.phase === 'leaving' ? OFFSTAGE_X : visitor.phase === 'toNest' ? DOOR_X : VISITOR_X;
    el.style.transform = `translate(${x}px, ${VISITOR_Y}px)`;
  }
  if (visitor) $('visitor-art').dataset.pose = visitor.phase === 'eating' ? visitor.pose : 'walk';
}

function renderScene() {
  const stage = $('stage');
  const now = visitingNeighbor ? visitingNeighbor.band : G.band(hour());
  const theme = 't-' + now;
  if (!stage.classList.contains(theme)) { stage.classList.remove('t-day', 't-dusk', 't-night'); stage.classList.add(theme); }
  stage.classList.toggle('nest-on', visitingNeighbor ? true : lightsOn[0]);
  stage.classList.toggle('bowl-on', visitingNeighbor ? true : lightsOn[1]);
  stage.classList.toggle('dim-bowl', now === 'night' && !lightsOn[1]);

  const room = G.capacity(state);
  document.querySelectorAll('.food').forEach((el, kind) => {
    const amount = visitingNeighbor ? (kind === 0 ? 1 : 0) : state.bowl[kind];
    el.style.ry = (amount > 0.02 ? 18 + 11 * Math.min(1, amount / room) : 0) + 'px';
  });
  document.querySelectorAll('.hopper-fill').forEach((el, kind) => {
    const full = Math.max(0, Math.min(1, state.stock[kind] / G.HOPPER_PORTIONS));
    el.setAttribute('y', 106 + 50 * (1 - full)); el.setAttribute('height', 50 * full);
  });
  show(document.querySelector('.catnip'), visitingNeighbor ? visitingNeighbor.id === 'lin' : state.up.catnip > 0);
  show(document.querySelector('.blanket-1'), visitingNeighbor ? true : state.up.blanket > 0);
  show(document.querySelector('.blanket-2'), state.up.blanket > 1);
  show(document.querySelector('.watcher'), !visitingNeighbor && G.CATS.some(cat => G.unlocked(state, cat) && !state.cats[cat.id].met));
  show($('pour'), !visitingNeighbor && pouring !== null);
  if (pouring !== null) $('pour').setAttribute('fill', `var(--food-${pouring})`);

  renderVisitor();
  const napper = visitingNeighbor ? '' : (state.napper ? state.napper.id : '');
  if (napper !== shownNapper) { shownNapper = napper; $('napper').innerHTML = napper ? loafSvg(napper) : ''; }
  if (state.napper && !visitingNeighbor) $('napper').dataset.pose = state.napper.pose;
}

// ---------- the viewfinder ----------
let shownFrame = '';
function renderFinder() {
  const e = env();
  const frame = G.frameAt(state, place, e);
  const guest = Boolean(state.guest && state.guest.place === place);
  const lit = G.placeLit(place, e);
  // The simulator paints its stand-in cat into the picture; a real camera shows the real one.
  const key = frame ? [frame.cat, frame.pose, frame.place, frame.lit].join() : '';
  if (key !== shownFrame) { shownFrame = key; $('finder-cat').innerHTML = frame ? portraitSvg(frame) : ''; }

  let who, what = '', total = 0, left = 0, isNew = false;
  if (frame) {
    const subject = place === 'nest' ? state.napper : state.visitor;
    total = G.patience(state, frame.cat);
    left = Math.max(0, total - subject.shots);
    who = name(frame.cat);
    what = !left ? ui.finder.enough : frame.lit ? ui.finder.pose[frame.pose] : place === 'bowl' ? ui.finder.darkEyes : ui.finder.dark;
    isNew = left > 0 && Boolean(G.matchShot(state, frame)?.isNew);
  } else if (guest) { who = realName(); isNew = place === 'bowl' && Boolean(G.matchReal(state, G.realContext(state, e))); }
  else if (place === 'bowl' && state.visitor && state.visitor.phase === 'arriving') who = ui.finder.coming;
  else who = !lit ? ui.finder.dark : place === 'bowl' ? ui.finder.nobodyBowl : ui.finder.nobodyNest;
  setText($('finder-who'), who);
  setText($('finder-what'), what);
  pips($('finder-pips'), total, left);
  show($('finder-new'), isNew);
  $('shutter').classList.toggle('ready', isNew);

  const lightOn = lightsOn[G.PLACES[place].light - 1];
  $('light').setAttribute('aria-pressed', lightOn);
  $('light').setAttribute('aria-label', place === 'bowl' ? ui.aria.bowlLight : ui.aria.nestLight);
  $('light').setAttribute('aria-busy', lightBusy);
  $('tab-bowl').setAttribute('aria-pressed', place === 'bowl');
  $('tab-nest').setAttribute('aria-pressed', place === 'nest');
  $('tab-bowl').classList.toggle('has-cat', Boolean((state.visitor && state.visitor.phase === 'eating') || state.guest?.place === 'bowl'));
  $('tab-nest').classList.toggle('has-cat', Boolean(state.napper));
}

function setPlace(next) {
  if (next === place) return;
  place = next;
  const stage = $('stage');
  stage.classList.toggle('at-bowl', place === 'bowl');
  stage.classList.toggle('at-nest', place === 'nest');
  $('cam-img').removeAttribute('src');
  play('click');
  startCamera();
  render();
}

// What the camera sees right now, as a small JPEG. null when there is no picture.
function snapshot() {
  const img = $('cam-img');
  if (!img.getAttribute('src') || !img.naturalWidth) return null;
  try {
    const canvas = h('canvas', { width: 240, height: 180 });
    const ctx = canvas.getContext('2d');
    if (img.classList.contains('flip')) { ctx.translate(240, 180); ctx.rotate(Math.PI); }
    ctx.drawImage(img, 0, 0, 240, 180);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch { return null; }
}
const shotBox = (src, frame) => {
  const box = h('div', { class: 'shot' }, src && h('img', { src, alt: '' }));
  if (frame) box.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 320 240" aria-hidden="true">${portraitSvg(frame)}</svg>`);
  return box;
};
// The new photo leaves the viewfinder and lands on the Meowdex button.
function flyPrint(src, frame) {
  const target = $('nav-meowdex');
  if (reducedMotion()) { again(target, 'pulse'); return; }
  const stage = $('interface');
  const s = stage.getBoundingClientRect(), k = s.width / stage.offsetWidth;
  const a = $('finder-window').getBoundingClientRect(), b = target.getBoundingClientRect();
  const el = shotBox(src, frame);
  el.className = 'print';
  el.style.cssText = `left:${(a.left - s.left) / k}px;top:${(a.top - s.top) / k}px;width:${a.width / k}px;height:${a.height / k}px`;
  stage.append(el);
  const dx = (b.left + b.width / 2 - a.left - a.width / 2) / k, dy = (b.top + b.height / 2 - a.top - a.height / 2) / k;
  const flight = el.animate([
    { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
    { transform: 'translate(-6px, 14px) scale(.86) rotate(-5deg)', opacity: 1, offset: 0.3 },
    { transform: 'translate(-6px, 14px) scale(.86) rotate(-5deg)', opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.1) rotate(8deg)`, opacity: 0.4 }
  ], { duration: 1100, easing: 'cubic-bezier(.4, 0, .3, 1)' });
  flight.onfinish = flight.oncancel = () => { el.remove(); again(target, 'pulse'); };
}

// context: what the game knew when the picture was taken, so it can go on the real cat's page later.
function addToRoll(src, context) {
  state.album.unshift({ src, at: Date.now(), context: context || null });
  state.album.length = Math.min(state.album.length, 9);
}
// Nobody may be watching when a real cat turns up, so one picture of each sighting is kept.
function keepSighting() {
  if (place !== 'bowl' || state.guest?.place !== 'bowl') return;
  const src = snapshot();
  if (!src) return;
  addToRoll(src, G.realContext(state, env()));
  save(); render();
}
function keepFromRoll(photo) {
  const kind = G.matchReal(state, photo.context);
  if (!kind) return;
  const before = state.hearts;
  const events = G.keepReal(state, kind);
  state.photos['real:' + kind] = { src: photo.src, at: photo.at };
  state.album = state.album.filter(other => other !== photo);
  say(line.shotNew(realName(), real.shots[kind].title, state.hearts - before));
  play('chime'); bump();
  tell(events);
  save(); render(true);
}

function shootNow() {
  const e = env();
  const subject = G.frameAt(state, place, e);
  const src = snapshot();
  if (!subject && !src) { again($('shutter'), 'dud'); play('dud'); return say(line.shotNoPicture, true); }
  const result = G.shoot(state, place, e);
  if (!result.ok && result.reason === 'enough') { again($('shutter'), 'dud'); play('dud'); return say(line.shotEnough(name(result.cat)), true); }
  again($('flash'), 'go'); again($('finder-window'), 'snap'); play('shutter');
  const [x, y] = SPOT[place];
  if (result.real && result.kind) {
    // The real cat, in a slot of its page that was still empty.
    state.photos['real:' + result.kind] = { src, at: Date.now() };
    say(line.shotNew(realName(), real.shots[result.kind].title, result.hearts));
    setTimeout(() => play('chime'), 120);
    flyPrint(src, null);
    if (result.hearts) { floater(x, y, '+' + result.hearts); bump(); }
    tell(result.events);
  } else if (!result.ok || result.real) {
    addToRoll(src, result.context);
    say(result.real ? line.shotReal(result.hearts) : line.shotRoll);
    if (result.hearts) { floater(x, y, '+' + result.hearts); bump(); play('heart'); }
  } else if (!result.kept) say(line.shotDark(name(result.cat)));
  else {
    const who = name(result.cat), title = shots[result.kind].title;
    if (result.isNew) {
      const frame = { cat: result.frame.cat, pose: result.frame.pose, place: result.frame.place, lit: result.frame.lit };
      state.photos[result.cat + ':' + result.kind] = { src, frame, at: Date.now() };
      say(line.shotNew(who, title, result.hearts));
      setTimeout(() => play('chime'), 120);
      flyPrint(src, frame);
    } else say(line.shotAgain(who, title));
    if (result.hearts) { floater(x, y, '+' + result.hearts); bump(); }
    tell(result.events);
  }
  save(); render();
}

// ---------- HUD and dock ----------
function build() {
  G.FOODS.forEach((food, kind) => {
    const button = h('button', { class: 'food-btn', type: 'button', style: `--dot: var(--food-${kind})`, onclick: () => { selectedFood = kind; openSheet('today'); } }, h('b', {}, foods[food.id].name), h('i'));
    const refill = h('button', { class: 'refill', type: 'button', hidden: true, onclick: () => { G.refill(state, kind); say(line.refilled(foods[food.id].name)); save(); render(); } }, ui.refilled);
    $('foods').append(h('div', {}, button, refill));
  });
  $('stop').textContent = ui.stop;
  $('today').onclick = () => openSheet('today');
  $('camera-videos').onclick = () => { openSheet('recordings'); syncRecordings(); };
  $('stop').onclick = () => device.stop().catch(() => {});
  $('nav-meowdex-name').textContent = ui.nav.meowdex;
  $('nav-porch-name').textContent = ui.nav.porch;
  $('nav-social-name').textContent = ui.nav.social;
  $('nav-link-name').textContent = ui.nav.link;
  $('nav-meowdex').onclick = () => openSheet('meowdex');
  $('nav-porch').onclick = () => openSheet('porch');
  $('nav-social').onclick = () => openSheet('social');
  $('nav-link').onclick = () => openSheet('link');
  $('visit-back').textContent = S.visitBack;
  $('visit-back').onclick = () => { visitingNeighbor = null; play('click'); render(true); };
  $('sheet-close').textContent = ui.close;
  $('sheet-close').onclick = $('scrim').onclick = () => openSheet(null);
  $('tab-bowl').textContent = ui.finder.bowl;
  $('tab-nest').textContent = ui.finder.nest;
  $('tab-bowl').setAttribute('aria-label', ui.aria.bowlView);
  $('tab-nest').setAttribute('aria-label', ui.aria.nestView);
  $('bowl-button').setAttribute('aria-label', ui.aria.bowlView);
  $('nest-button').setAttribute('aria-label', ui.aria.nestView);
  $('light-word').textContent = ui.finder.light;
  $('finder-new').textContent = ui.finder.isNew;
  $('shutter').setAttribute('aria-label', ui.aria.shutter);
  $('hearts-box').setAttribute('aria-label', ui.aria.hearts);
  $('rations').setAttribute('aria-label', ui.aria.servings);
  $('heart-icon').setAttribute('d', heartPath);
  $('rotate').textContent = ui.rotate;
}

function renderHud() {
  $('camera-videos').hidden = !iosHost;
  $('camera-videos').textContent = recordingState.active ? '● ' + clipTime(recordingState.elapsed) : recordingState.saving ? R.saving : R.open;
  $('camera-videos').classList.toggle('recording', recordingState.active);
  setText($('hearts'), String(Math.floor(state.hearts)));
  setText($('air'), !air ? ui.airNone : (G.isCold(env()) ? ui.airCold : ui.air)(air.temperatureC, air.humidityPct));
  const progress = careData && C.progress(careData.care);
  const rations = progress ? progress.left : 0;
  setText($('today-status'), careError || careHint(careData));
  $('today-progress').style.width = (progress?.score || 0) + '%';
  $('today').classList.toggle('complete', Boolean(progress?.complete));
  document.querySelectorAll('.food-btn').forEach((button, kind) => {
    const out = state.stock[kind] < 1;
    const offered = careData && C.offer(careData.care, kind, careDate(careData));
    setText(button.lastChild, !offered ? '—' : offered.reason === 'extra_limit' ? T.done : careData.care.day.plan.roles[kind] === 'main' ? T.mainRole : careData.care.day.plan.roles[kind] === 'off' ? T.offRole : T.extraRole);
    button.classList.toggle('out', out);
    button.classList.toggle('spent', pouring === null && Boolean(offered?.reason));
    button.classList.toggle('waiting', pouring !== null && pouring !== kind);
    button.setAttribute('aria-busy', pouring === kind);
    button.style.setProperty('--p', pouring === kind ? pourProgress : 0);
    button.nextSibling.hidden = !out;
  });
  const daily = progress?.total || 0;
  pips($('ration-pips'), daily <= 12 ? daily : 0, Math.round(rations));
  setText($('ration-text'), ui.servings(rations, daily));
  $('stop').hidden = pouring === null && testing === null;
  $('stop').style.setProperty('--i', pouring ?? testing ?? 0);

  setText($('meowdex-word'), ui.of(G.meowdexCount(state), G.MEOWDEX_SIZE));
  const costs = Object.keys(G.UPGRADES).map(id => G.upgradeCost(id, state.up[id])).filter(cost => cost !== null);
  setText($('porch-word'), costs.length ? ui.porchFrom(Math.min(...costs)) : ui.porchDone);
  $('nav-porch').classList.toggle('can-buy', costs.some(cost => state.hearts >= cost));
  setText($('social-word'), visitingNeighbor ? S.visitingBtn : S.word(NEIGHBORS.length));
  $('today').hidden = Boolean(visitingNeighbor);
  $('finder').hidden = Boolean(visitingNeighbor);
  $('visit-banner').hidden = !visitingNeighbor;
  if (visitingNeighbor) {
    setText($('visit-title'), S.visitTitle(visitingNeighbor.porch));
    setText($('visit-note'), S.visitNote);
  }
  const lost = bridge.mode === 'device' && !bridge.reachable;
  setText($('link-word'), bridge.mode === 'simulator' ? ui.link.simulated : lost ? ui.link.lost : ui.link.connected);
  $('link-word').classList.toggle('bad', lost);
  const title = ui.title;
  if (document.title !== title) document.title = title;
}

// ---------- sheets ----------
function realPage() {
  const taken = G.REAL_SHOTS.filter(kind => state.real.shots[kind]);
  const latest = taken.map(kind => state.photos['real:' + kind]).filter(Boolean).sort((a, b) => b.at - a.at)[0];
  const slots = G.REAL_SHOTS.map(kind => (state.real.shots[kind]
    ? h('figure', { class: 'slot' }, shotBox(state.photos['real:' + kind]?.src, null), h('figcaption', {}, real.shots[kind].title))
    : h('figure', { class: 'slot empty' }, h('div', { class: 'shot' }, real.shots[kind].clue), h('figcaption', {}, real.shots[kind].title))));
  return h('section', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', { class: 'real-face' }, latest && h('img', { src: latest.src, alt: '' })), h('div', {},
      h('h3', {}, realName(), h('em', {}, ui.of(taken.length, G.REAL_SHOTS.length))),
      h('p', {}, real.note))),
    h('div', { class: 'grid' }, slots));
}

function meowdexSheet() {
  const pages = G.CATS.map(cat => {
    const record = state.cats[cat.id];
    const face = svgBox('-60 -72 120 124', faceSvg(cat.id));
    if (!record.met) {
      return h('section', { class: 'page unmet' }, h('div', { class: 'page-head' }, face,
        h('div', {}, h('h3', {}, ui.unmet), h('p', { class: 'soft' }, G.unlocked(state, cat) ? meet[cat.id] : ui.locked(G.VISITOR_HEARTS[cat.id])))));
    }
    const level = G.bondLevel(record.bond);
    const from = G.BOND_STEPS[level], to = G.BOND_STEPS[level + 1];
    const progress = to === undefined ? 1 : Math.min(1, (record.bond - from) / (to - from));
    const taken = cat.shots.filter(kind => record.shots[kind]).length;
    const likes = cat.likes === null ? '' : foodOf(cat.likes).lower;
    const slots = cat.shots.map(kind => {
      const photo = state.photos[cat.id + ':' + kind];
      return record.shots[kind]
        ? h('figure', { class: 'slot' }, shotBox(photo?.src, photo?.frame), h('figcaption', {}, shots[kind].title))
        : h('figure', { class: 'slot empty' }, h('div', { class: 'shot' }, shots[kind].clue(name(cat.id), likes)), h('figcaption', {}, shots[kind].title));
    });
    return h('section', { class: 'page' },
      h('div', { class: 'page-head' }, face, h('div', {},
        h('h3', {}, name(cat.id), h('span', {}, bonds[level]), h('em', {}, ui.of(taken, cat.shots.length))),
        h('p', {}, cats[cat.id].notes[level] + ' ' + ui.sits(G.patience(state, cat.id))),
        h('div', { class: 'bond-bar' }, h('i', { style: `--p: ${progress}` })))),
      h('div', { class: 'grid' }, slots));
  });
  const roll = h('section', { class: 'page' }, h('h3', { class: 'roll-title' }, ui.roll),
    state.album.length
      ? h('div', { class: 'grid' }, state.album.map(photo => {
        const kind = G.matchReal(state, photo.context);
        return h('figure', { class: 'slot' }, shotBox(photo.src, null),
          kind && h('figcaption', {}, real.shots[kind].title),
          kind && h('button', { class: 'keep', type: 'button', onclick: () => keepFromRoll(photo) }, ui.addToMeowdex));
      }))
      : h('p', { class: 'soft' }, ui.rollEmpty));
  return [h('p', { class: 'soft' }, T.photoBudget(state.discoveries || 0)), realPage(), ...pages, roll];
}

function porchSheet() {
  const next = G.CATS.find(cat => !G.unlocked(state, cat));
  return [h('p', { class: 'soft' }, T.home), h('p', { class: 'care-growth' }, T.growth(state.earned, next && G.VISITOR_HEARTS[next.id])),
    h('div', { class: 'field' }, h('h3', {}, T.virtual), h('p', { class: 'hint' }, T.virtualBowl), h('div', { class: 'care-foods' }, G.FOODS.map((food, kind) => h('button', { type: 'button', onclick: () => {
      state.bowl[kind] += Math.min(1, Math.max(0, G.capacity(state) - G.bowlTotal(state))); state.empty = false; save(); openSheet(null);
    } }, foods[food.id].name)))),
    ...Object.keys(G.UPGRADES).map(id => {
    const level = state.up[id];
    const cost = G.upgradeCost(id, level);
    const marks = h('span', { class: 'pips' }, Array.from({ length: G.UPGRADES[id].length }, (_, i) => h('i', { class: i < level ? 'on' : '' })));
    const button = cost === null
      ? h('button', { class: 'buy done', type: 'button', disabled: true }, ui.done)
      : h('button', { class: 'buy', type: 'button', disabled: state.hearts < cost, 'aria-label': ui.aria.buy(upgrades[id].name, cost),
        onclick: () => { if (G.buy(state, id)) { say(upgrades[id].bought); play('chime'); save(); render(true); } } }, ui.buy, heart(), String(cost));
    return h('div', { class: 'up' }, h('div', {}, h('h3', {}, upgrades[id].name, marks), h('p', {}, cost === null ? upgrades[id].done : upgrades[id].does(level))), button);
  })];
}

function socialSheet() {
  const takenReal = G.REAL_SHOTS.filter(kind => state.real.shots[kind]);
  const latestRealKind = takenReal[0] || null;
  const latestReal = latestRealKind ? state.photos['real:' + latestRealKind] : null;
  const catLabel = realName();

  // Shared household care ledger (Direction B: reuses C.tasks directly as single source of truth)
  const care = careData?.care;
  const liveTasks = care ? C.tasks(care, careDate(careData)) : [];
  let mealIdx = 0;
  const sharedRows = liveTasks.map(task => {
    const isWater = task.kind === 'water';
    const who = isWater ? 'you' : (mealIdx++ === 0 ? 'Mom' : 'you');
    const detail = isWater
      ? (task.done ? 'Fresh water confirmed' : T.waterNote)
      : T.progress(Math.round(task.amount * 100) / 100, Math.round(task.target * 100) / 100);
    return h('div', { class: 'social-row' },
      h('span', { class: `care-check ${task.done ? 'done' : ''}` }, task.done ? '✓' : '○'),
      h('div', {}, h('b', {}, isWater ? T.water : T.meal(task.time)), h('small', {}, detail)),
      h('span', { class: 'who' }, task.done ? S.recordedBy(who) : T.due));
  });
  const sharedSection = h('section', { class: 'page' },
    h('div', { class: 'page-head', style: 'grid-template-columns:1fr' },
      h('div', {},
        h('h3', {}, S.sharedTitle, h('em', {}, S.sharedCount)),
        h('p', { class: 'soft' }, S.sharedHint))),
    h('div', { class: 'social-box' },
      ...sharedRows,
      h('div', { class: 'social-album' },
        h('div', { class: 'real-face' }, latestReal && h('img', { src: latestReal.src, alt: '' })),
        h('span', {}, S.sharedAlbum(catLabel, takenReal.length, G.REAL_SHOTS.length)))));

  // Friends' porches & Meowdex postcard sharing (Direction A: social play without extra feeding)
  const friendCards = NEIGHBORS.map(n => {
    const face = svgBox('-60 -72 120 124', faceSvg(n.cat));
    const sent = sentPostcards[n.id];
    const isHere = visitingNeighbor?.id === n.id;
    return h('div', { class: 'neighbor-card', 'data-neighbor': n.id },
      h('div', { class: 'neighbor-head' }, face, h('div', {},
        h('h4', {}, n.porch, h('span', {}, n.status)),
        h('p', {}, n.summary))),
      h('div', { class: 'neighbor-actions' },
        h('button', {
          class: 'keep', type: 'button', disabled: Boolean(sent),
          onclick: () => {
            sentPostcards[n.id] = { src: latestReal?.src || '', cat: catLabel, title: latestRealKind ? real.shots[latestRealKind].title : 'By day' };
            play('chime'); say(S.sentToast(n.porch)); render(true);
          }
        }, sent ? S.sharedBtn : S.shareBtn(catLabel)),
        h('button', {
          class: 'plain', type: 'button',
          onclick: () => {
            visitingNeighbor = n; openSheet(null); play('arrive');
            say(S.visitToast(n.porch, name(n.cat))); render(true);
          }
        }, isHere ? S.visitingBtn : S.visitBtn)),
      sent && h('div', { class: 'postcard-sent' },
        sent.src && h('img', { src: sent.src, alt: '' }),
        h('div', {}, h('b', {}, S.sharedBtn), h('span', {}, S.postcardMeta(sent.cat, sent.title)))));
  });
  const friendsSection = h('section', { class: 'page' },
    h('div', { class: 'page-head', style: 'grid-template-columns:1fr' },
      h('div', {},
        h('h3', {}, S.friendsTitle, h('em', {}, S.word(NEIGHBORS.length))),
        h('p', { class: 'soft' }, S.friendsHint))),
    ...friendCards);

  return [sharedSection, friendsSection];
}

function linkSheet() {
  const typed = $('address') ? $('address').value : '';
  const lost = bridge.mode === 'device' && !bridge.reachable;
  const where = (bridge.target || '').replace('http://', '');
  const story = bridge.mode === 'simulator' ? ui.link.simulatorState : lost ? ui.link.lostState(where) : ui.link.deviceState(where, bridge.ssid);
  const address = h('input', { id: 'address', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: ui.link.addressHint, value: typed || where });
  const connect = async (target, button) => {
    if (recordingBusy || recordingState.active || recordingState.saving) { linkWarn = R.connection; render(true); return; }
    if (testing !== null || pouring !== null) { linkWarn = F.finishFirst; render(true); return; }
    button.setAttribute('aria-busy', 'true');
    linkWarn = '';
    try {
      const reply = await device.setTarget(target);
      if (reply.status !== 200) linkWarn = T.blocks[reply.data.error] || ui.link.notLocal; else bridge = reply.data;
    } catch { linkWarn = line.unanswered; }
    lightsKnown = false;
    await syncCare();
    await syncDevice();
    startCamera();
    render(true);
  };
  const sound = h('input', { type: 'checkbox', onchange: event => { state.settings.sound = event.target.checked; setSound(state.settings.sound); unlock(); play('click'); save(); } });
  sound.checked = state.settings.sound;
  const nudge = h('input', { type: 'checkbox', onchange: async event => {
    if (event.target.checked && 'Notification' in window && Notification.permission !== 'granted') await Notification.requestPermission();
    const allowed = 'Notification' in window && Notification.permission === 'granted';
    state.settings.nudge = event.target.checked && allowed;
    linkWarn = event.target.checked && !allowed ? ui.link.nudgeDenied : '';
    save(); render(true);
  } });
  nudge.checked = state.settings.nudge;
  const time = (band, word) => h('button', { type: 'button', 'aria-pressed': String((state.settings.band || null) === band), onclick: async () => { state.settings.band = band; await careAction('clock', { minutes: band ? BAND_HOUR[band] * 60 : null }); save(); render(true); } }, word);
  const simulator = bridge.mode === 'simulator' && [
    h('div', { class: 'field' },
      h('label', {}, ui.link.timeLabel),
      h('p', { class: 'hint' }, ui.link.timeHint),
      h('div', { class: 'seg', role: 'group' }, time(null, ui.link.times.clock), time('day', ui.link.times.day), time('dusk', ui.link.times.dusk), time('night', ui.link.times.night)),
      h('button', { class: 'plain', type: 'button', onclick: async () => { await careAction('clock', { tomorrow: true }); step(); save(); } }, ui.link.skipDay)),
    h('div', { class: 'field' },
      h('button', { class: 'plain', type: 'button', onclick: async () => { await device.walkIn(); say(line.walkInSent); openSheet(null); setPlace('bowl'); } }, ui.link.walkIn),
      h('p', { class: 'hint' }, ui.link.walkInHint))
  ];
  return [
    h('div', { class: 'field' }, h('p', {}, story)),
    filmingEntry(),
    recordingEntry(),
    h('div', { class: 'field' },
      h('label', { for: 'address' }, ui.link.addressLabel),
      h('div', { class: 'inline' }, address, h('button', { class: 'go', type: 'button', onclick: event => address.value.trim() && connect(address.value.trim(), event.currentTarget) }, ui.link.connect)),
      h('div', { class: 'links' },
        h('button', { class: 'plain', type: 'button', onclick: event => connect('auto', event.currentTarget) }, ui.link.search),
        bridge.mode === 'device' && h('button', { class: 'plain', type: 'button', onclick: event => connect('simulator', event.currentTarget) }, ui.link.useSimulator)),
      linkWarn && h('p', { class: 'warn' }, linkWarn)),
    h('div', { class: 'field' },
      h('label', { for: 'cat-name' }, ui.link.nameLabel),
      h('p', { class: 'hint' }, ui.link.nameHint),
      h('div', { class: 'inline' }, h('input', { id: 'cat-name', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: 16, placeholder: real.fallback, value: state.real.name,
        onchange: event => { state.real.name = event.target.value.trim().slice(0, 16); save(); render(); } }))),
    h('div', { class: 'field' }, h('button', { class: 'plain', type: 'button', onclick: () => openSheet('plan') }, T.edit)),
    h('div', { class: 'field' }, h('label', { class: 'check' }, sound, ui.link.soundLabel), !iosHost && h('label', { class: 'check' }, nudge, ui.link.nudgeLabel)),
    simulator,
    h('div', { class: 'field' },
      h('button', { class: 'plain', type: 'button', onclick: () => { G.FOODS.forEach((_, kind) => G.refill(state, kind)); say(ui.link.refilledAll); save(); render(); } }, ui.link.refillAll),
      h('div', {}, h('button', { class: 'plain', type: 'button', onclick: () => {
        if (!resetArmed) { resetArmed = true; return render(true); }
        // Every later save (tab hidden, page closing, the tick) would write the old game back.
        const fresh = G.newState(); fresh.careCredit = { ...state.careCredit }; fresh.careFeeds = [...(state.careFeeds || [])]; fresh.discoveries = state.discoveries; fresh.day = state.day;
        resetting = true; localStorage.setItem(saveKey, JSON.stringify(fresh)); location.reload();
      } }, resetArmed ? T.resetYes : T.reset)))
  ].flat().filter(Boolean);
}

function filmingEntry() {
  return bridge.mode === 'device' && h('div', { class: 'field' },
    h('button', { class: 'go', type: 'button', onclick: () => openSheet('filming') }, F.title),
    h('p', { class: 'hint' }, F.hint));
}
function filmingSheet() {
  const busy = testing !== null || pouring !== null || careBusy;
  return [
    h('div', { class: 'field' }, h('p', {}, F.hint), h('p', { class: 'hint' }, F.notice)),
    h('div', { class: 'field' },
      h('label', { for: 'test-seconds' }, F.seconds),
      h('div', { class: 'inline' }, h('input', { id: 'test-seconds', type: 'number', inputmode: 'decimal', min: 1, max: 30, step: 0.5, value: testSeconds, disabled: busy,
        oninput: event => { testSeconds = Number(event.target.value); } }), h('span', {}, 'sec'))),
    h('div', { class: 'care-foods' }, G.FOODS.map((food, kind) => h('button', { type: 'button', disabled: busy || bridge.mode !== 'device', onclick: () => runTest(kind) },
      F.hopper(food.channel), h('small', {}, foods[food.id].name)))),
    h('p', { class: 'care-preview', role: 'status' }, testMessage || (testing === null ? F.ready : F.running(G.FOODS[testing].channel, Math.round(testProgress * 100)))),
    h('div', { class: 'care-actions' }, h('button', { class: 'go', type: 'button', onclick: stopTest }, F.stop)),
    recordingEntry()
  ].filter(Boolean);
}

const clipTime = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
function recordingEntry() {
  return iosHost && h('div', { class: 'field' }, h('button', { class: 'plain', type: 'button', onclick: () => { openSheet('recordings'); syncRecordings(); } }, R.title));
}
function recordingsSheet() {
  const busy = recordingBusy || recordingState.saving;
  return [
    h('div', { class: 'field' }, h('p', {}, R.hint), h('p', { class: 'hint' }, R.details)),
    h('div', { class: 'care-actions' }, h('button', { class: 'go', type: 'button', disabled: busy || !recordingState.active && bridge.mode !== 'device',
      onclick: () => recordingAction(recordingState.active ? 'stop' : 'start') }, busy ? R.saving : recordingState.active ? R.stop : R.start)),
    bridge.mode !== 'device' && h('p', { class: 'hint' }, R.connect),
    recordingState.active && h('div', { class: 'recording-status', role: 'status' }, h('b', { id: 'recording-clock' }, R.recording(clipTime(recordingState.elapsed))),
      ...recordingState.streams.map(stream => h('p', { id: 'recording-stream-' + stream.camera }, recordingStreamText(stream)))),
    (recordingError || recordingState.error) && h('p', { class: 'warn', role: 'status' }, recordingError || recordingState.error),
    h('p', { class: 'hint' }, R.files),
    ...recordingState.clips.map(clip => h('div', { class: 'recording-clip' }, h('b', {}, `${R.camera(clip.camera)}, ${clipTime(clip.duration)} (${(clip.bytes / 1048576).toFixed(1)} MB)`),
      h('p', {}, clip.name), h('button', { class: 'plain', type: 'button', disabled: busy || recordingState.active, onclick: () => recordingAction('share', { name: clip.name }) }, R.share))),
    !recordingState.clips.length && h('p', { class: 'hint' }, R.empty)
  ].filter(Boolean);
}
const recordingStreamText = stream => R.camera(stream.camera) + ': ' + (stream.error || (stream.frames ? R.frames(stream.frames) : R.waiting));
let recordingsSyncing = false;
async function syncRecordings() {
  if (!iosHost || recordingBusy || recordingsSyncing) return;
  recordingsSyncing = true;
  try { recordingState = await device.recordings(); recordingError = ''; }
  catch { recordingError = R.failed; }
  finally {
    recordingsSyncing = false; render();
    if ($('recording-clock')) setText($('recording-clock'), R.recording(clipTime(recordingState.elapsed)));
    for (const stream of recordingState.streams) if ($('recording-stream-' + stream.camera)) setText($('recording-stream-' + stream.camera), recordingStreamText(stream));
  }
}
async function recordingAction(action, body = {}) {
  if (recordingBusy) return;
  recordingBusy = true; recordingError = ''; render(true);
  try {
    const reply = await device.recordingAction(action, body);
    if (reply.status !== 200) recordingError = reply.data.error === 'device_required' ? R.connect : R.failed;
    else recordingState = reply.data;
  } catch { recordingError = R.failed; }
  finally { recordingBusy = false; render(true); }
}

const sheets = {
  recordings: { title: () => R.title, body: recordingsSheet, sig: () => JSON.stringify([recordingState.active, recordingState.saving, recordingState.streams.map(s => s.camera), recordingState.clips, recordingState.error, recordingBusy, recordingError, bridge.mode]) },
  today: { title: () => T.title, body: () => [filmingEntry(), ...todayView({ h, data: careData, selected: selectedFood, select: kind => { selectedFood = kind; render(true); }, serve, stop: () => device.stop().catch(() => { careError = line.unanswered; render(true); }), serving: pouring !== null, action: careAction, edit: () => openSheet('plan'), busy: careBusy || pouring !== null || testing !== null, error: careError })].filter(Boolean),
    sig: () => JSON.stringify([careData?.scope, careData?.minute, careData?.care, selectedFood, careBusy, careError, bridge.mode, testing]) },
  filming: { title: () => F.title, body: filmingSheet, sig: () => JSON.stringify([testing, Math.round(testProgress * 100), testMessage, bridge.mode, pouring, careBusy]) },
  plan: { title: () => T.plan, body: () => careData ? planView({ h, data: careData, save: async plan => { const ok = await careAction('plan', plan); if (ok) openSheet('today'); return ok; } }) : [h('p', {}, T.offline)], sig: () => activeScope },
  meowdex: { title: () => ui.nav.meowdex, body: meowdexSheet, wide: true,
    sig: () => JSON.stringify([G.CATS.map(cat => { const r = state.cats[cat.id]; return [r.met, G.bondLevel(r.bond), Math.floor(r.bond), Object.keys(r.shots).length]; }), G.meowdexCount(state), state.real.name, state.album.map(photo => photo.at).join(), G.band(hour()), state.bowl.map(amount => amount > 0.05)]) },
  porch: { title: () => ui.nav.porch, body: porchSheet, sig: () => JSON.stringify([state.up, state.earned, Object.keys(G.UPGRADES).map(id => state.hearts >= (G.upgradeCost(id, state.up[id]) ?? Infinity))]) },
  social: { title: () => S.title, body: socialSheet, wide: true, sig: () => JSON.stringify([state.real.name, state.real.shots, careData?.care?.day, sentPostcards, visitingNeighbor?.id]) },
  link: { title: () => ui.nav.link, body: linkSheet, sig: () => JSON.stringify([bridge.mode, bridge.target, bridge.reachable, bridge.ssid, state.settings.band]) }
};
function openSheet(which) {
  sheet = which; resetArmed = false; linkWarn = ''; sheetSig = '';
  $('sheet').hidden = $('scrim').hidden = !which;
  const wide = Boolean(which && sheets[which].wide);
  $('sheet').classList.toggle('wide', wide);
  $('stage').classList.toggle('sheet-open', Boolean(which));
  $('stage').classList.toggle('sheet-wide', wide);
  if (which) play('click');
  renderSheet(true);
  $('sheet-body').scrollTop = 0;
}
function renderSheet(force) {
  if (!sheet) return;
  if (sheet === 'plan' && $('sheet-body').querySelector('form') && sheetSig === activeScope) return;
  if (!force && document.activeElement?.closest('#sheet-body input')) return;
  const sig = sheets[sheet].sig();
  if (!force && sig === sheetSig) return;
  sheetSig = sig;
  setText($('sheet-title'), sheets[sheet].title());
  const scroll = $('sheet-body').scrollTop;
  $('sheet-body').replaceChildren(...sheets[sheet].body());
  $('sheet-body').scrollTop = scroll;
}

function render(forceSheet = false) { renderScene(); renderFinder(); renderHud(); renderHint(); renderSheet(forceSheet); }

// ---------- actions ----------
async function serve(kind, offered) {
  if (pouring !== null || testing !== null || careBusy || !careData) return;
  const current = C.offer(careData.care, kind, careDate(careData));
  if (current.reason) { careError = T.blocks[current.reason]; render(true); return; }
  pouring = kind; pourProgress = 0; careBusy = true; careError = '';
  say(line.pouring(foodOf(kind).lower)); render(true);
  let result;
  try {
    result = await device.serve(G.FOODS[kind].channel, current.durationMs, progress => { pourProgress = progress; render(); });
  } catch { result = { reason: 'unanswered' }; }
  pouring = null; pourProgress = 0; careBusy = false;
  await syncCare();
  if (result.reason === 'completed') say(line.served(foodOf(kind).lower));
  else {
    careError = T.blocks[result.reason] || (result.reason === 'stopped' ? line.servedPart(foodOf(kind).lower) : line.unanswered);
    say(careError);
  }
  save(); render(true);
}

async function runTest(kind) {
  if (testing !== null || pouring !== null || careBusy) return;
  if (bridge.mode !== 'device') { testMessage = F.connect; render(true); return; }
  if (!Number.isFinite(testSeconds) || testSeconds < 1 || testSeconds > 30) { testMessage = F.invalidSeconds; render(true); return; }
  testing = kind; testProgress = 0; testMessage = ''; render(true);
  let result;
  try { result = await device.testServe(G.FOODS[kind].channel, Math.round(testSeconds * 1000), progress => { testProgress = progress; render(); }); }
  catch { result = { reason: 'unanswered' }; }
  testing = null;
  testMessage = result.reason === 'completed' ? F.done : result.reason === 'stopped' ? F.stopped : T.blocks[result.reason] || line.unanswered;
  render(true);
}
async function stopTest() {
  testMessage = F.stopping; render(true);
  try {
    const reply = await device.stop();
    testMessage = reply.status === 200 ? F.stopped : line.unanswered;
  } catch { testMessage = line.unanswered; }
  render(true);
}

// Lights changed, by this app or by anything else that talks to the board.
function applyLights(next) {
  const before = env();
  const was = lightsOn;
  lightsOn = [Boolean(next[0]), Boolean(next[1])];
  if (!lightsKnown) { lightsKnown = true; return; }
  for (const where of ['bowl', 'nest']) {
    const i = G.PLACES[where].light - 1;
    if (was[i] !== lightsOn[i]) tell(G.lightChanged(state, where, lightsOn[i], before));
  }
}
let lightBusy = false;
async function toggleLight() {
  if (lightBusy) return;
  const where = place, channel = G.PLACES[where].light;
  const want = !lightsOn[channel - 1];
  lightBusy = true; renderFinder();
  try {
    const next = await device.setLight(channel, want);
    play('click');
    say(line.light[where][want ? 'on' : 'off'], true);
    applyLights(next);
  } catch { say(line.lightFailed); }
  lightBusy = false;
  save(); render();
}

function petCat() {
  const result = G.pet(state);
  if (result.ok) {
    play('purr');
    again($('visitor-art'), 'petted');
    tell(result.events); render();
  } else if (result.reason === 'enough') say(line.petEnough(name(result.cat)), true);
}

// ---------- what the rules report ----------
const notify = (title, body, tag) => {
  if (state.settings.nudge && document.hidden && 'Notification' in window && Notification.permission === 'granted') return new Notification(title, { body, tag });
};
function tell(events) {
  for (const event of events) {
    const who = event.cat ? name(event.cat) : '';
    if (event.type === 'arrive') {
      say(event.first ? line.arriveFirst(who) : line.arrive(who));
      play('arrive');

      if (place === 'nest' && !state.napper) setPlace('bowl');
    } else if (event.type === 'ate') {
      const cat = G.catById(event.cat);
      say(event.liked && cat.likes !== null ? line.ateLiked(who, foodOf(cat.likes).lower, event.hearts) : line.ate(who, event.hearts));
      if (event.hearts) { floater(...SPOT.bowl, '+' + event.hearts); bump(); play('heart'); }
    } else if (event.type === 'left') say(line.left(who), true);
    else if (event.type === 'nap') say(line.nap(who));
    else if (event.type === 'woke') say(line.woke(who), true);
    else if (event.type === 'bond') say(line.bond(who, event.level));
    else if (event.type === 'newcat') say(line.newcat);
    else if (event.type === 'startled') { say(line.startled(who, event.place)); play('startle'); }
    else if (event.type === 'day') say(careHint(careData));
    else if (event.type === 'sighting') { say(line.sighting(realName())); play('arrive'); setPlace(event.place); setTimeout(keepSighting, 2500); }
    else if (event.type === 'empty') bowlEmptied();
  }
}
function bowlEmptied() {
  say(line.empty);

}
// A real cat seen at a camera. The simulator calls this for its stand-in; a detector
// watching the real camera frames calls the same thing.
// ms: how long the sighting holds without being renewed. The rules' default suits a detector that reports once.
const sighting = (where = 'bowl', ms) => { tell(G.sighting(state, where, ms)); render(); };

// ---------- device sync ----------
async function refreshBridge() {
  bridge = await device.bridgeStatus();
}
async function syncDevice() {
  const [lights, reading] = await Promise.allSettled([device.lights(), device.environment()]);
  if (lights.status === 'fulfilled' && !lightBusy) applyLights(lights.value.on);
  air = reading.status === 'fulfilled' && reading.value.ready && typeof reading.value.temperatureC === 'number' ? reading.value : null;
}
// The simulator draws its camera pictures from what the game says is on the porch,
// and reports back when its stand-in cat is in front of a camera.
async function syncSimScene() {
  if (bridge.mode !== 'simulator') return;
  const scene = { bowl: G.bowlTotal(state) > 0.05 ? 1 : 0, blanket: state.up.blanket > 0, daylight: G.band(hour()) !== 'night' };
  const reply = await device.setScene(scene).catch(() => null);
  // Asked every second, so each answer only needs to hold for a few.
  if (reply && reply.guest) sighting(reply.guest, 3000);
}

function startCamera() {
  if (stopWatch) stopWatch();
  stopWatch = null; camState = 'off';
  const camera = G.PLACES[place].camera;
  const img = $('cam-img');
  img.classList.toggle('flip', camera === 2 && bridge.mode === 'device');
  renderCamNote();
  if (document.hidden) return;
  stopWatch = device.watch(camera, blob => {
    const url = URL.createObjectURL(blob);
    img.src = url;
    if (frameUrl) URL.revokeObjectURL(frameUrl);
    frameUrl = url;
  }, next => { if (next !== camState) { camState = next; renderCamNote(); } });
}
function renderCamNote() {
  const camera = G.PLACES[place].camera;
  const note = camState === 'live' ? '' : camState === 'stale' ? ui.camStale : camera === 2 && !bridge.cameraTwo ? ui.camTwoOff : ui.camOff;
  $('cam-note').hidden = !note;
  setText($('cam-note'), note);
}

// ---------- clock ----------
let last = Date.now();
function step() {
  const now = Date.now();
  const dt = now - last;
  last = now;
  if (dt > 5000) {
    // The tab was asleep. Same rules as being away.
    const wasEmpty = state.empty;
    const summary = G.catchUp(state, dt, env());
    tell(summary.events);
    if (!wasEmpty && summary.bowlEmpty) bowlEmptied();
  } else tell(G.tick(state, dt, env()));
  render();
}

function fit() {
  const fine = !iosHost && matchMedia('(pointer: fine)').matches;
  document.body.classList.toggle('immersive', !fine);
  if (!fine) {
    const frame = $('interface-frame'), panel = $('interface');
    const scale = Math.min(frame.clientWidth / 844, frame.clientHeight / 390);
    panel.style.setProperty('--ui-scale', scale);
    panel.style.width = `${frame.clientWidth / scale}px`;
    panel.style.height = `${frame.clientHeight / scale}px`;
    return;
  }
  $('interface').style.width = '';
  $('interface').style.height = '';
  const k = Math.min(innerWidth / 844, innerHeight / 390);
  const scale = fine ? Math.min(k * 0.94, 1.7) : k;
  $('stage').style.setProperty('--k', scale);
  $('stage').style.borderRadius = fine ? '' : '0';
}

async function boot() {
  $('scene').innerHTML = sceneSvg();
  build();
  fit();
  addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  // iOS can publish the notch/home-indicator insets after the first page layout.
  new ResizeObserver(fit).observe($('interface-frame'));
  setSound(state.settings.sound);
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  $('nest-button').addEventListener('click', () => setPlace('nest'));
  $('bowl-button').addEventListener('click', () => setPlace('bowl'));
  $('pet-button').addEventListener('click', petCat);
  document.querySelectorAll('.tap').forEach(el => el.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); el.dispatchEvent(new MouseEvent('click')); }
  }));
  $('tab-bowl').onclick = () => setPlace('bowl');
  $('tab-nest').onclick = () => setPlace('nest');
  $('light').onclick = toggleLight;
  $('shutter').onclick = shootNow;
  // A pointer click should not leave focus on a button, or Space would press it again
  // instead of taking a photo.
  document.addEventListener('click', event => { if (event.detail > 0) event.target.closest?.('button, .tap')?.blur(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sheet) return openSheet(null);
    if (event.key !== ' ' || event.repeat || sheet) return;
    if (event.target.closest?.('button, input, textarea, select, [tabindex]')) return;
    event.preventDefault();
    shootNow();
  });

  await refreshBridge().catch(() => {});
  await syncCare();
  await syncDevice();

  const away = Date.now() - state.lastSeen;
  if (away > 60000) { const summary = G.catchUp(state, away, env()); say(line.away(summary)); tell(summary.events); }
  last = Date.now();
  render();
  startCamera();
  await syncRecordings();

  setInterval(step, 250);
  if (iosHost) setInterval(syncRecordings, 1500);
  setInterval(syncSimScene, 1000);
  setInterval(async () => { await Promise.allSettled([syncDevice(), syncCare()]); render(); }, 3000);
  setInterval(async () => {
    const was = bridge.mode + bridge.reachable;
    await refreshBridge().catch(() => {});
    if (was !== bridge.mode + bridge.reachable) { lightsKnown = false; startCamera(); }
    render();
  }, 9000);
  setInterval(save, 5000);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (stopWatch) stopWatch(); stopWatch = null; } else startCamera(); });
  window.porchlight = { state, G, sighting, GUEST_COAT, openSheet };   // for poking at the game from the console
}
boot();
