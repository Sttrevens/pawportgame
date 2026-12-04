// Shared simulator: browser/iOS and the desktop bridge use the same motor and scene rules.
const MAX_FEED_MS = 30000;
const json = (status, body) => ({ status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const validFeedId = id => typeof id === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(id);

export function createSimulator({ loadFrame, bootId, now = () => Date.now() }) {
  const started = now();
  const feed = { channel: 0, started: 0, duration: 0, requestId: '', result: 'idle' };
  const history = [];
  const lights = [false, false];
  // The game draws its own cats over the camera picture, so these pictures only
  // show the cat house itself. The game sends what it knows: food in the bowl,
  // a blanket in the nest, and whether it counts this hour as daylight.
  // walkIn stands in for a real cat: it is in the picture and the game is not told why.
  const scene = { bowl: 0, blanket: false, daylight: null };
  let walkIn = null;
  const frameCache = new Map();

  function settleFeed() {
    if (feed.channel && now() - feed.started >= feed.duration) { feed.channel = 0; feed.result = 'completed'; }
  }
  function feedState(duplicate = false) {
    settleFeed();
    const elapsed = now() - feed.started;
    return {
      supported: true, bootId, ready: true, active: feed.channel > 0, channel: feed.channel,
      durationMs: feed.duration, remainingMs: feed.channel && elapsed < feed.duration ? feed.duration - elapsed : 0,
      requestId: feed.requestId, result: feed.result, maxDurationMs: MAX_FEED_MS, pins: [1, 2, 21],
      pulses: [1, 2, 3].map(c => (feed.channel === c ? 2000 : 1500)), duplicate
    };
  }
  function lightState() {
    return { supported: true, ready: true, bootId, lights: lights.map((on, i) => ({ channel: i + 1, pin: 41 + i, on, level: on ? 1 : 0 })) };
  }
  function environment() {
    const t = now();
    const hour = new Date(t).getHours() + new Date(t).getMinutes() / 60;
    const daily = Math.cos(((hour - 15) / 24) * 2 * Math.PI);
    const temperature = 18.5 + 4 * daily + Math.sin(t / 47000) * 0.3 + (lights[0] ? 0.6 : 0);
    const humidity = 56 - 9 * daily + Math.sin(t / 61000) * 1.2;
    return {
      supported: true, sensor: 'AHT20', sda: 14, scl: 47, address: 56, ready: true,
      temperatureC: Number(temperature.toFixed(1)), humidityPct: Number(humidity.toFixed(1)),
      sampleAgeMs: (t - started) % 2100, sequence: Math.floor((t - started) / 2100) + 1, error: ''
    };
  }
  // The firmware accepts writes only from its own page: marker header, JSON body, same origin.
  function allowed(headers) {
    if (headers['x-cat-home'] !== '1') return false;
    if (!String(headers['content-type'] || '').startsWith('application/json')) return false;
    if (headers.origin && headers.origin !== 'http://' + headers.host) return false;
    return true;
  }
  function parse(body) {
    if (!body || body.length === 0 || body.length > 384) return null;
    try { return JSON.parse(body.toString('utf8')); } catch { return null; }
  }

  const guestAt = () => { if (walkIn && now() > walkIn.until) walkIn = null; return walkIn ? 'bowl' : null; };
  function frameName(camera) {
    if (camera === 2) return `c2-${lights[0] ? 'on' : 'off'}-${scene.blanket ? 'blanket' : 'bare'}`;
    // The bowl camera looks out at the porch, so daylight lights it as well as the strip does.
    const hour = new Date(now()).getHours();
    const daylight = typeof scene.daylight === 'boolean' ? scene.daylight : hour >= 6 && hour < 19;
    const lamp = lights[1] || daylight ? 'on' : 'off';
    return `c1-${lamp}-${guestAt() ? 'guest' : scene.bowl > 0 ? 'food' : 'empty'}`;
  }
  async function frame(camera) {
    const name = frameName(camera);
    if (!frameCache.has(name)) frameCache.set(name, await loadFrame(name + '.jpg'));
    return frameCache.get(name);
  }
  const cameraHeaders = { 'Cache-Control': 'no-store', 'X-Camera-Transport': 'wifi' };

  async function handle({ method, pathname, headers = {}, body }) {
    const camera = pathname.startsWith('/cam2/') ? 2 : 1;
    const route = pathname.replace(/^\/cam2\//, '/api/');
    if (method === 'GET' && (route === '/api/device' || route === '/api/devices')) {
      return json(200, { product: 'cat-home', role: 'main', id: 'simulated', discoveryVersion: 1, ip: '127.0.0.1', ssid: 'simulator', peer: { id: 'simulated-camera', role: 'camera', online: true, ip: '127.0.0.1' } });
    }
    if (method === 'GET' && route === '/api/feed/status') return json(200, feedState());
    if (method === 'POST' && route === '/api/feed') {
      if (!allowed(headers)) return json(403, { error: 'invalid_origin' });
      const b = parse(body) || {};
      if (!Number.isInteger(b.channel) || b.channel < 1 || b.channel > 3 || !Number.isInteger(b.durationMs) ||
          b.durationMs < 1000 || b.durationMs > MAX_FEED_MS || !validFeedId(b.requestId) || typeof b.bootId !== 'string') {
        return json(400, { error: 'invalid_parameters' });
      }
      if (b.bootId !== bootId) return json(409, { error: 'device_restarted' });
      settleFeed();
      const previous = history.find(entry => entry.id === b.requestId);
      if (previous) {
        if (!previous.cancelled && (previous.channel !== b.channel || previous.duration !== b.durationMs)) return json(409, { error: 'request_id_conflict' });
        return json(200, feedState(true));
      }
      if (feed.channel) return json(409, { error: 'motor_busy' });
      Object.assign(feed, { channel: b.channel, started: now(), duration: b.durationMs, requestId: b.requestId, result: 'running' });
      history.push({ id: b.requestId, channel: b.channel, duration: b.durationMs, cancelled: false });
      if (history.length > 32) history.shift();
      return json(200, feedState());
    }
    if (method === 'POST' && route === '/api/feed/stop') {
      if (!allowed(headers)) return json(403, { error: 'invalid_origin' });
      const b = parse(body);
      if (!b || typeof b !== 'object') return json(400, { error: 'invalid_parameters' });
      if (b.cancelRequestId !== undefined) {
        if (!validFeedId(b.cancelRequestId)) return json(400, { error: 'invalid_parameters' });
        const previous = history.find(entry => entry.id === b.cancelRequestId);
        if (previous) previous.cancelled = true; else history.push({ id: b.cancelRequestId, channel: 0, duration: 0, cancelled: true });
      }
      settleFeed();
      feed.channel = 0; feed.result = 'stopped';
      return json(200, feedState());
    }
    if (method === 'GET' && route === '/api/lights') return json(200, lightState());
    const light = /^\/api\/lights\/([12])$/.exec(route);
    if (method === 'PUT' && light) {
      if (!allowed(headers)) return json(403, { error: 'invalid_origin' });
      const b = parse(body) || {};
      if (typeof b.on !== 'boolean' || typeof b.bootId !== 'string') return json(400, { error: 'invalid_parameters' });
      if (b.bootId !== bootId) return json(409, { error: 'device_restarted' });
      lights[Number(light[1]) - 1] = b.on;
      return json(200, lightState());
    }
    if (method === 'GET' && route === '/api/environment') return json(200, environment());
    if (method === 'GET' && route === '/api/camera/status') return json(200, { ready: true, error: '', width: 320, height: 240, lights: lights.map(Number) });
    if (method === 'GET' && route === '/api/camera/capture') {
      return { status: 200, headers: { ...cameraHeaders, 'Content-Type': 'image/jpeg' }, body: await frame(camera) };
    }
    if (method === 'GET' && route === '/api/camera/stream') {
      // Same wire format as the board: 4-byte big-endian length, then one JPEG.
      async function* frames(signal) {
        while (!signal.aborted) {
          const jpeg = await frame(camera);
          const packet = new Uint8Array(4 + jpeg.length);
          new DataView(packet.buffer).setUint32(0, jpeg.length); packet.set(jpeg, 4);
          yield packet;
          await new Promise(resolve => setTimeout(resolve, 120));
        }
      }
      return { status: 200, headers: { ...cameraHeaders, 'Content-Type': 'application/octet-stream' }, stream: frames };
    }
    if (method === 'POST' && pathname === '/sim/scene') {
      const b = parse(body) || {};
      scene.bowl = Number(b.bowl) || 0;
      scene.blanket = Boolean(b.blanket);
      scene.daylight = typeof b.daylight === 'boolean' ? b.daylight : null;
      // guest: where the stand-in for a real cat is. A real cat house has no such answer yet.
      return json(200, { ok: true, guest: guestAt() });
    }
    if (method === 'POST' && pathname === '/sim/walk-in') {
      walkIn = { until: now() + 20000 };
      return json(200, { ok: true });
    }
    return json(404, { error: 'not_found' });
  }
  return { handle, bootId };
}
