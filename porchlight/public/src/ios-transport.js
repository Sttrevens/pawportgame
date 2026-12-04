import { createCareService } from './care-service.js';
import { createSimulator } from './simulator.js';

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
export function deviceURL(value) {
  try {
    const url = new URL(/^https?:\/\//.test(value) ? value : 'http://' + value);
    const local = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+)$/.test(url.hostname) || url.hostname.endsWith('.local');
    return url.protocol === 'http:' && local && !url.username && !url.password ? 'http://' + url.host : null;
  } catch { return null; }
}

// WKWebView supplies only file persistence and local-network HTTP. Game and care rules stay shared.
export async function createIOSTransport(call, { loadFrame, timers = true } = {}) {
  const stored = JSON.parse(await call({ action: 'read', key: 'care' }) || '{"scopes":{}}');
  const connection = JSON.parse(await call({ action: 'read', key: 'connection' }) || '{"wanted":"auto"}');
  let target = connection.wanted === 'auto' ? deviceURL(connection.lastTarget || '') : connection.wanted === 'simulator' ? null : deviceURL(connection.wanted);
  let identity = null, heardAt = 0, lookedAt = 0, connecting = null, writes = Promise.resolve();
  const care = createCareService(stored, value => {
    writes = writes.catch(() => {}).then(() => call({ action: 'write', key: 'care', value }));
    return writes;
  }, () => target || 'simulator');
  const simulator = createSimulator({
    bootId: crypto.getRandomValues(new Uint32Array(2)).join(''),
    loadFrame: loadFrame || (async name => new Uint8Array(await (await fetch(new URL('../frames/' + name, import.meta.url))).arrayBuffer()))
  });
  async function request(base, pathname, options = {}) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const reply = await call({ action: 'request', url: base + pathname, method: options.method || 'GET', body: options.body || '' });
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const bytes = Uint8Array.from(atob(reply.base64), c => c.charCodeAt(0));
    return new Response(bytes, { status: reply.status, headers: { 'Content-Type': reply.contentType } });
  }
  async function identify(base) {
    const response = await request(base, '/api/device');
    if (!response.ok) throw new Error('unreachable');
    const info = await response.json();
    if (info.product !== 'cat-home' || info.role !== 'main') throw new Error('not_cat_home');
    identity = info; heardAt = Date.now(); return info;
  }
  async function connect(wanted) {
    if (care.pending()) return { error: 'pending' };
    if (!['auto', 'simulator'].includes(wanted) && !deviceURL(wanted)) return { error: 'not_local' };
    connection.wanted = wanted; lookedAt = Date.now(); identity = null; heardAt = 0;
    if (wanted === 'simulator') target = null;
    else {
      const candidates = wanted === 'auto' ? [connection.lastTarget, 'http://cat-home.local'].filter(Boolean) : [deviceURL(wanted)];
      target = wanted === 'auto' ? null : deviceURL(wanted);
      for (const base of [...new Set(candidates)]) {
        try { await identify(base); target = base; connection.lastTarget = base; break; } catch { /* try the next local address */ }
      }
    }
    await call({ action: 'write', key: 'connection', value: JSON.stringify(connection) });
    return status();
  }
  function status() {
    return { mode: target ? 'device' : 'simulator', target, wanted: connection.wanted, reachable: !target || Date.now() - heardAt < 12000, ssid: identity?.ssid || '', cameraTwo: !target || Boolean(identity?.peer?.online), native: true };
  }
  async function readStatus() {
    if (!connecting && connection.wanted !== 'simulator' && Date.now() - lookedAt > 15000) {
      lookedAt = Date.now();
      connecting = target ? identify(target).catch(() => {}) : connect('auto');
      await connecting; connecting = null;
    } else if (connecting) await connecting;
    return status();
  }
  async function upstream(pathname, options = {}) {
    if (!target) {
      const reply = await simulator.handle({ method: options.method || 'GET', pathname, headers: { 'x-cat-home': '1', 'content-type': 'application/json' }, body: options.body });
      return new Response(reply.body, { status: reply.status, headers: reply.headers });
    }
    if (pathname.startsWith('/sim/')) return json(404, { error: 'not_found' });
    const second = pathname.startsWith('/cam2/');
    const base = second ? deviceURL(identity?.peer?.ip || '') : target;
    if (!base) return json(503, { error: 'camera_two_offline' });
    const reply = await request(base, second ? pathname.replace('/cam2/', '/api/') : pathname, options);
    if (reply.ok && !second) heardAt = Date.now();
    return reply;
  }
  let polling = false;
  async function reconcile() {
    if (polling || !care.pending()) return;
    polling = true;
    try { const response = await upstream('/api/feed/status'); await care.observe(response.status, await response.json()); }
    catch { await care.observe(502, {}); }
    finally { polling = false; }
  }
  const transport = async (pathname, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : {};
    if (pathname === '/bridge/status') return json(200, await readStatus());
    if (pathname === '/bridge/target') { const answer = await connect(String(body.target || 'auto')); return json(answer.error ? 409 : 200, answer); }
    if (pathname === '/care') { await reconcile(); return json(200, await care.snapshot()); }
    if (pathname.startsWith('/care/')) { const answer = await care.action(pathname.slice(6), body); return json(answer.error ? 409 : 200, answer); }
    if (pathname === '/recordings' || pathname.startsWith('/recordings/')) {
      const operation = pathname === '/recordings' ? 'status' : pathname.slice('/recordings/'.length);
      if (!['status', 'start', 'stop', 'share'].includes(operation)) return json(404, { error: 'not_found' });
      if (operation === 'start') {
        if (!target) return json(409, { error: 'device_required' });
        await readStatus();
        const sources = [{ camera: 1, url: target + '/api/camera/capture' }];
        const second = deviceURL(identity?.peer?.ip || '');
        if (second) sources.push({ camera: 2, url: second + '/api/camera/capture' });
        return json(200, await call({ action: 'recordings', operation, sources }));
      }
      return json(200, await call({ action: 'recordings', operation, ...(operation === 'share' ? { name: body.name } : {}) }));
    }
    if (pathname.endsWith('/camera/stream')) return json(404, { error: 'capture_transport' });
    // Filming runs use the same motor protocol without becoming care servings.
    if (pathname === '/test/feed' && method === 'POST') {
      if (!target) return json(409, { error: 'device_required' });
      if (care.pending()) return json(409, { error: 'pending' });
      return upstream('/api/feed', options);
    }
    if (pathname === '/api/feed' && method === 'POST') {
      const gate = await care.begin(body);
      if (gate.error) return json(409, gate);
      if (gate.replay) return json(200, gate);
    }
    const response = await upstream(pathname, options);
    if (['/api/feed', '/api/feed/status', '/api/feed/stop'].includes(pathname)) await care.observe(response.status, await response.clone().json(), pathname === '/api/feed');
    return response;
  };
  const timer = timers ? setInterval(reconcile, 1000) : null;
  transport.captureOnly = true;
  transport.close = () => clearInterval(timer);
  return transport;
}
