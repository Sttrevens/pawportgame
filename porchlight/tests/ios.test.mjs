import test from 'node:test';
import assert from 'node:assert/strict';
import { createIOSTransport, deviceURL } from '../public/src/ios-transport.js';
import { createDevice } from '../public/src/device.js';
import { createSimulator } from '../public/src/simulator.js';

const options = { timers: false, loadFrame: async () => new Uint8Array([255, 216, 255, 217]) };
function host(files = {}, request = async () => { throw new Error('offline'); }) {
  const calls = [];
  const call = async message => {
    calls.push(message);
    if (message.action === 'read') return files[message.key] || '';
    if (message.action === 'write') { files[message.key] = message.value; return true; }
    return request(message);
  };
  return { call, files, calls };
}
const response = data => ({ status: 200, contentType: 'application/json', base64: Buffer.from(JSON.stringify(data)).toString('base64') });
const board = { product: 'cat-home', role: 'main', ssid: 'Home', peer: { online: false } };

test('recording routes both camera sources to native capture without any hardware write', async () => {
  const nativeCalls = [];
  const native = host({ connection: JSON.stringify({ wanted: 'cat-home.local' }) }, async message => {
    nativeCalls.push(message);
    if (message.action === 'recordings') return { active: message.operation === 'start', clips: [], streams: [] };
    assert.equal(message.method, 'GET');
    assert.equal(message.url, 'http://cat-home.local/api/device');
    return response({ ...board, peer: { online: true, ip: '192.168.1.9' } });
  });
  const device = createDevice(await createIOSTransport(native.call, options));
  assert.equal((await device.recordingAction('start')).status, 200);
  const start = nativeCalls.find(c => c.operation === 'start');
  assert.deepEqual(start.sources, [
    { camera: 1, url: 'http://cat-home.local/api/camera/capture' },
    { camera: 2, url: 'http://192.168.1.9/api/camera/capture' }
  ]);
  await device.recordings();
  await device.recordingAction('stop');
  await device.recordingAction('share', { name: 'Pawport_bowl.mp4' });
  assert.equal(nativeCalls.at(-1).name, 'Pawport_bowl.mp4');
  assert.equal(native.calls.some(c => c.action === 'write' && c.key === 'care'), false);
  assert.equal(nativeCalls.some(c => c.url?.includes('/feed')), false);
  const simulator = createDevice(await createIOSTransport(host({ connection: JSON.stringify({ wanted: 'simulator' }) }).call, options));
  assert.equal((await simulator.recordingAction('start')).data.error, 'device_required');
});

test('stop during the initial status check prevents a delayed filming start', async () => {
  let resolveStatus;
  const starts = [];
  const device = createDevice(async (url, opts = {}) => {
    if (url === '/api/feed/status') return new Promise(resolve => { resolveStatus = resolve; });
    starts.push(url);
    return new Response('{}', { status: 200 });
  });
  const take = device.testServe(1, 1000);
  await device.stop();
  resolveStatus(new Response(JSON.stringify({ active: false, bootId: 'test' })));
  assert.equal((await take).reason, 'stopped');
  assert.deepEqual(starts, ['/api/feed/stop']);
});

test('iOS filming can repeat on a finished care day, stop, and leave the care ledger unchanged', async () => {
  const fakeBoard = createSimulator({ bootId: 'filming-board', loadFrame: options.loadFrame });
  const native = host({ connection: JSON.stringify({ wanted: 'cat-home.local' }) }, async message => {
    const pathname = new URL(message.url).pathname;
    if (pathname === '/api/device') return response(board);
    const reply = await fakeBoard.handle({ method: message.method, pathname, headers: { 'x-cat-home': '1', 'content-type': 'application/json' }, body: message.body });
    return { status: reply.status, contentType: 'application/json', base64: Buffer.from(reply.body).toString('base64') };
  });
  const device = createDevice(await createIOSTransport(native.call, options));
  await device.careAction('plan', { meals: [{ time: '00:00', portions: 1 }], roles: ['main', 'off', 'off'], extraLimit: 0, portionMs: 1000 });
  assert.equal((await device.serve(1, 1000)).reason, 'completed');
  await device.careAction('water');
  assert.equal((await device.serve(1, 1000)).reason, 'daily_limit');
  const before = native.files.care;
  for (const channel of [2, 3]) assert.equal((await device.testServe(channel, 1000)).reason, 'completed');
  let stopped = false;
  const take = await device.testServe(1, 3000, () => { if (!stopped) { stopped = true; void device.stop(); } });
  assert.equal(take.reason, 'stopped');
  assert.equal(native.files.care, before, 'test takes change neither history nor rewards');
  assert.equal((await device.serve(1, 1000)).reason, 'daily_limit', 'ordinary care keeps its limits');
  assert.ok(native.calls.filter(c => c.action === 'request').every(c => !c.url.includes('/test/')), 'test route is mapped to the firmware feed API');
});

test('filming requires a physical target and does not overwrite an unresolved care serving', async () => {
  const native = host({ connection: JSON.stringify({ wanted: 'simulator' }) });
  const transport = await createIOSTransport(native.call, options);
  assert.equal((await (await transport('/test/feed', { method: 'POST', body: '{}' })).json()).error, 'device_required');
  const pending = { id: 'a'.repeat(32) };
  const target = 'http://cat-home.local';
  const physical = host({ connection: JSON.stringify({ wanted: target }), care: JSON.stringify({ scopes: { [target]: { care: { pending } } } }) });
  const realTransport = await createIOSTransport(physical.call, options);
  assert.equal((await (await realTransport('/test/feed', { method: 'POST', body: '{}' })).json()).error, 'pending');
  assert.equal(physical.calls.some(c => c.action === 'request' || c.action === 'write'), false);
});

test('iOS discovers cat-home.local and remembers the connection across restarts', async () => {
  const native = host({}, async message => { assert.equal(message.url, 'http://cat-home.local/api/device'); return response(board); });
  const first = createDevice(await createIOSTransport(native.call, options));
  assert.equal((await first.bridgeStatus()).mode, 'device');
  assert.equal(JSON.parse(native.files.connection).lastTarget, 'http://cat-home.local');
  const second = createDevice(await createIOSTransport(native.call, options));
  assert.equal((await second.bridgeStatus()).target, 'http://cat-home.local');
});

test('iOS explicit or remembered offline device never silently becomes a simulator', async () => {
  const native = host({ connection: JSON.stringify({ wanted: 'auto', lastTarget: 'http://192.168.1.8' }) });
  const device = createDevice(await createIOSTransport(native.call, options));
  assert.deepEqual([(await device.bridgeStatus()).mode, (await device.bridgeStatus()).reachable], ['device', false]);
  const chosen = await device.setTarget('192.168.1.9');
  assert.deepEqual([chosen.data.mode, chosen.data.reachable], ['device', false]);
  const fresh = createDevice(await createIOSTransport(host().call, options));
  assert.equal((await fresh.bridgeStatus()).mode, 'simulator');
});

test('iOS care, portions, reward and camera work offline and persist after app recreation', async () => {
  const native = host({ connection: JSON.stringify({ wanted: 'simulator' }) });
  const transport = await createIOSTransport(native.call, options);
  const device = createDevice(transport);
  await device.careAction('clock', { minutes: 8 * 60 });
  await device.careAction('plan', { meals: [{ time: '08:00', portions: 1 }], roles: ['main', 'extra', 'extra'], extraLimit: 0, portionMs: 1000 });
  assert.equal((await device.serve(1, 1000)).reason, 'completed');
  await device.careAction('water');
  const earned = (await device.careState()).care.totalEarned;
  assert.equal(earned, 20);
  assert.equal((await device.serve(1, 1000)).reason, 'daily_limit');
  const picture = await transport('/api/camera/capture');
  assert.equal(picture.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await picture.arrayBuffer())], [255, 216, 255, 217]);
  const reopened = createDevice(await createIOSTransport(native.call, options));
  assert.equal((await reopened.careState()).care.totalEarned, earned);
  assert.equal((await reopened.careState()).care.day.records.length, 1);
  await reopened.careAction('water');
  assert.equal((await reopened.careState()).care.totalEarned, earned);
});

test('iOS keeps unresolved real feeding attached to its device after restart', async () => {
  const native = host({ connection: JSON.stringify({ wanted: 'auto', lastTarget: 'http://192.168.1.8' }) }, async message => {
    if (message.url.endsWith('/api/device')) return response(board);
    throw new Error('connection interrupted');
  });
  const transport = await createIOSTransport(native.call, options);
  const device = createDevice(transport);
  await device.careAction('plan', { meals: [{ time: '00:00', portions: 1 }], roles: ['main', 'extra', 'extra'], extraLimit: 0, portionMs: 1000 });
  await assert.rejects(transport('/api/feed', { method: 'POST', body: JSON.stringify({ channel: 1, durationMs: 1000, requestId: 'a'.repeat(32), bootId: 'board-A' }) }));
  const reopened = createDevice(await createIOSTransport(native.call, options));
  const pending = (await reopened.careState()).care.pending;
  assert.equal(pending.id, 'a'.repeat(32));
  assert.equal((await reopened.setTarget('simulator')).data.error, 'pending');
});

test('iOS only accepts local cat house addresses', () => {
  assert.equal(deviceURL('192.168.1.8'), 'http://192.168.1.8');
  assert.equal(deviceURL('cat-home.local'), 'http://cat-home.local');
  for (const value of ['https://192.168.1.8', 'example.com', 'http://name:password@cat-home.local', '127.0.0.1']) assert.equal(deviceURL(value), null);
});
