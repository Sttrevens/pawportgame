// Runs the real bridge process twice: once on the simulator, once in front of a
// fake board that enforces the firmware's write rules (http_reply.h / feeding.h).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import { createDevice, FrameDecoder } from '../public/src/device.js';

const serverFile = fileURLToPath(new URL('../bridge/server.mjs', import.meta.url));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function startBridge(port, extra = {}) {
  const careFile = path.join(tmpdir(), `porchlight-care-test-${process.pid}-${port}.json`);
  await rm(careFile, { force: true });
  const child = spawn(process.execPath, [serverFile], { env: { ...process.env, PORT: String(port), PORCHLIGHT_CONFIG: path.join(tmpdir(), `porchlight-test-${port}.json`), CAT_HOME_URL: '', PORCHLIGHT_CARE_FILE: careFile, ...extra }, stdio: 'ignore' });
  child.once('exit', () => rm(careFile, { force: true }));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) { try { await fetch(base + '/bridge/status');
    await fetch(base + '/care/plan', { method: 'POST', body: JSON.stringify({ meals: [{ time: '00:00', portions: 6 }], roles: ['main', 'extra', 'extra'], extraLimit: 1, portionMs: 3000 }) });
    return { child, base }; } catch { await wait(100); } }
  child.kill(); throw new Error('bridge did not start');
}
// The page's fetch, as a browser would send it: same-origin writes carry Origin.
const browser = base => (url, options = {}) => fetch(base + url, { ...options, headers: { ...options.headers, ...(options.method && options.method !== 'GET' ? { Origin: base } : {}) } });

test('simulator: feed, lights, environment and camera follow the firmware contract', async t => {
  const { child, base } = await startBridge(5391, { CAT_HOME_URL: 'simulator' });
  t.after(() => child.kill());
  const device = createDevice(browser(base));
  assert.equal((await device.bridgeStatus()).mode, 'simulator');
  assert.equal((await device.testServe(1, 1000)).reason, 'device_required');

  const steps = [];
  const result = await device.serve(2, 1000, p => steps.push(p));
  assert.equal(result.reason, 'completed');
  assert.equal(result.served, 1);
  assert.ok(steps.length >= 2 && steps.at(-1) === 1);

  const status = await (await fetch(base + '/api/feed/status')).json();
  const post = body => fetch(base + '/api/feed', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cat-Home': '1' }, body: JSON.stringify(body) });
  const id = n => String(n).repeat(32);
  assert.equal((await (await post({ channel: 4, durationMs: 1000, requestId: id(1), bootId: status.bootId })).json()).error, 'invalid_parameters');
  assert.equal((await (await post({ channel: 1, durationMs: 1000, requestId: id(2), bootId: 'stale' })).json()).error, 'device_restarted');
  assert.equal((await post({ channel: 1, durationMs: 3000, requestId: id(3), bootId: status.bootId })).status, 200);
  assert.equal((await (await post({ channel: 2, durationMs: 1000, requestId: id(4), bootId: status.bootId })).json()).error, 'pending');
  await device.stop();
  assert.equal((await (await fetch(base + '/api/feed/status')).json()).result, 'stopped');

  assert.deepEqual(await device.setLight(2, true), [false, true]);
  assert.deepEqual(await device.setLight(1, true), [true, true]);
  const air = await device.environment();
  assert.equal(air.sensor, 'AHT20');
  assert.equal(typeof air.temperatureC, 'number');

  for (const camera of [1, 2]) {
    const blob = await new Promise((resolve, reject) => { const stop = device.watch(camera, b => { stop(); resolve(b); }, () => {}); setTimeout(() => { stop(); reject(new Error('no frame')); }, 4000); });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 2)], [0xff, 0xd8], 'a JPEG');
  }
  const cross = await fetch(base + '/api/feed/stop', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cat-Home': '1', Origin: 'http://evil.example' }, body: '{}' });
  assert.equal(cross.status, 403);
});

test('device mode: writes reach the board in the form its firmware accepts', async t => {
  const seen = [];
  const feed = { active: false, requestId: '', result: 'idle', until: 0, durationMs: 0 };
  const lights = [false, false];
  const board = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close' }); res.end(JSON.stringify(body)); };
    const feedState = () => {
      if (feed.active && Date.now() >= feed.until) { feed.active = false; feed.result = 'completed'; }
      return { supported: true, bootId: 'boot-A', ready: true, active: feed.active, durationMs: feed.durationMs, remainingMs: feed.active ? feed.until - Date.now() : 0, requestId: feed.requestId, result: feed.result, maxDurationMs: 30000 };
    };
    if (req.method !== 'GET') {
      seen.push({ url: req.url, origin: req.headers.origin, marker: req.headers['x-cat-home'], type: req.headers['content-type'], size: raw.length });
      // The firmware's rules for a write.
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return json(403, { error: 'invalid_origin' });
      if (req.headers['x-cat-home'] !== '1' || raw.length > 384) return json(400, { error: 'invalid_parameters' });
    }
    if (req.url === '/api/device') return json(200, { product: 'cat-home', role: 'main', id: 'aa:bb', discoveryVersion: 1, ip: '127.0.0.1', ssid: 'TestNet', peer: { id: 'cc:dd', role: 'camera', online: false, ip: '' } });
    if (req.url === '/api/feed/status') return json(200, feedState());
    if (req.url === '/api/feed' && req.method === 'POST') {
      const body = JSON.parse(raw);
      if (body.bootId !== 'boot-A') return json(409, { error: 'device_restarted' });
      Object.assign(feed, { active: true, requestId: body.requestId, result: 'running', until: Date.now() + body.durationMs, durationMs: body.durationMs });
      return json(200, feedState());
    }
    if (req.url === '/api/lights') return json(200, { supported: true, ready: true, bootId: 'boot-A', lights: lights.map((on, i) => ({ channel: i + 1, on })) });
    if (req.url.startsWith('/api/lights/') && req.method === 'PUT') { lights[Number(req.url.at(-1)) - 1] = JSON.parse(raw).on; return json(200, { lights: lights.map((on, i) => ({ channel: i + 1, on })) }); }
    if (req.url === '/api/environment') return json(200, { supported: true, sensor: 'AHT20', ready: true, temperatureC: 21.5, humidityPct: 48, sampleAgeMs: 100, sequence: 3, error: '' });
    json(404, { error: 'not_found' });
  });
  await new Promise(resolve => board.listen(0, '127.0.0.1', resolve));
  const boardUrl = `http://127.0.0.1:${board.address().port}`;
  const { child, base } = await startBridge(5392, { CAT_HOME_URL: boardUrl, PORCHLIGHT_ALLOW_LOOPBACK: '1', PORCHLIGHT_LOST_AFTER_MS: '0' });
  t.after(() => { child.kill(); board.close(); });

  const device = createDevice(browser(base));
  const status = await device.bridgeStatus();
  assert.deepEqual([status.mode, status.reachable, status.ssid, status.cameraTwo], ['device', true, 'TestNet', false]);
  await device.careAction('plan', { meals: [{ time: '00:00', portions: 6 }], roles: ['main', 'extra', 'extra'], extraLimit: 1, portionMs: 1000 });

  const result = await device.serve(1, 1000);
  assert.equal(result.reason, 'completed');
  assert.deepEqual(await device.setLight(2, true), [false, true]);
  assert.equal((await device.environment()).temperatureC, 21.5);
  assert.ok(seen.length >= 2);
  for (const write of seen) {
    assert.equal(write.origin, undefined, 'the browser Origin must not reach the board');
    assert.equal(write.marker, '1');
    assert.equal(write.type, 'application/json');
    assert.ok(write.size <= 384);
  }
  assert.equal((await fetch(base + '/sim/scene', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404, 'no simulator behind a real board');
  assert.equal((await fetch(base + '/cam2/camera/capture')).status, 503);

  const careBefore = (await (await fetch(base + '/care')).json()).care;
  // Hopper 3 is an extra, and this exceeds its ordinary allowance and portion size.
  assert.equal((await device.serve(3, 1100)).reason, 'portion_limit');
  for (let take = 0; take < 2; take++) assert.equal((await device.testServe(3, 1100)).reason, 'completed');
  assert.deepEqual((await (await fetch(base + '/care')).json()).care, careBefore);

  // Board goes away: the game is told, and nothing is served.
  await new Promise(resolve => { board.closeAllConnections(); board.close(resolve); });
  assert.equal((await device.serve(1, 1000)).served, 0);
  assert.equal((await device.bridgeStatus()).reachable, false);
});

test('device mode: a main board that misses requests does not hide the second camera', async t => {
  let down = false;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const camera = http.createServer((req, res) => {
    if (req.url === '/api/camera/capture') { res.writeHead(200, { 'Content-Type': 'image/jpeg', Connection: 'close' }); return res.end(jpeg); }
    res.writeHead(404, { Connection: 'close' }); res.end();
  });
  await new Promise(resolve => camera.listen(0, '127.0.0.1', resolve));
  const main = http.createServer((req, res) => {
    if (down) return req.socket.destroy();
    const json = body => { res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' }); res.end(JSON.stringify(body)); };
    if (req.url === '/api/device') return json({ product: 'cat-home', role: 'main', id: 'aa:bb', ip: '127.0.0.1', ssid: 'TestNet', peer: { id: 'cc:dd', role: 'camera', online: true, ip: `127.0.0.1:${camera.address().port}` } });
    json({ supported: true, lights: [] });
  });
  await new Promise(resolve => main.listen(0, '127.0.0.1', resolve));
  const { child, base } = await startBridge(5393, { CAT_HOME_URL: `http://127.0.0.1:${main.address().port}`, PORCHLIGHT_ALLOW_LOOPBACK: '1' });
  t.after(() => { child.kill(); main.close(); camera.close(); });
  const status = async () => (await fetch(base + '/bridge/status')).json();
  const capture = async () => { const reply = await fetch(base + '/cam2/camera/capture'); return [reply.status, (await reply.arrayBuffer()).byteLength]; };

  assert.equal((await status()).cameraTwo, true);
  assert.deepEqual(await capture(), [200, 4]);

  down = true;
  assert.equal((await fetch(base + '/api/lights')).status, 502, 'the failed request itself is reported');
  assert.deepEqual(await capture(), [200, 4], 'the camera is still reached at its last known address');
  const during = await status();
  assert.deepEqual([during.reachable, during.cameraTwo], [true, true], 'one missed request is not a lost board');

  down = false;
  assert.equal((await fetch(base + '/api/lights')).status, 200);
  assert.equal((await status()).reachable, true);
});

test('bridge refuses to relay to public addresses', async () => {
  const { localDeviceUrl } = await import('../bridge/server.mjs');
  assert.equal(localDeviceUrl('192.168.0.3'), 'http://192.168.0.3');
  assert.equal(localDeviceUrl('cat-home.local'), 'http://cat-home.local');
  assert.equal(localDeviceUrl('http://example.com'), null);
  assert.equal(localDeviceUrl('https://192.168.0.3'), null);
  assert.equal(localDeviceUrl('127.0.0.1:80'), null);
});

test('care loop: bridge finishes a feed without a watching tab and enforces shared limits', async t => {
  const { child, base } = await startBridge(5394, { CAT_HOME_URL: 'simulator' });
  t.after(() => child.kill());
  const post = (url, body) => browser(base)(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cat-Home': '1' }, body: JSON.stringify(body) });
  await post('/care/plan', { meals: [{ time: '00:00', portions: 2 }], roles: ['main', 'extra', 'extra'], extraLimit: 1, portionMs: 1000 });
  const status = await (await fetch(base + '/api/feed/status')).json();
  const body = (channel, n) => ({ channel, durationMs: 1000, requestId: String(n).repeat(32), bootId: status.bootId });
  const record = async () => (await (await fetch(base + '/care')).json()).care;
  const finish = async count => {
    for (let i = 0; i < 40; i++) { if ((await record()).day.records.length === count) return; await wait(100); }
    assert.fail('the bridge did not finish the care record');
  };
  assert.equal((await post('/api/feed', body(2, 1))).status, 200);
  assert.equal((await (await post('/api/feed', body(1, 2))).json()).error, 'pending');
  await finish(1); // No browser feed-status polling: the bridge records completion itself.
  assert.equal((await (await post('/api/feed', body(3, 3))).json()).error, 'extra_limit');
  assert.equal((await post('/api/feed', body(1, 4))).status, 200);
  await finish(2);
  await post('/care/water', {});
  const earned = (await record()).totalEarned;
  assert.ok(earned > 0);
  await post('/care/water', {});
  assert.equal((await record()).totalEarned, earned);
  assert.equal((await (await post('/api/feed', body(1, 4))).json()).replay, true);
  assert.equal((await (await post('/api/feed', body(1, 5))).json()).error, 'daily_limit');
  assert.equal((await record()).day.records.length, 2);
});

test('frame decoder handles frames split across chunks', () => {
  const frame = bytes => { const out = new Uint8Array(4 + bytes.length); new DataView(out.buffer).setUint32(0, bytes.length); out.set(bytes, 4); return out; };
  const a = frame(new Uint8Array([1, 2, 3, 4, 5])), b = frame(new Uint8Array([9, 8, 7, 6]));
  const all = new Uint8Array([...a, ...b]);
  const decoder = new FrameDecoder();
  const got = [...decoder.push(all.slice(0, 3)), ...decoder.push(all.slice(3, 11)), ...decoder.push(all.slice(11))];
  assert.deepEqual(got.map(f => [...f]), [[1, 2, 3, 4, 5], [9, 8, 7, 6]]);
});
