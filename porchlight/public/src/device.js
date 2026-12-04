// Talks to the cat house through the bridge (bridge/server.mjs), using the
// same paths and bodies as the firmware's own page.

const WRITE_HEADERS = { 'Content-Type': 'application/json', 'X-Cat-Home': '1' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function makeRequestId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

// A frame is a 4-byte big-endian length followed by that many JPEG bytes.
export class FrameDecoder {
  buffer = new Uint8Array(0);
  push(chunk) {
    const joined = new Uint8Array(this.buffer.length + chunk.length);
    joined.set(this.buffer); joined.set(chunk, this.buffer.length);
    const frames = [];
    let offset = 0;
    while (joined.length - offset >= 4) {
      const length = new DataView(joined.buffer, offset, 4).getUint32(0);
      if (length < 4 || length > 512 * 1024) throw new Error('bad frame length');
      if (joined.length - offset < 4 + length) break;
      frames.push(joined.slice(offset + 4, offset + 4 + length));
      offset += 4 + length;
    }
    this.buffer = joined.slice(offset);
    return frames;
  }
}

export function createDevice(fetchImpl = (...args) => fetch(...args)) {
  let stopVersion = 0;
  async function read(path, timeout = 4000) {
    const response = await fetchImpl(path, { cache: 'no-store', signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error('status ' + response.status);
    return response.json();
  }
  async function write(method, path, body) {
    const response = await fetchImpl(path, { method, headers: WRITE_HEADERS, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    let data = {};
    try { data = await response.json(); } catch { /* empty body */ }
    return { status: response.status, data };
  }

  async function bridgeStatus() {
    try { return await read('/bridge/status', 5000); }
    // Served by the board itself: there is no bridge, and the board is the origin.
    catch { return { mode: 'device', target: location.host, reachable: true, ssid: '', cameraTwo: false, direct: true }; }
  }
  async function setTarget(target) {
    const response = await fetchImpl('/bridge/target', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target }), signal: AbortSignal.timeout(12000) });
    return { status: response.status, data: await response.json() };
  }

  // Runs one hopper and resolves with how much of the serving was delivered.
  // The bowl in the game only changes by what the board reports back.
  async function serve(channel, durationMs, onProgress = () => {}, path = '/api/feed') {
    const startedAtVersion = stopVersion;
    let status;
    try { status = await read('/api/feed/status'); } catch { return { served: 0, reason: 'unanswered' }; }
    if (startedAtVersion !== stopVersion) return { served: 0, reason: 'stopped' };
    if (status.active) return { served: 0, reason: 'busy' };
    const requestId = makeRequestId();
    let seen = false;
    // The same requestId is safe to send twice: the firmware answers a repeat with the current state.
    for (let attempt = 0; attempt < 2 && !seen; attempt++) {
      if (startedAtVersion !== stopVersion) break;
      try {
        const reply = await write('POST', path, { channel, durationMs, requestId, bootId: status.bootId });
        // Stop can be tapped while the start request is still in flight.
        if (startedAtVersion !== stopVersion) await write('POST', '/api/feed/stop', {});
        if (reply.status === 200) {
          if (reply.data.replay) { onProgress(1); return { served: 1, reason: 'completed', requestId }; }
          seen = true;
        }
        else if (reply.data.error === 'device_restarted') status = await read('/api/feed/status');
        else if (reply.data.error === 'motor_busy') return { served: 0, reason: 'busy' };
        else if (reply.status === 503) return { served: 0, reason: 'fault' };
        else return { served: 0, reason: reply.data.error || 'unanswered' };
      } catch { await wait(400); }
    }
    let progress = 0, misses = 0;
    const deadline = Date.now() + durationMs + 8000;
    while (Date.now() < deadline) {
      await wait(250);
      let now;
      try { now = await read('/api/feed/status'); misses = 0; }
      catch { if (++misses > 8) break; continue; }
      if (now.requestId !== requestId) return { served: seen ? progress : 0, reason: seen ? 'stopped' : 'unanswered', requestId };
      seen = true;
      if (now.active) { progress = Math.min(1, 1 - now.remainingMs / now.durationMs); onProgress(progress); continue; }
      if (now.result === 'completed') { onProgress(1); return { served: 1, reason: 'completed', requestId }; }
      if (now.result === 'stopped') return { served: progress, reason: 'stopped', requestId };
      return { served: 0, reason: 'fault', requestId };
    }
    return { served: seen ? progress : 0, reason: 'unanswered', requestId };
  }
  const stop = () => { stopVersion++; return write('POST', '/api/feed/stop', {}); };

  async function lights() {
    const state = await read('/api/lights');
    return { bootId: state.bootId, on: state.lights.map(light => Boolean(light.on)) };
  }
  async function setLight(channel, on) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { bootId } = await lights();
      const reply = await write('PUT', `/api/lights/${channel}`, { on, bootId });
      if (reply.status === 200) return reply.data.lights.map(light => Boolean(light.on));
      if (reply.data.error !== 'device_restarted') break;
    }
    throw new Error('light did not switch');
  }
  const environment = () => read('/api/environment', 3000);
  // Simulator only. Resolves to the simulator's answer, or null behind a real cat house.
  const setScene = scene => fetchImpl('/sim/scene', { method: 'POST', headers: WRITE_HEADERS, body: JSON.stringify(scene) })
    .then(response => (response.ok ? response.json() : null)).catch(() => null);
  const walkIn = () => fetchImpl('/sim/walk-in', { method: 'POST', headers: WRITE_HEADERS, body: '{}' }).catch(() => null);

  // Streams one camera. onFrame gets a Blob; onState gets 'live' | 'stale' | 'off'.
  // The board has two stream slots in total, so callers stop this when the page is hidden.
  function watch(camera, onFrame, onState) {
    const base = camera === 2 ? '/cam2' : '/api';
    const abort = new AbortController();
    (async () => {
      while (!abort.signal.aborted) {
        if (fetchImpl.captureOnly) {
          try {
            const response = await fetchImpl(base + '/camera/capture', { signal: abort.signal });
            if (!response.ok) throw new Error('no capture');
            onFrame(await response.blob()); onState('live');
          } catch { if (!abort.signal.aborted) onState('off'); }
          await wait(350);
          continue;
        }
        try {
          const response = await fetchImpl(base + '/camera/stream', { cache: 'no-store', signal: abort.signal });
          if (!response.ok || !response.body) throw new Error('no stream');
          const decoder = new FrameDecoder();
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const frames = decoder.push(value);
            if (frames.length) { onFrame(new Blob([frames.at(-1)], { type: 'image/jpeg' })); onState('live'); }
          }
        } catch { /* fall through to single captures */ }
        for (let i = 0; i < 4 && !abort.signal.aborted; i++) {
          try {
            const response = await fetchImpl(base + '/camera/capture', { cache: 'no-store', signal: AbortSignal.any([abort.signal, AbortSignal.timeout(11000)]) });
            if (!response.ok) throw new Error('no capture');
            onFrame(await response.blob()); onState('stale');
          } catch { if (!abort.signal.aborted) onState('off'); }
          await wait(2000);
        }
      }
    })();
    return () => abort.abort();
  }

  return { bridgeStatus, setTarget, serve, stop, lights, setLight, environment, setScene, walkIn, watch,
    testServe: (channel, durationMs, onProgress) => serve(channel, durationMs, onProgress, '/test/feed'),
    recordings: () => read('/recordings'),
    recordingAction: (action, body = {}) => write('POST', '/recordings/' + action, body),
    careState: () => read('/care'), careAction: (action, body = {}) => write('POST', '/care/' + action, body) };
}
