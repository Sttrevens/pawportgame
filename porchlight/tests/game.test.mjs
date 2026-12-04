import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../public/src/game.js';

const env = (over = {}) => ({ hour: 12, day: '2026-11-11', temperatureC: 22, bowlLight: false, nestLight: false, ...over });
const night = (over = {}) => env({ hour: 22, ...over });
const run = (state, ms, e = env(), rng = () => 0.5) => { const events = []; for (let t = 0; t < ms; t += 250) events.push(...G.tick(state, 250, e, rng)); return events; };
// A cat already at the bowl, mid-meal, holding one pose.
const seat = (state, id, over = {}) => (state.visitor = { id, phase: 'eating', t: 0, pose: 'eat', poseLeft: 1e9, eaten: 0.2, liked: 0.2, food: 0, mixed: false, ending: 0, pets: 0, shots: 0, ...over });
const lcg = seed => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
// Enough meowdex photos on record for every cat to be around.
const everyone = state => { state.earned = 300; return state; };

test('nobody comes to an empty bowl', () => {
  const state = G.newState();
  assert.equal(run(state, 10 * 60 * 1000).length, 0);
  assert.equal(state.hearts, 0);
});

test('a serving brings a cat and builds bond without paying for more food', () => {
  const state = G.newState();
  G.addFood(state, 0, 1);
  const events = run(state, 90 * 1000);
  assert.deepEqual(events.map(e => e.type), ['arrive', 'empty', 'ate', 'left']);
  assert.equal(events[0].cat, 'miso', 'only Miso is around at the start');
  assert.equal(events[2].hearts, 0, 'care completion, not extra feeding, earns hearts');
  assert.ok(events.some(e => e.type === 'empty'));
  assert.equal(state.cats.miso.meals, 1);
  assert.ok(state.cats.miso.bond > 0);
});

test('a day has only so many servings, and a new day brings them back', () => {
  const state = G.newState();
  run(state, 250);
  assert.equal(G.rationsLeft(state), 6);
  G.addFood(state, 0, 1); G.addFood(state, 1, 0.5);
  assert.equal(G.rationsLeft(state), 4.5, 'a pour stopped half way costs half a serving');
  state.bowl = [0, 0, 0]; state.servedToday = 6;
  assert.equal(G.serveBlock(state, 0), 'no_rations');
  const events = run(state, 250, env({ day: '2026-11-12' }));
  assert.ok(events.some(e => e.type === 'day'));
  assert.equal(G.serveBlock(state, 0), null);
});

test('the bowl only takes what the motor delivered, and stops at capacity', () => {
  const state = G.newState();
  state.settings.daily = 99;
  G.addFood(state, 1, 0.4);
  assert.ok(Math.abs(state.bowl[1] - 0.4) < 1e-9);
  assert.ok(Math.abs(state.stock[1] - 11.6) < 1e-6);
  G.addFood(state, 0, 1);
  assert.equal(G.serveBlock(state, 0), 'bowl_full', 'the bowl holds 2');
  state.bowl = [0, 0, 0];
  for (let i = 0; i < 12; i++) G.addFood(state, 2, 1);
  assert.equal(state.stock[2], 0);
  assert.equal(G.serveBlock(state, 2), 'hopper_empty');
  G.refill(state, 2);
  assert.equal(state.stock[2], G.HOPPER_PORTIONS);
});

test('one photo fills one meowdex slot, the most particular it fits', () => {
  const state = G.newState();
  seat(state, 'miso');
  const a = G.shoot(state, 'bowl', env());
  assert.deepEqual([a.kept, a.isNew, a.kind, a.hearts], [true, true, 'fav', G.NEW_SHOT_HEARTS]);
  const b = G.shoot(state, 'bowl', env());
  assert.deepEqual([b.isNew, b.kind], [true, 'first'], 'the same frame then fills the plainer slot');
  state.visitor.shots = 0;
  const c = G.shoot(state, 'bowl', env());
  assert.deepEqual([c.isNew, c.hearts], [false, 0], 'a repeat does not pay');
  state.visitor.shots = 0; state.visitor.pose = 'yawn';
  assert.equal(G.shoot(state, 'bowl', env()).kind, 'yawn');
  assert.equal(G.meowdexCount(state), 3);
  assert.equal(state.hearts, 2 * G.NEW_SHOT_HEARTS, 'only two discoveries pay each day');
});

test('a cat sits through only a few clicks per visit', () => {
  const state = G.newState();
  seat(state, 'miso');
  assert.equal(G.patience(state, 'miso'), 2, 'a stranger sits through 2');
  let clicks = 0;
  while (G.shoot(state, 'bowl', env()).ok) clicks += 1;
  assert.equal(clicks, 3, 'two new photos made Miso curious, which bought one more');
  assert.equal(G.shoot(state, 'bowl', env()).reason, 'enough');
  assert.equal(G.shoot(G.newState(), 'bowl', env()).reason, 'nobody');
  const walking = G.newState();
  seat(walking, 'miso', { phase: 'arriving' });
  assert.equal(G.shoot(walking, 'bowl', env()).reason, 'nobody', 'still walking in');
});

test('the camera needs light, except for the cats worth catching in the dark', () => {
  const state = everyone(G.newState());
  seat(state, 'miso');
  const dark = G.shoot(state, 'bowl', night());
  assert.deepEqual([dark.kept, dark.reason], [false, 'dark']);
  assert.equal(G.shoot(state, 'bowl', night({ bowlLight: true })).kept, true);
  seat(state, 'pepper', { food: 1 });
  assert.equal(G.shoot(state, 'bowl', night()).kind, 'eyes');
  state.visitor.pose = 'lick';
  assert.equal(G.shoot(state, 'bowl', night({ bowlLight: true })).kind, 'nightlit');
});

test('a light coming on in the dark can scare a shy cat off, daylight never does', () => {
  const state = everyone(G.newState());
  seat(state, 'pepper');
  assert.equal(G.lightChanged(state, 'bowl', true, env(), () => 0).length, 0, 'already lit by day');
  assert.equal(G.lightChanged(state, 'bowl', true, night(), () => 0.99).length, 0);
  assert.equal(G.lightChanged(state, 'bowl', false, night({ bowlLight: true }), () => 0).length, 0, 'switching off is safe');
  const events = G.lightChanged(state, 'bowl', true, night(), () => 0);
  assert.equal(events[0].type, 'startled');
  assert.ok(events.some(e => e.type === 'ate'), 'what it ate still counts');
  assert.deepEqual([state.visitor.phase, state.visitor.bolt], ['leaving', true]);
  const stranger = G.startleChance(state, 'pepper', 'bowl');
  state.cats.pepper.bond = 60;
  assert.ok(G.startleChance(state, 'pepper', 'bowl') < stranger / 4, 'a cat that knows you stays');
});

test('care and new discoveries share visitor progression', () => {
  const state = G.newState();
  assert.equal(G.unlocked(state, G.catById('pepper')), false);
  G.creditCare(state, 'home', 50);
  seat(state, 'miso');
  assert.deepEqual(G.shoot(state, 'bowl', env()).events.filter(e => e.type === 'newcat'), []);
  const second = G.shoot(state, 'bowl', env());
  assert.deepEqual(second.events.filter(e => e.type === 'newcat'), [{ type: 'newcat', cat: 'pepper' }]);
  assert.equal(G.unlocked(state, G.catById('pepper')), true);
  assert.equal(G.MEOWDEX_SIZE, 36);
});

test('food, hour and the bowl light decide who comes', () => {
  const visits = (setup, e) => {
    const rng = lcg(7); const seen = {};
    for (let i = 0; i < 300; i++) {
      const state = everyone(G.newState());
      setup(state); state.nextVisit = 0;
      G.tick(state, 250, e, rng);
      seen[state.visitor.id] = (seen[state.visitor.id] || 0) + 1;
    }
    return id => seen[id] || 0;
  };
  const freeze = state => G.addFood(state, 1, 1);
  const lit = visits(freeze, night({ bowlLight: true }));
  const unlit = visits(freeze, night());
  assert.ok(lit('inky') > 3 * lit('pepper'), 'Inky comes to a lit bowl');
  assert.ok(unlit('pepper') > 1.5 * unlit('inky'), 'Pepper comes to a dark one');
  assert.equal(lit('tofu') + unlit('tofu'), 0, 'Tofu keeps to daylight');
  const treats = visits(state => G.addFood(state, 2, 1), env());
  assert.ok(treats('tofu') > 2 * treats('miso'));
  assert.equal(treats('pepper') + treats('inky'), 0);
  const mixed = visits(state => { G.addFood(state, 0, 1); G.addFood(state, 2, 1); }, env());
  const plain = visits(state => G.addFood(state, 0, 1), env());
  assert.ok(mixed('clem') > 120 && mixed('clem') > 5 * plain('clem'), 'Clementine comes for a mixed bowl');
});

test('with a blanket a fed cat may nap inside, and the nest camera needs the nest light', () => {
  const bare = G.newState();
  G.addFood(bare, 0, 1);
  assert.equal(run(bare, 90 * 1000, env(), () => 0).some(e => e.type === 'nap'), false, 'no blanket, no nap');

  const state = G.newState();
  state.up.blanket = 1;
  G.addFood(state, 0, 1);
  const events = run(state, 40 * 1000, env(), () => 0);
  assert.ok(events.some(e => e.type === 'nap'));
  assert.equal(state.napper.id, 'miso');
  assert.equal(G.shoot(state, 'nest', env()).reason, 'dark');
  const shot = G.shoot(state, 'nest', env({ nestLight: true }));
  assert.deepEqual([shot.isNew, shot.kind], [true, 'sleep']);
  assert.ok(run(state, 70 * 1000).some(e => e.type === 'woke'));
  assert.equal(state.napper, null);
});

test('the nest light can wake a napping cat', () => {
  const state = G.newState();
  state.napper = { id: 'tofu', left: 30000, pose: 'sleep', poseLeft: 5000, shots: 0 };
  assert.equal(G.lightChanged(state, 'nest', true, env(), () => 0.9).length, 0);
  assert.equal(G.lightChanged(state, 'nest', true, env(), () => 0)[0].type, 'startled');
  assert.equal(state.napper, null);
});

test('petting builds bond without creating an unlimited currency source', () => {
  const state = G.newState();
  assert.equal(G.pet(state).reason, 'no_cat');
  seat(state, 'miso');
  for (let i = 0; i < G.MAX_PETS; i++) assert.equal(G.pet(state).ok, true);
  assert.equal(G.pet(state).reason, 'enough');
  assert.equal(state.hearts, 0);
  assert.ok(state.cats.miso.bond > 0);
});

test('upgrades have two fixed-price levels', () => {
  const state = G.newState();
  assert.equal(G.buy(state, 'blanket'), false);
  state.hearts = 60;
  assert.equal(G.buy(state, 'blanket'), true);
  assert.equal(G.buy(state, 'blanket'), true);
  assert.equal(G.buy(state, 'blanket'), false, 'two levels and no more');
  assert.equal(state.hearts, 60 - 15 - 45);
  state.up.bowl = 2;
  assert.equal(G.capacity(state), 4);
});

test('a real cat on camera keeps the game cats away and can be photographed', () => {
  const state = G.newState();
  G.addFood(state, 0, 1);
  assert.equal(G.sighting(state, 'bowl', 20000)[0].type, 'sighting');
  assert.equal(G.sighting(state, 'bowl', 20000).length, 0, 'seen again, not announced again');
  assert.equal(run(state, 15000).length, 0);
  const shot = G.shoot(state, 'bowl', env());
  assert.deepEqual([shot.ok, shot.real, shot.kind, shot.hearts], [true, true, 'day', 5], 'a daytime photo fills the daytime slot');
  assert.equal(G.shoot(state, 'bowl', env()).kind, 'kibble', 'the next one fills the slot for the food in the bowl');
  const third = G.shoot(state, 'bowl', env());
  assert.deepEqual([third.kind, third.hearts], [undefined, 0], 'nothing left that this hour and food can fill');
  assert.equal(G.meowdexCount(state), 2);
  assert.ok(run(state, 30000).some(e => e.type === 'arrive'), 'once it has gone the game cats return');
});

test('the hint points at a photo that can be taken at this hour', () => {
  const state = G.newState();
  assert.deepEqual(G.nextGoal(state, env()), { cat: 'miso', kind: 'meet' });
  state.cats.miso.met = true;
  assert.deepEqual(G.nextGoal(state, env()), { cat: 'miso', kind: 'first' });
  for (const kind of ['first', 'fav', 'look']) state.cats.miso.shots[kind] = 1;
  assert.deepEqual(G.nextGoal(state, env()), { cat: 'miso', kind: 'yawn' }, 'no blanket yet, so not the nap');
  state.earned = 60;
  assert.deepEqual(G.nextGoal(state, night()), { cat: 'pepper', kind: 'meet' }, 'Pepper is out at night and not met yet');
  state.up.blanket = 1;
  assert.deepEqual(G.nextGoal(state, env()), { cat: 'miso', kind: 'sleep' });
});

test('time away: cats eat what was left, nobody takes photos', () => {
  const state = G.newState();
  G.addFood(state, 0, 1); G.addFood(state, 0, 1);
  const summary = G.catchUp(state, 3 * 3600 * 1000, env(), lcg(3));
  assert.equal(summary.meals, 2);
  assert.deepEqual(summary.eaters, ['miso']);
  assert.equal(summary.bowlEmpty, true);
  assert.equal(summary.hearts, 0);
  assert.equal(G.meowdexCount(state), 0);
  const empty = G.catchUp(G.newState(), 3600 * 1000, env());
  assert.deepEqual([empty.meals, empty.hearts], [0, 0]);
});

test('the real cat page fills from what the game knows, not from what the cat does', () => {
  const state = G.newState();
  assert.equal(G.realContext(state, env({ hour: 22, bowlLight: false })), null, 'a dark bowl gives no picture');
  const night = G.realContext(state, env({ hour: 22, bowlLight: true }));
  assert.equal(G.matchReal(state, night), 'night');
  G.addFood(state, 2, 1);
  const noon = G.realContext(state, env({ hour: 12 }));
  assert.equal(G.matchReal(state, noon), 'day');
  // A photo with no sighting goes to the camera roll with its context, to be added by hand.
  const loose = G.shoot(state, 'bowl', env({ hour: 12 }));
  assert.deepEqual([loose.ok, loose.reason], [false, 'nobody']);
  assert.equal(G.matchReal(state, loose.context), 'day');
  state.real.shots.day = 1;
  assert.equal(G.matchReal(state, noon), 'treats', 'the daytime slot is taken, so the food slot is next');
  assert.equal(G.shoot(state, 'nest', env({ nestLight: true })).context, null, 'the nest camera is not part of this page');
  G.creditCare(state, 'home', 55);
  const before = state.hearts;
  const events = G.keepReal(state, 'treats');   // the meowdex goes from 1 photo to 2, which is what Pepper waits for
  assert.equal(state.hearts, before + 5);
  assert.ok(events.some(e => e.type === 'newcat' && e.cat === 'pepper'), 'real photos count towards who turns up');
  assert.equal(G.keepReal(state, 'treats').length, 0);
  assert.equal(state.hearts, before + 5, 'a slot pays once');
});
