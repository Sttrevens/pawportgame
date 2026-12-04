// Rules only: no DOM, no network. The UI and the tests both drive this module.
//
// Care rewards and discoveries build the virtual porch. Real serving limits live in care.js.

export const FOODS = [
  { id: 'kibble', channel: 1 },
  { id: 'freeze', channel: 2 },
  { id: 'treats', channel: 3 }
];

// Each place on the cat house has one camera and one light strip.
export const PLACES = { bowl: { camera: 1, light: 2 }, nest: { camera: 2, light: 1 } };

// likes: index into FOODS, or null. mix: prefers a bowl holding two kinds.
// bands: when it visits. shy: chance a light coming on scares it off, as a stranger.
// light: at night, -1 keeps away from a lit bowl, 1 is drawn to one.
// needs: meowdex photos before it first turns up. shots: its page in the meowdex.
export const CATS = [
  { id: 'miso', likes: 0, bands: ['day', 'dusk', 'night'], shy: 0.08, light: 0, nap: 1, needs: 0, shots: ['first', 'fav', 'look', 'sleep', 'yawn', 'dusk'] },
  { id: 'pepper', likes: 1, bands: ['dusk', 'night'], shy: 0.7, light: -1, nap: 1, needs: 2, shots: ['first', 'fav', 'look', 'sleep', 'eyes', 'nightlit'] },
  { id: 'tofu', likes: 2, bands: ['day'], shy: 0.25, light: 0, nap: 1.6, needs: 5, shots: ['first', 'fav', 'look', 'sleep', 'peek', 'lick'] },
  { id: 'inky', likes: 1, bands: ['night'], shy: 0.35, light: 1, nap: 1, needs: 9, shots: ['first', 'fav', 'look', 'sleep', 'eyes', 'yawn'] },
  { id: 'clem', likes: null, mix: true, bands: ['day', 'dusk', 'night'], shy: 0.15, light: 0, nap: 1, needs: 11, shots: ['first', 'mixed', 'look', 'sleep', 'peek', 'lick'] }
];
// The real cat's page. A camera cannot tell what the cat is doing, so each slot is defined by
// what the game does know: the hour, the bowl light and what is in the bowl. Bowl camera only.
export const REAL_SHOTS = ['day', 'dusk', 'night', 'kibble', 'freeze', 'treats'];
const REAL_TEST = {
  day: c => c.band === 'day', dusk: c => c.band === 'dusk', night: c => c.band === 'night',
  kibble: c => c.foods[0], freeze: c => c.foods[1], treats: c => c.foods[2]
};
export const MEOWDEX_SIZE = CATS.reduce((sum, cat) => sum + cat.shots.length, 0) + REAL_SHOTS.length;

// What a photo has to show to count as each kind of shot. frame: see frameAt.
const SHOT_TEST = {
  yawn: f => f.place === 'bowl' && f.lit && f.pose === 'yawn',
  lick: f => f.place === 'bowl' && f.lit && f.pose === 'lick',
  look: f => f.place === 'bowl' && f.lit && f.pose === 'look',
  peek: f => f.place === 'nest' && f.lit && f.pose === 'peek',
  mixed: f => f.place === 'bowl' && f.lit && f.pose === 'eat' && f.mixed,
  fav: (f, cat) => f.place === 'bowl' && f.lit && f.pose === 'eat' && f.food === cat.likes,
  eyes: f => f.place === 'bowl' && !f.lit,
  nightlit: f => f.place === 'bowl' && f.lit && f.band === 'night',
  dusk: f => f.place === 'bowl' && f.lit && f.band === 'dusk',
  sleep: f => f.place === 'nest' && f.lit,
  first: f => f.place === 'bowl' && f.lit
};
// Most particular first: one photo fills one slot, the rarest it fits.
const SHOT_ORDER = Object.keys(SHOT_TEST);

export const BOND_STEPS = [0, 6, 16, 32, 56];
// Two levels each, fixed prices.
export const UPGRADES = { blanket: [15, 45], bowl: [45, 100], catnip: [45, 100] };
export const VISITOR_HEARTS = { miso: 0, pepper: 60, tofu: 150, inky: 225, clem: 300 };

export const HOPPER_PORTIONS = 12;
export const EAT_MS = 12000;            // munching time for one serving
export const MAX_PETS = 3;
export const NEW_SHOT_HEARTS = 5;
export const OFFLINE_CAP_MS = 8 * 3600 * 1000;
const WALK_MS = 2600;
const BOLT_MS = 900;
const TO_NEST_MS = 2000;
const NAP_MS = 60000;
const VISIT_MS = 12000;
const GUEST_MS = 20000;

export function newState(now = Date.now()) {
  return {
    v: 2, hearts: 0, earned: 0, discoveries: 0, careCredit: {}, careFeeds: [],
    bowl: [0, 0, 0], stock: FOODS.map(() => HOPPER_PORTIONS), empty: true,
    day: '', servedToday: 0,
    up: { blanket: 0, bowl: 0, catnip: 0 },
    cats: Object.fromEntries(CATS.map(cat => [cat.id, { bond: 0, meals: 0, met: false, shots: {} }])),
    visitor: null, napper: null, guest: null, nextVisit: 5000,
    real: { name: '', shots: {} },
    photos: {}, album: [],
    settings: { portionMs: 6000, daily: 6, nudge: false, sound: true, band: null, dayShift: 0 },
    lastSeen: now
  };
}

export const catById = id => CATS.find(cat => cat.id === id);
export const bowlTotal = state => state.bowl[0] + state.bowl[1] + state.bowl[2];
export const capacity = state => 2 + state.up.bowl;
export const rationsLeft = state => Math.max(0, state.settings.daily - state.servedToday);
export const band = hour => (hour >= 19 || hour < 6 ? 'night' : hour >= 17 ? 'dusk' : 'day');
export const isCold = env => typeof env.temperatureC === 'number' && env.temperatureC < 16;
// The bowl camera looks out at the porch, so daylight lights it. The nest is a closed box.
export const placeLit = (place, env) => (place === 'nest' ? Boolean(env.nestLight) : Boolean(env.bowlLight) || band(env.hour) !== 'night');
export const meowdexCount = state => CATS.reduce((sum, cat) => sum + Object.keys(state.cats[cat.id].shots).length, 0) + Object.keys(state.real.shots).length;
export const unlocked = (state, cat) => state.cats[cat.id].met || state.earned >= VISITOR_HEARTS[cat.id];
export function bondLevel(bond) {
  let level = 0;
  for (let i = 0; i < BOND_STEPS.length; i++) if (bond >= BOND_STEPS[i]) level = i;
  return level;
}
const levelOf = (state, id) => bondLevel(state.cats[id].bond);
// How many shutter clicks a cat sits through in one visit or one nap.
export const patience = (state, id) => 2 + Math.ceil(levelOf(state, id) / 2);
export function startleChance(state, id, place) {
  const cat = catById(id);
  const base = place === 'nest' ? Math.max(cat.shy, 0.3) : cat.shy;
  return base * (1 - 0.22 * levelOf(state, id));
}

export const upgradeCost = (id, level) => UPGRADES[id][level] ?? null;
export function buy(state, id) {
  const cost = upgradeCost(id, state.up[id]);
  if (cost === null || state.hearts < cost) return false;
  state.hearts -= cost; state.up[id] += 1;
  return true;
}

export function serveBlock(state, kind) {
  if (rationsLeft(state) < 0.5) return 'no_rations';
  // Progress arrives in many small steps, so a whole serving can sum to a hair under 1.
  if (state.stock[kind] < 0.999) return 'hopper_empty';
  if (bowlTotal(state) + 1 > capacity(state) + 1e-6) return 'bowl_full';
  return null;
}
// fraction: how much of the serving the motor actually delivered (1 = the whole run).
export function addFood(state, kind, fraction) {
  const amount = Math.max(0, Math.min(1, fraction));
  if (!amount) return;
  state.bowl[kind] += Math.min(amount, Math.max(0, capacity(state) - bowlTotal(state)));
  // Rounded so whole servings leave whole numbers, not 1e-15 either side of them.
  state.stock[kind] = Math.max(0, Math.round((state.stock[kind] - amount) * 1e6) / 1e6);
  state.servedToday = Math.round((state.servedToday + amount) * 1e6) / 1e6;
  state.empty = false;
}
export function refill(state, kind) { state.stock[kind] = HOPPER_PORTIONS; }

function gain(state, hearts) { state.hearts += hearts; state.earned += hearts; }
function discovery(state) {
  if ((state.discoveries || 0) >= 2) return 0;
  state.discoveries = (state.discoveries || 0) + 1;
  gain(state, NEW_SHOT_HEARTS);
  return NEW_SHOT_HEARTS;
}
export function creditCare(state, scope, total) {
  state.careCredit ||= {};
  const amount = Math.max(0, total - (state.careCredit[scope] || 0));
  const before = state.earned;
  gain(state, amount);
  state.careCredit[scope] = total;
  const events = [];
  newcomers(state, before, events);
  return { amount, events };
}
function addBond(state, id, amount, events) {
  const record = state.cats[id];
  const before = bondLevel(record.bond);
  record.bond += amount;
  const after = bondLevel(record.bond);
  if (after > before) events.push({ type: 'bond', cat: id, level: after });
}

const kindsInBowl = state => state.bowl.filter(amount => amount > 0.2).length;
const visitGap = rng => VISIT_MS * (0.7 + rng() * 0.6);
const eatPause = rng => 3000 + rng() * 2000;

function chooseCat(state, env, rng) {
  const now = band(env.hour);
  const options = CATS.filter(cat => unlocked(state, cat) && cat.bands.includes(now) && state.napper?.id !== cat.id);
  if (!options.length) return null;
  const mixed = kindsInBowl(state) >= 2;
  const weights = options.map(cat => {
    let weight = cat.likes !== null && state.bowl[cat.likes] > 0.05 ? 5 : 1;
    if (cat.mix) weight *= mixed ? 10 : 0.3;
    if (now === 'night' && cat.light) weight *= env.bowlLight ? (cat.light > 0 ? 3 : 0.2) : (cat.light > 0 ? 0.5 : 1);
    return weight;
  });
  let roll = rng() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < options.length; i++) { roll -= weights[i]; if (roll <= 0) return options[i]; }
  return options[options.length - 1];
}
// The pile a cat eats from: its favourite while there is any, then the biggest.
function pile(state, likes) {
  if (likes !== null && state.bowl[likes] > 0.001) return likes;
  let best = -1;
  for (let k = 0; k < 3; k++) if (state.bowl[k] > 0.001 && (best === -1 || state.bowl[k] > state.bowl[best])) best = k;
  return best;
}

function finishMeal(state, env, rng, events, startled) {
  const visitor = state.visitor;
  const record = state.cats[visitor.id];
  const cat = catById(visitor.id);
  if (visitor.eaten > 0.05) {
    const liked = visitor.liked > visitor.eaten / 2;
    const hearts = 0;
    record.meals += 1;
    events.push({ type: 'ate', cat: visitor.id, hearts, liked });
    addBond(state, visitor.id, 3 * visitor.eaten + 2 * visitor.liked, events);
  }
  visitor.pose = 'walk';
  if (startled) { visitor.phase = 'leaving'; visitor.bolt = true; visitor.t = BOLT_MS; return; }
  // Cats settle in the dark: a lit nest is less inviting. Cold air sends them in.
  const chance = (0.35 + 0.1 * levelOf(state, visitor.id) + (isCold(env) ? 0.25 : 0) - (env.nestLight ? 0.2 : 0)) * cat.nap;
  if (state.up.blanket > 0 && !state.napper && visitor.eaten > 0.05 && rng() < chance) {
    visitor.phase = 'toNest'; visitor.t = TO_NEST_MS;
    events.push({ type: 'nap', cat: visitor.id });
  } else { visitor.phase = 'leaving'; visitor.t = WALK_MS; }
}

function stepVisitor(state, dt, env, rng, events) {
  const visitor = state.visitor;
  visitor.t -= dt;
  if (visitor.phase === 'arriving') {
    if (visitor.t <= 0) { visitor.phase = 'eating'; visitor.pose = 'eat'; visitor.poseLeft = eatPause(rng); visitor.mixed = kindsInBowl(state) >= 2; }
  } else if (visitor.phase === 'eating') {
    const cat = catById(visitor.id);
    if (visitor.pose === 'eat') {
      const kind = pile(state, cat.likes);
      if (kind !== -1) {
        const bite = Math.min(dt / (EAT_MS * (1 + 0.25 * state.up.catnip)), state.bowl[kind], 1 - visitor.eaten);
        state.bowl[kind] -= bite; visitor.eaten += bite; visitor.food = kind;
        if (kind === cat.likes) visitor.liked += bite;
        if (state.bowl[kind] < 0.001) state.bowl[kind] = 0;
      }
    }
    visitor.poseLeft -= dt;
    const done = visitor.eaten >= 0.999 || bowlTotal(state) < 0.001;
    if (visitor.ending) {
      if (visitor.poseLeft <= 0) {
        if (visitor.ending === 1 && rng() < 0.4) { visitor.ending = 2; visitor.pose = 'yawn'; visitor.poseLeft = 1500; }
        else finishMeal(state, env, rng, events, false);
      }
    } else if (done) { visitor.ending = 1; visitor.pose = 'lick'; visitor.poseLeft = 1600; }
    else if (visitor.poseLeft <= 0) {
      if (visitor.pose !== 'eat') { visitor.pose = 'eat'; visitor.poseLeft = eatPause(rng); }
      // A cat that knows the player holds the look a little longer.
      else if (rng() < 0.6) { visitor.pose = 'look'; visitor.poseLeft = 1500 + 250 * levelOf(state, visitor.id); }
      else { visitor.pose = 'lick'; visitor.poseLeft = 1400; }
    }
  } else if (visitor.t <= 0) {
    if (visitor.phase === 'toNest') {
      state.napper = { id: visitor.id, left: NAP_MS * (1 + 0.5 * (state.up.blanket - 1)), pose: 'sleep', poseLeft: 5000 + rng() * 3000, shots: 0 };
    } else events.push({ type: 'left', cat: visitor.id });
    state.visitor = null; state.nextVisit = visitGap(rng);
  }
}

// env: { hour, day, temperatureC, bowlLight, nestLight }. Returns what happened, for the UI to tell.
export function tick(state, dt, env, rng = Math.random) {
  const events = [];
  if (env.day && env.day !== state.day) {
    const first = !state.day;
    state.day = env.day; state.servedToday = 0; state.discoveries = 0;
    if (!first) events.push({ type: 'day' });
  }
  if (state.guest) { state.guest.left -= dt; if (state.guest.left <= 0) state.guest = null; }
  const napper = state.napper;
  if (napper) {
    napper.left -= dt; napper.poseLeft -= dt;
    if (napper.left <= 0) { events.push({ type: 'woke', cat: napper.id }); state.napper = null; }
    else if (napper.poseLeft <= 0) {
      if (napper.pose === 'sleep') { napper.pose = 'peek'; napper.poseLeft = 2200; }
      else { napper.pose = 'sleep'; napper.poseLeft = 6000 + rng() * 4000; }
    }
  }
  if (state.visitor) stepVisitor(state, dt, env, rng, events);
  // A real cat at the bowl keeps the game's cats away.
  else if (bowlTotal(state) >= 0.25 && state.guest?.place !== 'bowl') {
    state.nextVisit -= dt;
    if (state.nextVisit <= 0) {
      const cat = chooseCat(state, env, rng);
      if (!cat) state.nextVisit = 5000;
      else {
        state.visitor = { id: cat.id, phase: 'arriving', t: WALK_MS, pose: 'walk', poseLeft: 0, eaten: 0, liked: 0, food: -1, mixed: false, ending: 0, pets: 0, shots: 0 };
        events.push({ type: 'arrive', cat: cat.id, first: !state.cats[cat.id].met });
        state.cats[cat.id].met = true;
      }
    }
  }
  if (!state.empty && bowlTotal(state) < 0.001) { state.empty = true; events.push({ type: 'empty' }); }
  return events;
}

export function pet(state) {
  const visitor = state.visitor;
  if (!visitor || visitor.phase !== 'eating') return { ok: false, reason: 'no_cat' };
  if (visitor.pets >= MAX_PETS) return { ok: false, reason: 'enough', cat: visitor.id };
  const events = [];
  visitor.pets += 1;
  addBond(state, visitor.id, 1, events);
  return { ok: true, cat: visitor.id, events };
}

// Call after a light has switched, with env as it was before the switch.
// A place going from dark to lit can scare off the cat that is in it.
export function lightChanged(state, place, on, env, rng = Math.random) {
  const events = [];
  if (!on || placeLit(place, env)) return events;
  if (place === 'bowl') {
    const visitor = state.visitor;
    if (visitor && visitor.phase === 'eating' && rng() < startleChance(state, visitor.id, place)) {
      events.push({ type: 'startled', cat: visitor.id, place });
      finishMeal(state, env, rng, events, true);
    }
  } else if (state.napper && rng() < startleChance(state, state.napper.id, place)) {
    events.push({ type: 'startled', cat: state.napper.id, place });
    state.napper = null;
  }
  return events;
}

// What a camera would catch right now, or null when no game cat is in its view.
export function frameAt(state, place, env) {
  const lit = placeLit(place, env);
  if (place === 'nest') return state.napper ? { cat: state.napper.id, place, pose: state.napper.pose, lit, band: band(env.hour) } : null;
  const visitor = state.visitor;
  if (!visitor || visitor.phase !== 'eating') return null;
  return { cat: visitor.id, place, pose: visitor.pose, lit, band: band(env.hour), food: visitor.food, mixed: visitor.mixed };
}
// Which meowdex slot a frame would fill. isNew: that slot is still empty.
export function matchShot(state, frame) {
  const cat = catById(frame.cat);
  const fits = SHOT_ORDER.filter(kind => cat.shots.includes(kind) && SHOT_TEST[kind](frame, cat));
  if (!fits.length) return null;
  const fresh = fits.find(kind => !state.cats[cat.id].shots[kind]);
  return { kind: fresh || fits[0], isNew: Boolean(fresh) };
}

export function shoot(state, place, env, now = Date.now()) {
  const frame = frameAt(state, place, env);
  if (!frame) {
    const guest = state.guest;
    const context = place === 'bowl' ? realContext(state, env) : null;
    if (!guest || guest.place !== place) return { ok: false, reason: 'nobody', context };
    const kind = matchReal(state, context);
    if (kind) { const before = state.hearts; guest.paid = true; const events = keepReal(state, kind, now); return { ok: true, real: true, kind, hearts: state.hearts - before, events }; }
    const hearts = 0;
    guest.paid = true;
    return { ok: true, real: true, hearts, context };
  }
  const subject = place === 'nest' ? state.napper : state.visitor;
  if (subject.shots >= patience(state, frame.cat)) return { ok: false, reason: 'enough', cat: frame.cat };
  subject.shots += 1;
  const match = matchShot(state, frame);
  if (!match) return { ok: true, kept: false, reason: 'dark', cat: frame.cat, frame };
  const events = [];
  const before = state.earned;
  const hearts = match.isNew ? discovery(state) : 0;
  if (match.isNew) state.cats[frame.cat].shots[match.kind] = now;
  addBond(state, frame.cat, match.isNew ? 4 : 1, events);
  if (match.isNew) newcomers(state, before, events);
  return { ok: true, kept: true, isNew: match.isNew, kind: match.kind, cat: frame.cat, hearts, frame, events };
}

// A cat that turns up because the meowdex just reached the count it waits for.
function newcomers(state, before, events) {
  for (const cat of CATS) if (VISITOR_HEARTS[cat.id] > before && VISITOR_HEARTS[cat.id] <= state.earned && !state.cats[cat.id].met) events.push({ type: 'newcat', cat: cat.id });
}

// What the game knew when the bowl camera took a picture. Null when the picture would be black.
export function realContext(state, env) {
  if (!placeLit('bowl', env)) return null;
  return { band: band(env.hour), foods: state.careFoods || state.bowl.map(amount => amount > 0.05) };
}
// The empty slot on the real cat's page that a picture taken in this context fills.
export function matchReal(state, context) {
  if (!context) return null;
  return REAL_SHOTS.find(kind => !state.real.shots[kind] && REAL_TEST[kind](context)) || null;
}
// Put a photo of the real cat in the meowdex. Called for a photo taken during a sighting,
// and for one the player picks from the camera roll.
export function keepReal(state, kind, now = Date.now()) {
  if (!REAL_SHOTS.includes(kind) || state.real.shots[kind]) return [];
  const events = [];
  const before = state.earned;
  state.real.shots[kind] = now;
  discovery(state);
  newcomers(state, before, events);
  return events;
}

// A camera saw a real cat. Nothing calls this on a real cat house yet: the
// detector is to come. The simulator's walk-in is the only caller today.
export function sighting(state, place, ms = GUEST_MS) {
  const fresh = !state.guest || state.guest.place !== place;
  state.guest = { place, left: ms, paid: fresh ? false : state.guest.paid };
  return fresh ? [{ type: 'sighting', place }] : [];
}

// The next photo worth trying for at this hour, for the hint line.
// What to try next. prefer: the cat in front of the camera, whose missing photos come first.
export function nextGoal(state, env, prefer = null, place = 'bowl') {
  const now = band(env.hour);
  const around = CATS.filter(cat => unlocked(state, cat) && cat.bands.includes(now));
  const reachable = kind => (kind === 'eyes' || kind === 'nightlit' ? now === 'night' : kind === 'dusk' ? now === 'dusk' : kind === 'sleep' || kind === 'peek' ? state.up.blanket > 0 : true);
  const missing = cat => cat.shots.find(shot => !state.cats[cat.id].shots[shot] && reachable(shot));
  const here = prefer && CATS.find(cat => cat.id === prefer);
  if (here) {
    // Only the photos that can be taken where the cat is now.
    const inNest = kind => kind === 'sleep' || kind === 'peek';
    const kind = here.shots.find(shot => !state.cats[here.id].shots[shot] && reachable(shot) && inNest(shot) === (place === 'nest'));
    if (kind) return { cat: here.id, kind };
  }
  const stranger = around.find(cat => !state.cats[cat.id].met);
  if (stranger) return { cat: stranger.id, kind: 'meet' };
  for (const cat of around) {
    const kind = missing(cat);
    if (kind) return { cat: cat.id, kind };
  }
  return null;
}

// Time passed with the game closed. Cats still eat what was left in the bowl.
// Nobody takes photos, and nothing happens once the bowl is empty.
export function catchUp(state, elapsedMs, env, rng = Math.random) {
  const span = Math.min(Math.max(0, elapsedMs), OFFLINE_CAP_MS);
  const before = { hearts: state.hearts, meals: CATS.map(cat => state.cats[cat.id].meals) };
  const events = [];
  for (let t = 0; t < span; t += 1000) {
    events.push(...tick(state, 1000, env, rng));
    if (state.empty && !state.visitor && !state.napper) break;
  }
  const eaters = CATS.filter((cat, i) => state.cats[cat.id].meals > before.meals[i]).map(cat => cat.id);
  return {
    awayMs: span, hearts: state.hearts - before.hearts, eaters,
    meals: CATS.reduce((sum, cat, i) => sum + state.cats[cat.id].meals - before.meals[i], 0),
    bowlEmpty: bowlTotal(state) < 0.001, events: events.filter(event => event.type === 'bond' || event.type === 'day')
  };
}
