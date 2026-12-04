// Small synthesised sounds, no audio files. Silent until the first tap: browsers
// do not let a page make sound before the player has touched it.
let ctx = null, noise = null, on = true;

export function setSound(value) { on = Boolean(value); }
export function unlock() {
  if (!on) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* no audio on this device */ }
}

function envelope(at, length, peak) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx.destination);
  return gain;
}
function tone(freq, at, length, { type = 'sine', gain = 0.06, to = 0 } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(envelope(at, length, gain));
  osc.start(at); osc.stop(at + length + 0.02);
}
function hiss(at, length, { gain = 0.1, freq = 3000, q = 1 } = {}) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  source.buffer = noise;
  filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
  source.connect(filter); filter.connect(envelope(at, length, gain));
  source.start(at); source.stop(at + length + 0.02);
}

const sounds = {
  shutter: t => { hiss(t, 0.03, { gain: 0.22, freq: 4200 }); hiss(t + 0.07, 0.05, { gain: 0.16, freq: 2400 }); tone(190, t, 0.05, { type: 'square', gain: 0.03 }); },
  chime: t => [880, 1174.7, 1568].forEach((freq, i) => tone(freq, t + i * 0.09, 0.5)),
  heart: t => { tone(660, t, 0.12, { gain: 0.045 }); tone(990, t + 0.07, 0.18, { gain: 0.045 }); },
  rattle: t => { for (let i = 0; i < 3; i++) hiss(t + i * 0.05 + Math.random() * 0.02, 0.03, { gain: 0.06, freq: 1500 + Math.random() * 1500, q: 3 }); },
  arrive: t => tone(620, t, 0.22, { type: 'triangle', gain: 0.05, to: 880 }),
  purr: t => { for (let i = 0; i < 7; i++) tone(62, t + i * 0.07, 0.06, { type: 'sawtooth', gain: 0.05 }); },
  click: t => hiss(t, 0.02, { gain: 0.18, freq: 1800, q: 2 }),
  startle: t => tone(700, t, 0.16, { type: 'triangle', gain: 0.06, to: 260 }),
  dud: t => tone(180, t, 0.08, { type: 'square', gain: 0.025 })
};

export function play(name) {
  if (!on || !ctx || ctx.state !== 'running') return;
  try { sounds[name](ctx.currentTime + 0.01); } catch { /* a missed sound is not worth an error */ }
}
