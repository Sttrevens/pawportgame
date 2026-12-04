// Serves the game and forwards its /api calls to the cat house.
// The firmware rejects cross-origin writes (Origin must equal Host, no CORS),
// so a browser page that is not served by the board has to go through here.
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createSimulator } from './simulator.mjs';
import { createCareStore } from './care-store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');
const configFile = process.env.PORCHLIGHT_CONFIG || path.join(here, 'config.json');
const port = Number(process.env.PORT || 5180);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };

const simulator = createSimulator({ framesDir: path.join(here, 'frames') });
// target: null means the simulator. Otherwise the main board's base URL.
const link = { target: null, wanted: 'auto', identity: null, lastError: '', heardAt: 0, askedAt: 0, asking: null, peerBase: null, peerAt: 0 };
const care = await createCareStore(process.env.PORCHLIGHT_CARE_FILE || configFile.replace(/\.json$/, '') + '-care.json', () => link.target || 'simulator');
// A board at the edge of Wi-Fi range drops single requests. It counts as
// unreachable only after this long with no answer to anything.
const lostAfterMs = Number(process.env.PORCHLIGHT_LOST_AFTER_MS || 12000);
const identityFreshMs = 5000;
const peerKeepMs = 30000;

// Only addresses on the local network: this process must not become an open relay.
export function localDeviceUrl(value) {
  let url;
  try { url = new URL(/^https?:\/\//.test(value) ? value : 'http://' + value); } catch { return null; }
  if (url.protocol !== 'http:') return null;
  const host = url.hostname;
  const privateV4 = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+)$/.test(host);
  // Loopback is for the tests' fake board only.
  const loopback = process.env.PORCHLIGHT_ALLOW_LOOPBACK === '1' && host === '127.0.0.1';
  if (!privateV4 && !host.endsWith('.local') && !loopback) return null;
  return 'http://' + url.host;
}

async function identify(base, timeoutMs = 2500) {
  const response = await fetch(base + '/api/device', { signal: AbortSignal.timeout(timeoutMs) });
  const identity = await response.json();
  if (identity.product !== 'cat-home' || identity.role !== 'main') throw new Error('not a cat house main board');
  return identity;
}

function heard(identity) {
  link.heardAt = Date.now(); link.lastError = '';
  if (!identity) return;
  link.identity = identity;
  const peer = identity.peer?.online && identity.peer.ip ? localDeviceUrl(identity.peer.ip) : null;
  if (peer) { link.peerBase = peer; link.peerAt = Date.now(); }
}
function missed() {
  if (Date.now() - link.heardAt < lostAfterMs) return;
  link.identity = null; link.lastError = 'unreachable';
}
// Asks the main board who it is. One question at a time; callers share the answer.
function refresh() {
  if (!link.target) return Promise.resolve();
  if (!link.asking) {
    const target = link.target;
    link.askedAt = Date.now();
    link.asking = identify(target, 5000)
      .then(identity => { if (link.target === target) heard(identity); }, () => { if (link.target === target) missed(); })
      .finally(() => { link.asking = null; });
  }
  return link.asking;
}
const identityStale = () => Date.now() - link.askedAt > identityFreshMs;

async function connect(wanted) {
  link.wanted = wanted;
  link.lastError = '';
  Object.assign(link, { identity: null, heardAt: 0, askedAt: 0, peerBase: null, peerAt: 0 });
  if (wanted === 'simulator') { link.target = null; link.identity = null; return; }
  const candidates = wanted === 'auto'
    ? [process.env.CAT_HOME_URL, await savedTarget(), 'http://cat-home.local'].filter(Boolean)
    : [wanted];
  for (const candidate of candidates) {
    const base = localDeviceUrl(candidate);
    if (!base) { link.lastError = 'not_local'; continue; }
    try {
      const identity = await identify(base);
      link.target = base; link.askedAt = Date.now();
      heard(identity);
      if (wanted !== 'auto') await writeFile(configFile, JSON.stringify({ target: base }));
      return;
    } catch (error) { link.lastError = 'unreachable'; }
  }
  // An address the player typed stays selected even while the board is off,
  // so feeding is blocked instead of silently going to the simulator.
  if (wanted !== 'auto') { link.target = localDeviceUrl(wanted); link.identity = null; }
  else { link.target = null; link.identity = null; }
}
async function savedTarget() {
  try { return JSON.parse(await readFile(configFile, 'utf8')).target; } catch { return null; }
}

// The main board says where the second camera is. After that the camera's own
// answers keep it known, so a main board that misses a question does not hide it.
const cameraTwoKnown = () => Boolean(link.peerBase) && (Boolean(link.identity?.peer?.online) || Date.now() - link.peerAt < peerKeepMs);

function status() {
  return {
    mode: link.target ? 'device' : 'simulator', target: link.target, wanted: link.wanted,
    reachable: link.target ? Boolean(link.identity) : true, error: link.lastError,
    ssid: link.identity?.ssid || '', cameraTwo: link.target ? cameraTwoKnown() : true
  };
}

async function readBody(req, limit = 2048) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw new Error('too large'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}

function send(res, status, headers, body) { res.writeHead(status, headers); res.end(body); }
const sendJson = (res, status, body) => send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(body));

// /api/* goes to the main board. /cam2/* goes to the second camera board,
// whose address the main board reports and may change with DHCP.
async function forward(req, res, pathname, body) {
  const second = pathname.startsWith('/cam2/');
  let base = link.target;
  if (second) {
    if (!cameraTwoKnown()) await refresh(); else if (identityStale()) refresh();
    if (!cameraTwoKnown()) return sendJson(res, 503, { error: 'camera_two_offline' });
    base = link.peerBase;
  }
  const upstreamPath = second ? pathname.replace('/cam2/', '/api/') : pathname;
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  const streaming = upstreamPath === '/api/camera/stream';
  try {
    const upstream = await fetch(base + upstreamPath, {
      method: req.method,
      // No Origin header leaves this process, which is what the firmware's same-origin check expects.
      headers: req.method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Cat-Home': '1' },
      body: req.method === 'GET' ? undefined : body,
      signal: streaming ? abort.signal : AbortSignal.any([abort.signal, AbortSignal.timeout(11000)])
    });
    if (second) link.peerAt = Date.now(); else heard();
    if (upstreamPath === '/api/feed' || upstreamPath === '/api/feed/status' || upstreamPath === '/api/feed/stop') {
      const data = await upstream.json();
      await care.observe(upstream.status, data, upstreamPath === '/api/feed');
      return sendJson(res, upstream.status, data);
    }
    res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'no-store' });
    if (!upstream.body) return res.end();
    for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch (error) {
    if (abort.signal.aborted) return;
    if (!second) missed();
    if (!res.headersSent) sendJson(res, 502, { error: second ? 'camera_two_unreachable' : 'unreachable' }); else res.end();
  }
}

async function simulate(req, res, pathname, body) {
  const reply = await simulator.handle({ method: req.method, pathname, headers: { ...req.headers, origin: undefined }, body });
  if (['/api/feed', '/api/feed/status', '/api/feed/stop'].includes(pathname)) await care.observe(reply.status, JSON.parse(reply.body), pathname === '/api/feed');
  if (!reply.stream) return send(res, reply.status, reply.headers, reply.body);
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  res.writeHead(reply.status, reply.headers);
  for await (const chunk of reply.stream(abort.signal)) res.write(chunk);
  res.end();
}

async function serveStatic(res, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const file = path.normalize(path.join(publicDir, relative));
  if (!file.startsWith(publicDir + path.sep)) return send(res, 404, {}, 'Not found');
  try {
    const body = await readFile(file);
    send(res, 200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body);
  } catch { send(res, 404, {}, 'Not found'); }
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  try {
    // Writes must come from this page, mirroring the board's own rule.
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return sendJson(res, 403, { error: 'invalid_origin' });
    if (pathname === '/care' && req.method === 'GET') return sendJson(res, 200, await care.snapshot());
    if (pathname.startsWith('/care/') && req.method === 'POST') {
      const answer = await care.action(pathname.slice(6), JSON.parse((await readBody(req)).toString('utf8')));
      return sendJson(res, answer.error ? 409 : 200, answer);
    }
    if (pathname === '/bridge/status' && req.method === 'GET') {
      if (link.target && (!link.identity || identityStale())) { const asked = refresh(); if (!link.identity) await asked; }
      return sendJson(res, 200, status());
    }
    if (pathname === '/bridge/target' && req.method === 'POST') {
      if (care.pending()) return sendJson(res, 409, { error: 'pending' });
      const wanted = String(JSON.parse((await readBody(req)).toString('utf8')).target || 'auto');
      if (!['auto', 'simulator'].includes(wanted) && !localDeviceUrl(wanted)) return sendJson(res, 400, { error: 'not_local' });
      await connect(wanted);
      return sendJson(res, 200, status());
    }
    if (pathname.startsWith('/api/') || pathname.startsWith('/cam2/') || pathname.startsWith('/sim/')) {
      const body = req.method === 'GET' ? undefined : await readBody(req);
      if (pathname === '/api/feed' && req.method === 'POST') {
        const gate = await care.begin(JSON.parse(body.toString('utf8')));
        if (gate.error) return sendJson(res, 409, gate);
        if (gate.replay) return sendJson(res, 200, gate);
      }
      if (!link.target) return await simulate(req, res, pathname, body);
      if (pathname.startsWith('/sim/')) return sendJson(res, 404, { error: 'not_found' });
      return await forward(req, res, pathname, body);
    }
    if (pathname === '/test/feed' && req.method === 'POST') {
      if (!link.target) return sendJson(res, 409, { error: 'device_required' });
      if (care.pending()) return sendJson(res, 409, { error: 'pending' });
      return await forward(req, res, '/api/feed', await readBody(req));
    }
    if (req.method !== 'GET') return send(res, 405, {}, 'Method not allowed');
    return await serveStatic(res, pathname);
  } catch (error) {
    if (!res.headersSent) sendJson(res, 500, { error: 'bridge_error' }); else res.end();
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await connect(process.env.CAT_HOME_URL ? process.env.CAT_HOME_URL : 'auto');
  server.listen(port, '127.0.0.1', () => {
    console.log(`Porchlight: http://127.0.0.1:${port}`);
    console.log(link.target ? `Cat house at ${link.target}` : 'No cat house found on this network. Using the simulator.');
  });
  // Finish recording a motor run even if the player closes the tab.
  let polling = false;
  setInterval(async () => {
    if (polling || !care.pending()) return;
    polling = true;
    try {
      if (link.target) {
        const response = await fetch(link.target + '/api/feed/status', { signal: AbortSignal.timeout(4000) });
        await care.observe(response.status, await response.json());
      } else {
        const response = await simulator.handle({ method: 'GET', pathname: '/api/feed/status', headers: {} });
        await care.observe(response.status, JSON.parse(response.body));
      }
    } catch { await care.observe(502, {}); }
    finally { polling = false; }
  }, 1000).unref();
}
