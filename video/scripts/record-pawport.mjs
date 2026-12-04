// Deterministic 1080p 30fps gameplay recorder for Pawport 90s intro video.
// Headless Chrome + virtual clock + JPEG pipe to ffmpeg
// with guaranteed try/finally cleanup of both Chrome and local HTTP server.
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

const timeline = JSON.parse(fs.readFileSync(path.join(baseDir, 'timeline.json'), 'utf8'));
const beatMap = Object.fromEntries(timeline.beats.map(b => [b.id, b]));

// Today at 14:15:00 local time so Node care-service.js dateKey(new Date()) matches 100%!
const today1415 = new Date();
today1415.setHours(14, 15, 0, 0);
const EPOCH_MS = today1415.getTime();

// Deterministic virtual clock shim.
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

async function recordSegment({ name, outPath, durationSec, mode, initialState, scriptFn }) {
  const fps = 30;
  const stepMs = 1000 / fps; // 33.333ms exact
  const totalFrames = Math.round(durationSec * fps);
  const srv = await startRecordServer({ epochMs: EPOCH_MS });
  srv.setMode(mode);

  let browser, ff;
  try {
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
    });
    const page = await browser.newPage();
    // 960x540 @2x = crisp 1920x1080; hasTouch=true activates Pawport's full-bleed .immersive mode!
    await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 2, hasTouch: true, isMobile: false });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));

    await page.evaluateOnNewDocument(vclockScript(EPOCH_MS));
    // Force full-bleed immersive layout regardless of matchMedia(pointer: fine) in headless Chrome
    await page.evaluateOnNewDocument(() => {
      const origMM = window.matchMedia.bind(window);
      window.matchMedia = q => (q.includes('pointer: fine') ? { matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : origMM(q));
      if (window.localStorage) {
        window.localStorage.clear();
      }
    });
    if (initialState) {
      await page.evaluateOnNewDocument((st, scope) => {
        localStorage.setItem('porchlight.v2', JSON.stringify(st));
        localStorage.setItem('porchlight.v2:' + scope, JSON.stringify(st));
        localStorage.setItem('porchlight.v2.migrated', '1');
      }, initialState, mode === 'device' ? 'http://cat-home.local' : 'simulator');
    }

    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.porchlight, { timeout: 15000 });
    // Warm up fonts, initial syncCare/syncDevice & initial camera image
    for (let i = 0; i < 20; i++) {
      const vcNow = await page.evaluate(d => window.__vc.step(d), 50);
      srv.setVcMs(vcNow);
      await new Promise(r => setTimeout(r, 15));
    }
    await page.evaluate(() => document.fonts.ready);

    // Spawn ffmpeg encoder
    ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      outPath,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const ffDone = completion(ff);
    let pipeErr; ff.stdin.on('error', e => { pipeErr = e; });

    let captured = 0;
    let onFrameHook = null;

    const S = {
      page, srv,
      get sec() { return captured / fps; },
      get frames() { return captured; },
      setOnFrame(fn) { onFrameHook = fn; },
      async frame1() {
        const vcNow = await page.evaluate(d => window.__vc.step(d), stepMs);
        srv.setVcMs(vcNow);
        if (onFrameHook) await onFrameHook(captured, vcNow);
        // Tiny real-time yield so localhost fetches complete deterministically
        await new Promise(r => setTimeout(r, 2));
        const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
        if (pipeErr) throw pipeErr;
        await new Promise((res, rej) => ff.stdin.write(buf, e => (e ? rej(e) : res())));
        captured++;
      },
      async waitTo(targetSec) {
        const targetFrame = Math.min(totalFrames, Math.round(targetSec * fps));
        while (captured < targetFrame) await S.frame1();
      },
      async adv(sec) {
        await S.waitTo(captured / fps + sec);
      },
      async tap(x, y) {
        // Warm Pawport coral touch ripple
        await page.evaluate((x, y) => {
          const d = document.createElement('div');
          d.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid rgba(217,100,79,.95);background:rgba(217,100,79,.22);box-shadow:0 0 12px rgba(217,100,79,.45);pointer-events:none;z-index:99999;opacity:0`;
          document.body.append(d);
          d.animate([{ transform: 'scale(.35)', opacity: 1 }, { transform: 'scale(1.45)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
          setTimeout(() => d.remove(), 460);
        }, x, y);
        await page.mouse.move(x, y);
        await S.adv(0.08);
        await page.mouse.down();
        await S.adv(0.06);
        await page.mouse.up();
        await new Promise(r => setTimeout(r, 25)); // let fetch triggered by click settle
      },
      async clickSel(sel, { index = 0, textIncludes = null } = {}) {
        const rect = await page.evaluate((s, idx, txt) => {
          let els = [...document.querySelectorAll(s)];
          if (txt) els = els.filter(e => e.textContent.toLowerCase().includes(txt.toLowerCase()));
          const el = els[idx];
          if (!el) return null;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: el.textContent.trim().slice(0, 40) };
        }, sel, index, textIncludes);
        if (!rect) throw new Error(`[${name}] Element not found: ${sel} (text=${textIncludes})`);
        await S.tap(rect.x, rect.y);
        return rect;
      },
      async smoothScroll(sel, targetTop, durSec = 0.6) {
        const startTop = await page.evaluate(s => {
          const el = document.querySelector(s);
          return el ? el.scrollTop : 0;
        }, sel);
        const steps = Math.max(2, Math.round(durSec * fps));
        for (let i = 1; i <= steps; i++) {
          const p = i / steps;
          const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          const top = startTop + (targetTop - startTop) * ease;
          await page.evaluate((s, y) => { const el = document.querySelector(s); if (el) el.scrollTop = y; }, sel, top);
          await S.frame1();
        }
      },
    };

    await scriptFn(S);
    // Pad smoothly to exact totalFrames
    await S.waitTo(durationSec);

    ff.stdin.end();
    const res = await ffDone;
    if (res.error || res.code !== 0) throw new Error(`ffmpeg failed: ${JSON.stringify(res)}`);
    const finalState = await page.evaluate(() => window.porchlight.state);
    const probeDur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', outPath], { encoding: 'utf8' }).trim());
    console.log(`[${name}] DONE: frames=${captured}/${totalFrames}, dur=${probeDur.toFixed(3)}s, errors=${errors.length}`);
    if (errors.length) console.warn(`[${name}] page errors:`, errors);
    return finalState;
  } finally {
    if (ff && ff.exitCode === null && ff.signalCode === null) { try { ff.stdin.destroy(); ff.kill(); } catch {} }
    if (browser) await browser.close().catch(() => {});
    await srv.close().catch(() => {});
  }
}

async function main() {
  // =========================================================================
  // PART 1: Simulated gameplay (B02_R01 second half -> end of B16_R11b)
  // Note: First 1.45s of B02_R01 (4.60 -> 6.05) is real hardware hero orbit B-roll!
  // So Part 1 gameplay starts at global t = 6.05s and ends at global t = 73.90s -> 67.85s!
  // =========================================================================
  const P1_ORIGIN = 6.05;
  const P1_END = beatMap.B16_R11b.t_end; // 73.90
  const P1_DUR = +(P1_END - P1_ORIGIN).toFixed(3); // 67.85s
  const t1 = globalSec => +(globalSec - P1_ORIGIN).toFixed(3);

  const part1FinalState = await recordSegment({
    name: 'part1_gameplay',
    outPath: path.join(clipsDir, 'part1_gameplay.mp4'),
    durationSec: P1_DUR,
    mode: 'simulator',
    initialState: null,
    async scriptFn(S) {
      // Name the real cat Mia right from the start
      await S.page.evaluate(() => { window.porchlight.state.real.name = 'Mia'; });

      // B02_R01 (6.05 -> 7.75): Hold on clean Pawport Home screen (♥ 0, Today card, 1 of 6 left today, Simulated)
      await S.waitTo(t1(beatMap.B03_R02a.t_start + 0.35));

      // B03_R02a (7.75 -> 10.25): "Today shows me what needs attention." -> Click Today
      await S.clickSel('#today');
      await S.waitTo(t1(beatMap.B04_R02b.t_start + 0.45));

      // B04_R02b (10.25 -> 15.15): "Before feeding, I check today's records and the remaining allowance."
      // Scroll smoothly down & open Today's record <details>
      await S.smoothScroll('#sheet-body', 420, 0.7);
      await S.clickSel('.care-history summary');
      await S.adv(0.15);
      await S.smoothScroll('#sheet-body', 580, 0.6);
      await S.waitTo(t1(beatMap.B05_R03.t_start + 0.35));

      // B05_R03 (15.15 -> 20.90): "My plan sets meal times, main-food targets, and a separate limit for extras."
      await S.clickSel('#sheet-body button', { textIncludes: 'Edit care plan' });
      await S.adv(1.5);
      await S.smoothScroll('#sheet-body', 240, 1.0);
      await S.adv(1.3);
      await S.smoothScroll('#sheet-body', 420, 0.8);
      await S.waitTo(t1(beatMap.B06_R04a.t_start - 0.15));

      // Return to Today sheet cleanly
      await S.clickSel('#sheet-close');
      await S.adv(0.25);
      await S.clickSel('#today');
      await S.adv(0.2);
      await S.smoothScroll('#sheet-body', 270, 0.55);

      // B06_R04a (20.90 -> 26.00): "Here, I've used up the extra-food allowance, but main food is still available."
      // Tap Freeze-dried (Extra food) -> shows "Extra-food allowance used. Choose main food."
      await S.clickSel('.care-foods button', { textIncludes: 'Freeze-dried' });
      await S.waitTo(t1(beatMap.B06_R04a.t_start + 3.15));
      // Tap Kibble (Main food) -> shows portion preview!
      await S.clickSel('.care-foods button', { textIncludes: 'Kibble' });
      await S.smoothScroll('#sheet-body', 310, 0.4);

      // B07_R04b (26.00 -> 30.50): "Before I confirm, I can see the portion size and how much will remain."
      // Hold clearly on "1 serving of Kibble. 0 left today after this." + "Serve 1 portion"
      await S.waitTo(t1(beatMap.B08_R05a.t_start + 0.85));

      // B08_R05a (30.50 -> 33.40): "In this simulation, I confirm one serving."
      await S.clickSel('.care-actions button.go', { textIncludes: 'Serve' });
      // Wait for simulated motor (portionMs = 2400ms) to finish and update care record!
      await S.waitTo(t1(beatMap.B09_R05b.t_start + 0.90));

      // B09_R05b (33.40 -> 38.05): "The record and remaining allowance update when it finishes."
      // Scroll briefly to Today's record showing 6/6 and new Kibble entry, then up to summary
      await S.smoothScroll('#sheet-body', 0, 0.65);
      await S.waitTo(t1(beatMap.B10_R06.t_start + 1.05));

      // B10_R06 (38.05 -> 42.40): "I record that I've checked the water."
      await S.smoothScroll('#sheet-body', 150, 0.4);
      await S.clickSel('.care-task button', { textIncludes: 'Water checked' });
      // Wait for settlement (+20 hearts!)
      await S.adv(0.4);
      await S.smoothScroll('#sheet-body', 0, 0.55);

      // B11_R08 (42.40 -> 47.20): "Completing today's care earns hearts, up to twenty per day."
      // Hold clearly on Care complete + 100% bar + 20 care hearts + ♥ 20 top-left!
      await S.waitTo(t1(beatMap.B12_R07.t_start + 0.35));

      // B12_R07 (47.20 -> 53.25): "Once the feeding allowance is used, I stop feeding and keep playing in the virtual porch."
      // Briefly show "Daily allowance reached. Enjoy the Meowdex and porch."
      await S.smoothScroll('#sheet-body', 290, 0.5);
      await S.adv(1.1);
      await S.clickSel('#sheet-close');
      await S.adv(0.25);
      // Open Porch -> Virtual porch -> fill virtual bowl with Kibble!
      await S.clickSel('#nav-porch');
      await S.adv(0.45);
      await S.clickSel('.care-foods button', { textIncludes: 'Kibble' });
      // Sheet auto-closes on click! Now ensure ginger cat Miso arrives right at the virtual bowl in eating pose!
      await S.adv(0.3);
      await S.page.evaluate(() => {
        const { state } = window.porchlight;
        // Speed up Miso's arrival cleanly so it walks right in during the end of B12 and eats on B13!
        state.nextVisit = 200;
      });
      await S.waitTo(t1(beatMap.B13_R09.t_start - 0.4));
      // Guarantee Miso is at the bowl in 'eat' pose with 'New' pill ready when B13 starts
      await S.page.evaluate(() => {
        const { state } = window.porchlight;
        if (!state.visitor || state.visitor.phase !== 'eating') {
          state.visitor = { id: 'miso', phase: 'eating', food: 0, mixed: false, pose: 'eat', shots: 0, left: 25000, poseLeft: 5000 };
          state.cats.miso.met = true;
          state.cats.miso.visits = Math.max(1, state.cats.miso.visits);
        }
      });
      await S.waitTo(t1(beatMap.B13_R09.t_start + 1.45));

      // B13_R09 (53.25 -> 56.85): "I photograph virtual cats to fill new journal [Meowdex] goals."
      await S.clickSel('#shutter');
      // Let polaroid flyPrint animation travel gracefully to Meowdex (~1.1s) + "+5" floater!
      await S.waitTo(t1(beatMap.B14_R10.t_start + 0.55));

      // B14_R10 (56.85 -> 62.80): "Each new discovery earns five hearts, with rewards for up to two discoveries a day."
      await S.clickSel('#nav-meowdex');
      await S.adv(0.4);
      // Scroll gently to show "1 / 2 rewarded discoveries today" + Miso's newly filled "At the bowl" photo!
      await S.smoothScroll('#sheet-body', 240, 0.85);
      await S.waitTo(t1(beatMap.B15_R11a.t_start - 0.15));

      // B15_R11a (62.80 -> 67.65): "I spend fifteen hearts on a blanket, and my virtual home grows."
      await S.clickSel('#sheet-close');
      await S.adv(0.2);
      await S.clickSel('#nav-porch');
      await S.adv(0.35);
      await S.smoothScroll('#sheet-body', 190, 0.45);
      await S.adv(0.6);
      // Buy Soft blanket (15 hearts: ♥ 25 -> ♥ 10)
      await S.clickSel('.up button.buy', { index: 0 });
      await S.adv(0.8);
      await S.clickSel('#sheet-close');

      // B16_R11b (67.65 -> 73.90): "These upgrades give me more to explore without increasing the real feeding allowance."
      // Show upgraded nest with warm blanket + switch briefly to Inside view so blanket is super clear,
      // while bottom dock clearly reads "No servings left today"!
      await S.adv(1.6);
      await S.clickSel('#tab-nest');
      await S.adv(2.4);
      await S.clickSel('#tab-bowl');
    },
  });

  // =========================================================================
  // PART 2: Real Camera Connected + Real Mia Visual Detection + Add to Meowdex
  // Global t = 73.90 -> 75.35 (1.45s) is real physical Mia entering lit cat house (DS-185 #09)!
  // So Part 2 Pawport Connected UI runs global t = 75.35 -> 82.25 = 6.90s!
  // =========================================================================
  const P2_ORIGIN = 75.35;
  const P2_END = beatMap.B18_R15b.t_end; // 82.25
  const P2_DUR = +(P2_END - P2_ORIGIN).toFixed(3); // 6.90s
  const t2 = globalSec => +(globalSec - P2_ORIGIN).toFixed(3);

  // Carry over exact continuous state from Part 1 (♥ 10, Soft blanket, Miso's 1 photo in Meowdex, Mia named!)
  part1FinalState.real.name = 'Mia';
  part1FinalState.visitor = null;
  part1FinalState.napper = null;
  part1FinalState.guest = null;
  part1FinalState.album = [];
  part1FinalState.careFoods = [true, true, false];
  part1FinalState.careCredit = { ...(part1FinalState.careCredit || {}), 'http://cat-home.local': 20 };

  await recordSegment({
    name: 'part2_real_mia',
    outPath: path.join(clipsDir, 'part2_real_mia.mp4'),
    durationSec: P2_DUR,
    mode: 'device',
    initialState: part1FinalState,
    async scriptFn(S) {
      // Feed real clean-cropped Mia bowl frames 1-to-1 into #cam-img on every captured frame!
      S.setOnFrame(async (frameIdx) => {
        const miaIdx = frameIdx + 1;
        S.srv.setMiaFrame(miaIdx);
        await S.page.evaluate(async idx => {
          const img = document.getElementById('cam-img');
          if (!img) return;
          const url = `/_rec/mia/${idx}.jpg`;
          await new Promise(resolve => {
            const tmp = new Image();
            tmp.onload = () => { img.src = url; resolve(); };
            tmp.onerror = resolve;
            tmp.src = url;
          });
          const note = document.getElementById('cam-note');
          if (note) note.hidden = true;
        }, miaIdx);
      });

      // Start with real Mia frame loaded immediately + native visual sighting detection active!
      await S.adv(0.25);
      await S.page.evaluate(() => {
        window.porchlight.state.real.name = 'Mia';
        window.porchlight.sighting('bowl', 20000);
      });

      // Hold clearly so viewer sees real Mia moving at the bowl with native "Mia" + "New" + pulsing coral shutter!
      await S.waitTo(t2(beatMap.B17_R15a.t_start + 2.85)); // ~76.75s right on "capture a photo"

      // Capture that exact real Mia photo via shutter into Camera roll so Beat 18 clicks "Add to Meowdex"!
      await S.page.evaluate(() => {
        const { state } = window.porchlight;
        window.__savedGuest = state.guest;
        state.guest = null;
        state.album = [];
      });
      await S.clickSel('#shutter');
      await S.page.evaluate(() => {
        const { state } = window.porchlight;
        if (window.__savedGuest) {
          state.guest = window.__savedGuest;
          delete window.__savedGuest;
        }
        // Keep exactly ONE crisp captured Mia photo (suppress auto keepSighting duplicate)
        if (state.album.length > 1) state.album.length = 1;
      });

      // Pause briefly to admire flash & "Kept in the camera roll."
      await S.waitTo(t2(beatMap.B18_R15b.t_start + 0.15)); // ~78.15s right on "choose 'Add to journal'"

      // Ensure no late keepSighting added a duplicate before opening Meowdex
      await S.page.evaluate(() => {
        const { state } = window.porchlight;
        if (state.album.length > 1) state.album.length = 1;
      });

      // Open Meowdex -> scroll straight to Camera roll showing THAT EXACT REAL MIA PHOTO + "Add to Meowdex" button!
      await S.clickSel('#nav-meowdex');
      await S.adv(0.15);
      const rollTop = await S.page.evaluate(() => {
        const body = document.getElementById('sheet-body');
        const btn = document.querySelector('#sheet-body button.keep');
        if (!body || !btn) return 9999;
        return Math.max(0, btn.offsetTop - 220);
      });
      await S.smoothScroll('#sheet-body', rollTop, 0.50);
      await S.adv(0.55);

      // Tap coral "Add to Meowdex" button -> real Mia photo moves into Mia's Meowdex page + ♥ 10 -> ♥ 15!
      await S.clickSel('#sheet-body button.keep', { textIncludes: 'Add to Meowdex' });
      await S.adv(0.30);

      // Scroll smoothly right up to Mia's Meowdex page so viewer sees THAT SAME REAL MIA PHOTO saved in collection!
      await S.smoothScroll('#sheet-body', 0, 0.65);
    },
  });
}

main().catch(err => { console.error(err); process.exit(1); });
