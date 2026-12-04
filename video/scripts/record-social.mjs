// Deterministic 1080p 30fps recorder for Pawport Social Showcase (part3_social.mp4):
//   - Direction B: Shared Home family care ledger (Mom / You synced, prevents double-feeding) + shared Mia Meowdex
//   - Direction A: Friends' porches (Lin's porch / Tofu, Ken's porch / Pepper) + share Mia's real postcard + live visit Lin's dusk porch
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { startRecordServer } from './record-server.mjs';

const puppeteer = (await import(process.env.PUPPETEER_MODULE || 'puppeteer-core')).default;

const here = path.dirname(fileURLToPath(import.meta.url));
const baseDir = path.resolve(here, '..');
const clipsDir = path.join(baseDir, 'assets', 'captures');
fs.mkdirSync(clipsDir, { recursive: true });

const today1415 = new Date();
today1415.setHours(14, 15, 0, 0);
const EPOCH_MS = today1415.getTime();

const vclockScript = (epochMs) => `(() => {
  const w = window, vc = (w.__vc = { now: 0, seq: 0 });
  const EPOCH = ${epochMs};
  const timers = new Map();
  let rafQ = [], nextId = 1;
  const RealDate = Date;
  w.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(EPOCH + vc.now); }
    static now() { return EPOCH + vc.now; }
  };
  performance.now = () => vc.now + 1;
  let s = 42;
  Math.random = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const add = (fn, ms, args, every) => {
    const id = nextId++;
    timers.set(id, { id, fn, args, t: vc.now + Math.max(0, +ms || 0), every, seq: vc.seq++ });
    return id;
  };
  w.setTimeout = (fn, ms, ...a) => add(fn, ms, a, 0);
  w.setInterval = (fn, ms, ...a) => add(fn, ms, a, Math.max(1, +ms || 1));
  w.clearTimeout = w.clearInterval = id => { timers.delete(id); };
  w.requestAnimationFrame = cb => { const id = nextId++; rafQ.push({ id, cb }); return id; };
  w.cancelAnimationFrame = id => { rafQ = rafQ.filter(r => r.id !== id); };
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  function stepAnimations() {
    for (const a of document.getAnimations()) {
      if (a.__t0 === undefined) {
        a.__t0 = vc.now - (typeof a.currentTime === 'number' ? a.currentTime : 0);
        try { a.pause(); } catch (e) {}
      }
      const t = vc.now - a.__t0;
      const tm = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      try {
        if (tm && Number.isFinite(tm.endTime) && t >= tm.endTime) a.finish();
        else a.currentTime = t;
      } catch (e) {}
    }
  }
  vc.step = async dt => {
    const target = vc.now + dt;
    for (;;) {
      let best = null;
      for (const tm of timers.values()) {
        if (tm.t <= target && (!best || tm.t < best.t || (tm.t === best.t && tm.seq < best.seq))) best = tm;
      }
      if (!best) break;
      vc.now = Math.max(vc.now, best.t);
      if (best.every) { best.t += best.every; best.seq = vc.seq++; } else timers.delete(best.id);
      try { if (typeof best.fn === 'function') best.fn(...best.args); } catch (e) { console.error('timer', e); }
      await flush();
    }
    vc.now = target;
    const q = rafQ; rafQ = [];
    for (const r of q) { try { r.cb(vc.now); } catch (e) { console.error('raf', e); } }
    await flush();
    stepAnimations();
    return vc.now;
  };
})();`;

const completion = child => new Promise(res => {
  child.once('error', error => res({ error }));
  child.once('close', (code, signal) => res({ code, signal }));
});

async function main() {
  const fps = 30;
  const stepMs = 1000 / fps;
  const durationSec = 13.20;
  const totalFrames = Math.round(durationSec * fps); // 396 frames
  const outPath = path.join(clipsDir, 'part3_social.mp4');

  const miaJpgB64 = fs.readFileSync(path.join(baseDir, 'assets', 'mia', 'frames', 'f_0165.jpg')).toString('base64');
  const miaDataUrl = `data:image/jpeg;base64,${miaJpgB64}`;

  const srv = await startRecordServer({ epochMs: EPOCH_MS });
  srv.setMode('device');
  srv.setMiaFrame(165);

  const initialState = {
    v: 2,
    hearts: 15,
    earned: 25,
    day: `${today1415.getFullYear()}-${String(today1415.getMonth() + 1).padStart(2, '0')}-${String(today1415.getDate()).padStart(2, '0')}`,
    discoveries: 2,
    up: { blanket: 1, bowl: 0, catnip: 0 },
    stock: [16, 18, 20],
    bowl: [0, 0, 0],
    empty: true,
    visitor: null,
    napper: null,
    guest: null,
    real: { name: 'Mia', shots: { day: true } },
    cats: {
      miso: { met: true, bond: 6, shots: { look: true } },
      pepper: { met: false, bond: 0, shots: {} },
      tofu: { met: false, bond: 0, shots: {} },
      inky: { met: false, bond: 0, shots: {} },
      clem: { met: false, bond: 0, shots: {} },
    },
    photos: {
      'real:day': { src: miaDataUrl, at: EPOCH_MS - 30000 },
    },
    album: [],
    careCredit: { 'http://cat-home.local': 20 },
    careFoods: [true, true, false],
    careFeeds: [],
    settings: { sound: false, nudge: false, band: null },
    lastSeen: EPOCH_MS,
  };

  let browser, ff;
  try {
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 2, hasTouch: true, isMobile: false });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));

    await page.evaluateOnNewDocument(vclockScript(EPOCH_MS));
    await page.evaluateOnNewDocument((st) => {
      const origMM = window.matchMedia.bind(window);
      window.matchMedia = q => (q.includes('pointer: fine') ? { matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : origMM(q));
      localStorage.clear();
      localStorage.setItem('porchlight.v2', JSON.stringify(st));
      localStorage.setItem('porchlight.v2:http://cat-home.local', JSON.stringify(st));
      localStorage.setItem('porchlight.v2.migrated', '1');
    }, initialState);

    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.porchlight, { timeout: 15000 });
    for (let i = 0; i < 20; i++) {
      const vcNow = await page.evaluate(d => window.__vc.step(d), 50);
      srv.setVcMs(vcNow);
      await new Promise(r => setTimeout(r, 15));
    }
    await page.evaluate(async (miaSrc) => {
      await document.fonts.ready;
      // Ensure Mia frame renders crisply in viewfinder before opening Neighbors
      const img = document.getElementById('cam-img');
      if (img) {
        await new Promise(resolve => {
          const tmp = new Image();
          tmp.onload = () => { img.src = miaSrc; resolve(); };
          tmp.onerror = resolve;
          tmp.src = miaSrc;
        });
      }
      const note = document.getElementById('cam-note');
      if (note) note.hidden = true;
      window.porchlight.sighting('bowl', 20000);
    }, miaDataUrl);

    ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      outPath,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const ffDone = completion(ff);
    let pipeErr; ff.stdin.on('error', e => { pipeErr = e; });

    let captured = 0;
    const frame1 = async () => {
      const vcNow = await page.evaluate(d => window.__vc.step(d), stepMs);
      srv.setVcMs(vcNow);
      await new Promise(r => setTimeout(r, 2));
      const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
      if (pipeErr) throw pipeErr;
      await new Promise((res, rej) => ff.stdin.write(buf, e => (e ? rej(e) : res())));
      captured++;
    };
    const waitTo = async targetSec => {
      const targetFrame = Math.min(totalFrames, Math.round(targetSec * fps));
      while (captured < targetFrame) await frame1();
    };
    const adv = async sec => waitTo(captured / fps + sec);
    const tap = async (x, y) => {
      await page.evaluate((x, y) => {
        const d = document.createElement('div');
        d.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid rgba(217,100,79,.95);background:rgba(217,100,79,.22);box-shadow:0 0 12px rgba(217,100,79,.45);pointer-events:none;z-index:99999;opacity:0`;
        document.body.append(d);
        d.animate([{ transform: 'scale(.35)', opacity: 1 }, { transform: 'scale(1.45)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
        setTimeout(() => d.remove(), 460);
      }, x, y);
      await page.mouse.move(x, y);
      await adv(0.08);
      await page.mouse.down();
      await adv(0.06);
      await page.mouse.up();
      await new Promise(r => setTimeout(r, 25));
    };
    const clickSel = async (sel, { index = 0, textIncludes = null } = {}) => {
      const rect = await page.evaluate((s, idx, txt) => {
        let els = [...document.querySelectorAll(s)];
        if (txt) els = els.filter(e => e.textContent.toLowerCase().includes(txt.toLowerCase()));
        const el = els[idx];
        if (!el) return null;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: el.textContent.trim().slice(0, 40) };
      }, sel, index, textIncludes);
      if (!rect) throw new Error(`Element not found: ${sel} (text=${textIncludes})`);
      await tap(rect.x, rect.y);
    };
    const smoothScroll = async (sel, targetTop, durSec = 0.65) => {
      const startTop = await page.evaluate(s => document.querySelector(s)?.scrollTop || 0, sel);
      const steps = Math.max(2, Math.round(durSec * fps));
      for (let i = 1; i <= steps; i++) {
        const p = i / steps;
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const top = startTop + (targetTop - startTop) * ease;
        await page.evaluate((s, y) => { const el = document.querySelector(s); if (el) el.scrollTop = y; }, sel, top);
        await frame1();
      }
    };

    // 0.00 -> 0.55s: Home screen with Connected cat house & Neighbors in dock -> Tap Neighbors!
    await waitTo(0.45);
    await clickSel('#nav-social');

    // 0.60 -> 5.45s (B19_SOC1): Shared home ledger (Recorded by Mom / Recorded by you) + Mia's Meowdex synced!
    await waitTo(5.35);

    // 5.35 -> 6.15s: Smooth scroll down to Friends' porches (Lin's porch / Tofu, Ken's porch / Pepper)
    const friendsTop = await page.evaluate(() => {
      const sections = document.querySelectorAll('#sheet-body .page');
      return sections[1] ? Math.max(0, sections[1].offsetTop - 16) : 320;
    });
    await smoothScroll('#sheet-body', friendsTop, 0.75);

    // 6.15 -> 6.75s: Brief settle on Friends' porches -> Tap "Share Mia's photo" on Lin's porch!
    await waitTo(6.75);
    await clickSel('[data-neighbor="lin"] button.keep');

    // 6.90 -> 9.05s: Postcard sent preview with Mia's real "By day" photo clearly visible!
    await waitTo(9.00);

    // 9.00s: Tap "Visit porch" on Lin's porch -> Live dusk porch with Tofu, Soft blanket, catnip pot & Visiting banner!
    await clickSel('[data-neighbor="lin"] button.plain');

    // 9.20 -> 13.20s: Hold warmly on Lin's dusk porch with Tofu & "Visiting Lin's porch" banner
    await waitTo(durationSec);

    ff.stdin.end();
    const res = await ffDone;
    if (res.error || res.code !== 0) throw new Error(`ffmpeg failed: ${JSON.stringify(res)}`);
    const probeDur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', outPath], { encoding: 'utf8' }).trim());
    console.log(`[part3_social] DONE: frames=${captured}/${totalFrames}, dur=${probeDur.toFixed(3)}s, errors=${errors.length}`);
    if (errors.length) console.warn('page errors:', errors);
  } finally {
    if (ff && ff.exitCode === null && ff.signalCode === null) { try { ff.stdin.destroy(); ff.kill(); } catch {} }
    if (browser) await browser.close().catch(() => {});
    await srv.close().catch(() => {});
  }
}

main().catch(err => { console.error(err); process.exit(1); });
