// Dedicated local server for deterministic 1080p Pawport video recording (portable relative paths).
import http from 'node:http';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSimulator } from '../../porchlight/public/src/simulator.js';
import { createCareService } from '../../porchlight/public/src/care-service.js';
import * as C from '../../porchlight/public/src/care.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const publicDir = path.join(repoRoot, 'porchlight', 'public');
const simFramesDir = path.join(repoRoot, 'porchlight', 'bridge', 'frames');
const miaFramesDir = path.join(repoRoot, 'video', 'assets', 'mia', 'frames');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

export function startRecordServer({ port = 0, epochMs }) {
  let vcMs = 0;
  let mode = 'simulator';
  let miaFrameIdx = 1;
  const miaFiles = fs.readdirSync(miaFramesDir).filter(f => f.endsWith('.jpg')).sort();
  const miaCache = new Map();
  const getMiaFrame = idx => {
    const clamped = ((idx - 1) % miaFiles.length + miaFiles.length) % miaFiles.length;
    const name = miaFiles[clamped];
    if (!miaCache.has(name)) miaCache.set(name, fs.readFileSync(path.join(miaFramesDir, name)));
    return miaCache.get(name);
  };

  const vNow = () => epochMs + vcMs;

  const initDate = new Date(epochMs);
  const demoPlan = {
    meals: [{ time: '08:00', portions: 3 }, { time: '14:00', portions: 3 }],
    roles: ['main', 'extra', 'extra'],
    extraLimit: 1,
    portionMs: 2400,
  };
  function makeSeededCare() {
    const care = C.newCare(initDate, true);
    care.configured = true;
    care.plan = JSON.parse(JSON.stringify(demoPlan));
    care.day = {
      date: C.dateKey(initDate),
      plan: JSON.parse(JSON.stringify(demoPlan)),
      records: [
        { id: 'seed01', kind: 0, role: 'main', meal: 0, amount: 1, at: new Date(epochMs - 371 * 60000).toISOString(), minute: 484, onTime: true, source: 'device' },
        { id: 'seed02', kind: 0, role: 'main', meal: 0, amount: 1, at: new Date(epochMs - 370 * 60000).toISOString(), minute: 485, onTime: true, source: 'device' },
        { id: 'seed03', kind: 0, role: 'main', meal: 0, amount: 1, at: new Date(epochMs - 369 * 60000).toISOString(), minute: 486, onTime: true, source: 'device' },
        { id: 'seed04', kind: 0, role: 'main', meal: 1, amount: 1, at: new Date(epochMs - 12 * 60000).toISOString(), minute: 843, onTime: true, source: 'device' },
        { id: 'seed05', kind: 1, role: 'extra', meal: 1, amount: 1, at: new Date(epochMs - 10 * 60000).toISOString(), minute: 845, onTime: true, source: 'device' },
      ],
      water: null,
      settled: false,
      reward: 0,
      bonus: 0,
    };
    return care;
  }

  function makeCompletedDeviceCare() {
    const care = makeSeededCare();
    care.day.records.push({
      id: 'seed06', kind: 0, role: 'main', meal: 1, amount: 1,
      at: new Date(epochMs + 30000).toISOString(), minute: 855, onTime: true, source: 'device',
    });
    care.day.water = new Date(epochMs + 40000).toISOString();
    C.settle(care, new Date(epochMs + 40000));
    return care;
  }

  const savedCare = {
    scopes: {
      simulator: { care: makeSeededCare(), clock: { days: 0, minutes: 14 * 60 + 15 } },
      'http://cat-home.local': { care: makeCompletedDeviceCare(), clock: { days: 0, minutes: null } },
    },
  };

  const care = createCareService(savedCare, async () => {}, () => (mode === 'device' ? 'http://cat-home.local' : 'simulator'));

  const simulator = createSimulator({
    bootId: 'rec-boot-1',
    now: vNow,
    loadFrame: name => readFile(path.join(simFramesDir, name)),
  });

  simulator.handle({
    method: 'PUT',
    pathname: '/api/lights/2',
    headers: { 'x-cat-home': '1', 'content-type': 'application/json' },
    body: Buffer.from(JSON.stringify({ on: true, bootId: 'rec-boot-1' })),
  });
  simulator.handle({
    method: 'PUT',
    pathname: '/api/lights/1',
    headers: { 'x-cat-home': '1', 'content-type': 'application/json' },
    body: Buffer.from(JSON.stringify({ on: true, bootId: 'rec-boot-1' })),
  });

  function send(res, status, headers, body) {
    res.writeHead(status, headers);
    res.end(body);
  }
  const sendJson = (res, status, body) =>
    send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(body));

  async function readBody(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    return Buffer.concat(chunks);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    try {
      if (pathname.startsWith('/_rec/mia/')) {
        const idx = Number(pathname.split('/').pop().replace(/\.jpg$/, '')) || 1;
        return send(res, 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }, getMiaFrame(idx));
      }
      if (pathname === '/bridge/status' && req.method === 'GET') {
        if (mode === 'device') {
          return sendJson(res, 200, {
            mode: 'device', target: 'http://cat-home.local', wanted: 'http://cat-home.local',
            reachable: true, error: '', ssid: 'Pawport', cameraTwo: true,
          });
        }
        return sendJson(res, 200, {
          mode: 'simulator', target: null, wanted: 'simulator',
          reachable: true, error: '', ssid: '', cameraTwo: true,
        });
      }
      if (pathname === '/care' && req.method === 'GET') {
        return sendJson(res, 200, await care.snapshot());
      }
      if (pathname.startsWith('/care/') && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8'));
        const answer = await care.action(pathname.slice(6), body);
        return sendJson(res, answer.error ? 409 : 200, answer);
      }
      if (pathname === '/api/environment' && req.method === 'GET' && mode === 'device') {
        return sendJson(res, 200, {
          supported: true, sensor: 'AHT20', ready: true,
          temperatureC: 23.9, humidityPct: 66.0, sampleAgeMs: 420, sequence: 12, error: '',
        });
      }
      if (pathname === '/api/camera/capture' && req.method === 'GET' && mode === 'device') {
        return send(res, 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Camera-Transport': 'wifi' }, getMiaFrame(miaFrameIdx));
      }
      if (pathname === '/api/camera/stream' && req.method === 'GET') {
        const jpeg = mode === 'device' ? getMiaFrame(miaFrameIdx) : (await simulator.handle({ method: 'GET', pathname: '/api/camera/capture', headers: {} })).body;
        const pkt = Buffer.alloc(4 + jpeg.length);
        pkt.writeUInt32BE(jpeg.length, 0);
        Buffer.from(jpeg).copy(pkt, 4);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Camera-Transport': 'wifi' });
        res.write(pkt);
        const iv = setInterval(async () => {
          if (res.writableEnded) return clearInterval(iv);
          try {
            const img = mode === 'device' ? getMiaFrame(miaFrameIdx) : (await simulator.handle({ method: 'GET', pathname: '/api/camera/capture', headers: {} })).body;
            const p = Buffer.alloc(4 + img.length);
            p.writeUInt32BE(img.length, 0);
            Buffer.from(img).copy(p, 4);
            res.write(p);
          } catch {}
        }, 250);
        res.on('close', () => clearInterval(iv));
        return;
      }
      if (pathname.startsWith('/api/') || pathname.startsWith('/cam2/') || pathname.startsWith('/sim/')) {
        const body = req.method === 'GET' ? undefined : await readBody(req);
        if (pathname === '/api/feed' && req.method === 'POST') {
          const gate = await care.begin(JSON.parse(body.toString('utf8')));
          if (gate.error) return sendJson(res, 409, gate);
          if (gate.replay) return sendJson(res, 200, gate);
        }
        const reply = await simulator.handle({ method: req.method, pathname, headers: { ...req.headers, origin: undefined }, body });
        if (['/api/feed', '/api/feed/status', '/api/feed/stop'].includes(pathname)) {
          await care.observe(reply.status, JSON.parse(reply.body), pathname === '/api/feed');
        }
        return send(res, reply.status, reply.headers, reply.body);
      }

      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      const file = path.normalize(path.join(publicDir, relative));
      if (!file.startsWith(publicDir + path.sep)) return send(res, 404, {}, 'Not found');
      const body = await readFile(file);
      send(res, 200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }, body);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 500, { error: String(err) });
      else res.end();
    }
  });

  return new Promise(resolve => {
    server.listen(port, '127.0.0.1', () => {
      const actualPort = server.address().port;
      resolve({
        url: `http://127.0.0.1:${actualPort}`,
        setVcMs: ms => { vcMs = ms; },
        setMode: m => { mode = m; },
        setMiaFrame: idx => { miaFrameIdx = idx; },
        close: () => new Promise(r => server.close(r)),
      });
    });
  });
}
