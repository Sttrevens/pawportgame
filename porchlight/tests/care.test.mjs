import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as C from '../public/src/care.js';
import * as G from '../public/src/game.js';
import { createCareStore } from '../bridge/care-store.mjs';

const at = (day = 12, hour = 8, minute = 0) => new Date(2026, 10, day, hour, minute);
const plan = (over = {}) => ({ meals: [{ time: '08:00', portions: 2 }], roles: ['main', 'extra', 'extra'], extraLimit: 0, portionMs: 1000, ...over });
function setup(over = {}, now = at()) { const care = C.newCare(now); assert.equal(C.setPlan(care, plan(over), now), 'today'); return care; }
function feed(care, kind = 0, now = at(), id = String(care.day.records.length)) {
  const offered = C.offer(care, kind, now);
  assert.equal(offered.reason, undefined);
  C.recordServing(care, { ...offered, id, at: now.toISOString(), minute: C.minuteOf(now) }, offered.amount, now);
}

test('a full care day earns 20 once; one main food and no extras can get full marks', () => {
  const care = setup();
  feed(care); feed(care);
  assert.equal(care.totalEarned, 0, 'water is still pending');
  assert.equal(C.offer(care, 0, at()).reason, 'daily_limit');
  C.checkWater(care, at());
  assert.equal(C.progress(care).score, 100);
  assert.equal(care.totalEarned, 20);
  C.checkWater(care, at()); C.settle(care, at());
  assert.equal(care.totalEarned, 20);
});

test('meal and water tasks share due/completed rules; future meals never ask for an early feed', () => {
  const care = setup();
  assert.ok(C.tasks(care, at(12, 7)).every(t => !t.due));
  assert.equal(C.offer(care, 0, at(12, 7)).reason, 'not_due');
  assert.deepEqual(C.tasks(care, at()).map(t => t.due), [true, true]);
  C.checkWater(care, at());
  assert.deepEqual(C.tasks(care, at()).map(t => t.due), [true, false]);
  feed(care); feed(care);
  assert.ok(C.tasks(care, at()).every(t => t.done && !t.due));
});

test('food roles follow configuration: main food in hopper two follows the same rule', () => {
  const care = setup({ roles: ['extra', 'main', 'extra'], extraLimit: 1 });
  feed(care, 0);
  assert.equal(C.offer(care, 2, at()).reason, 'extra_limit', 'extras share their allowance');
  feed(care, 1);
  C.checkWater(care, at());
  assert.equal(care.totalEarned, 20);
  assert.equal(C.progress(care).main, 1);
});

test('late care still earns progress; extra clicks cannot improve its score', () => {
  const care = setup();
  feed(care, 0, at(12, 12)); feed(care, 0, at(12, 12)); C.checkWater(care, at(12, 12));
  assert.equal(care.day.reward, 18);
  assert.equal(C.offer(care, 0, at(12, 12)).reason, 'daily_limit');
});

test('virtual eating and bowl upgrades cannot reopen real feeding allowance', () => {
  const care = setup(); feed(care); feed(care);
  const game = G.newState(); G.addFood(game, 0, 1); game.up.bowl = 2;
  G.catchUp(game, 3600000, { hour: 12, day: '2026-11-12', bowlLight: true });
  assert.equal(G.bowlTotal(game), 0);
  assert.equal(C.offer(care, 0, at()).reason, 'daily_limit');
  assert.equal(C.progress(JSON.parse(JSON.stringify(care))).served, 2);
});

test('three care days unlock a visitor without photos, and spending does not remove progress', () => {
  const care = setup(), game = G.newState();
  for (let d = 12; d <= 14; d++) {
    C.advance(care, at(d)); feed(care, 0, at(d)); feed(care, 0, at(d)); C.checkWater(care, at(d));
    G.creditCare(game, 'home', care.totalEarned);
    G.creditCare(game, 'home', care.totalEarned);
  }
  assert.equal(care.totalEarned, 65);
  assert.equal(game.hearts, 65);
  assert.equal(G.meowdexCount(game), 0);
  assert.ok(G.unlocked(game, G.catById('pepper')));
  assert.ok(G.buy(game, 'blanket'));
  assert.equal(game.hearts, 50);
  assert.equal(game.earned, 65);
});

test('day rollover settles partial care and applies edited targets only on the new day', () => {
  const care = setup(); feed(care); C.checkWater(care, at());
  assert.equal(C.setPlan(care, plan({ meals: [{ time: '09:00', portions: 1 }] }), at()), 'tomorrow');
  assert.equal(C.progress(care).total, 2);
  C.advance(care, at(13, 9));
  assert.equal(care.totalEarned, 12);
  assert.equal(care.day.plan.meals[0].time, '09:00');
  assert.equal(C.progress(care).total, 1);
  C.advance(care, at(13, 9));
  assert.equal(care.totalEarned, 12);
});

test('real and virtual meowdex discoveries share two daily rewards, not two budgets', () => {
  const game = G.newState();
  G.tick(game, 0, { day: '2026-11-12', hour: 12 });
  G.keepReal(game, 'day');
  game.visitor = { id: 'miso', phase: 'eating', pose: 'eat', food: 0, shots: 0 };
  const second = G.shoot(game, 'bowl', { hour: 12 });
  assert.equal(second.hearts, 5);
  G.keepReal(game, 'dusk');
  assert.equal(game.hearts, 10);
  assert.equal(G.meowdexCount(game), 3, 'collection continues after the reward limit');
  G.tick(game, 0, { day: '2026-11-13', hour: 12 });
  G.keepReal(game, 'night');
  assert.equal(game.hearts, 15);
});

test('bridge record survives reload, blocks a second client, and counts a completed request once', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'porchlight-care-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'care.json');
  const store = await createCareStore(file, () => 'device');
  await store.action('plan', plan({ meals: [{ time: '00:00', portions: 1 }] }));
  const request = { channel: 1, durationMs: 1000, requestId: 'a'.repeat(32), bootId: 'boot' };
  assert.deepEqual(await store.begin(request), {});
  assert.equal((await store.begin({ ...request, requestId: 'b'.repeat(32) })).error, 'pending');
  assert.equal((await store.snapshot()).care.day.records.length, 0, 'sending is not completion');
  await store.observe(200, { requestId: request.requestId, bootId: 'boot', active: false, result: 'completed' });
  await store.action('water', {});
  const reloaded = await createCareStore(file, () => 'device');
  assert.equal((await reloaded.snapshot()).care.day.records.length, 1);
  assert.equal((await reloaded.begin(request)).replay, true);
  assert.equal((await reloaded.begin({ ...request, requestId: 'c'.repeat(32) })).error, 'daily_limit');
  const before = (await reloaded.snapshot()).care.totalEarned;
  await reloaded.action('water', {});
  assert.equal((await reloaded.snapshot()).care.totalEarned, before);
});

test('an unknown motor outcome blocks settlement until confirmed; simulator records stay separate', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'porchlight-care-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  let scope = 'device';
  const store = await createCareStore(path.join(folder, 'care.json'), () => scope);
  await store.action('plan', plan({ meals: [{ time: '00:00', portions: 1 }] }));
  await store.begin({ channel: 1, durationMs: 1000, requestId: 'd'.repeat(32), bootId: 'boot' });
  store.pending().begunAt -= 10000;
  await store.observe(502, {});
  assert.equal(store.pending().uncertain, true);
  await store.action('water', {});
  assert.equal((await store.snapshot()).care.totalEarned, 0);
  await store.action('resolve', { id: 'd'.repeat(32), amount: 1 });
  assert.equal((await store.snapshot()).care.day.records[0].source, 'manual');
  assert.ok((await store.snapshot()).care.totalEarned > 0);
  scope = 'simulator';
  assert.equal((await store.snapshot()).care.totalEarned, 0);
  assert.equal((await store.snapshot()).care.day.records.length, 0);
});
