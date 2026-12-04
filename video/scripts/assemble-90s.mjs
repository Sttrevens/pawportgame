// Assemble the Color-Mastered 90.000s (2,700-frame) Pawport 1080p30 BT.709 video (portable relative paths):
//   - Apple AVFoundation HLG->SDR live-action clips (video/assets/live/)
//   - Cohesive warm BT.709 color grade on hardware, phone macro, and UI captures + complete H.264 VUI BT.709 flags
//   - 3 Bespoke Real <-> Virtual Product Transitions (7-point birch house morph, locked doorway portal dive, 1px viewfinder fly-dock)
//   - 2 Dynamic Sliding Hardware <-> UI Split-Screens + animated Fraunces end card w/ CC credits
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const videoDir = path.resolve(here, '..');
const repoRoot = path.resolve(videoDir, '..');
const assetsDir = path.join(videoDir, 'assets');
const buildDir = path.join(videoDir, '.build');
const clipsDir = path.join(buildDir, 'clips');
const transWorkDir = path.join(buildDir, 'trans');
const titleFramesDir = path.join(buildDir, 'title_frames');
const platesDir = path.join(assetsDir, 'plates');
const fontsDir = path.join(repoRoot, 'porchlight', 'public', 'fonts');
for (const d of [clipsDir, transWorkDir, titleFramesDir]) fs.mkdirSync(d, { recursive: true });

const sdrDir = path.join(assetsDir, 'live');
const hwDir = path.join(assetsDir, 'hardware');
const phoneDir = path.join(assetsDir, 'phone');
const capDir = path.join(assetsDir, 'captures');
const audioDir = path.join(assetsDir, 'audio');

const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const timeline = JSON.parse(fs.readFileSync(path.join(videoDir, 'timeline.json'), 'utf8'));

const LIVE_GRADE = 'eq=contrast=1.05:brightness=-0.008:saturation=1.08:gamma=0.97';
const HW_GRADE   = 'eq=contrast=1.10:brightness=-0.018:saturation=1.20:gamma=0.95';
const UI_CONV    = 'scale=1920:1080:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,eq=contrast=1.07:brightness=-0.012:saturation=1.18:gamma=0.94';
const BT709_ENC  = [
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', '30',
  '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
];

const ff = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const probeFrames = p => Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames', '-of', 'default=nw=1:nk=1', p], { encoding: 'utf8' }).trim());
const b64Font = fn => fs.readFileSync(path.join(fontsDir, fn)).toString('base64');
const easeInOutCubic = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOutCubic = p => 1 - Math.pow(1 - p, 3);
const clamp01 = v => Math.max(0, Math.min(1, v));

function extractGradedFrames1080(src, ss, count, outDir, { kind = 'hw', padTail = false } = {}) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const vf = kind === 'ui'
    ? ['scale=1920:1080', 'fps=30', 'setsar=1', 'eq=contrast=1.07:brightness=-0.012:saturation=1.18:gamma=0.94']
    : ['scale=1920:1080:force_original_aspect_ratio=increase', 'crop=1920:1080', 'fps=30', 'setsar=1', HW_GRADE];
  if (padTail) vf.push('tpad=stop_mode=clone:stop_duration=1.2');
  ff(['-ss', String(ss), '-i', src, '-an', '-vf', vf.join(','), '-frames:v', String(count), '-q:v', '2', path.join(outDir, 'f_%03d.jpg')]);
  const files = fs.readdirSync(outDir).filter(f => f.endsWith('.jpg')).sort();
  if (files.length !== count) throw new Error(`extractGradedFrames1080 ${outDir}: got ${files.length}, expected ${count}`);
  return files.map(f => path.join(outDir, f));
}

function imgDataUrl(p) {
  return `data:image/jpeg;base64,${fs.readFileSync(p).toString('base64')}`;
}

async function loadPuppeteer() {
  const mod = await import(process.env.PUPPETEER_MODULE || 'puppeteer-core');
  return mod.default || mod;
}

async function renderBespokeTransitionsAndTitle(titleTotalFrames) {
  const puppeteer = await loadPuppeteer();
  const part1 = path.join(capDir, 'part1_gameplay.mp4');
  const part2 = path.join(capDir, 'part2_real_mia.mp4');
  const hw14 = path.join(hwDir, '14_1747927153.mov');
  const hw09 = path.join(hwDir, '09_2072218362.mov');

  const t1Real = extractGradedFrames1080(hw14, 4.80, 30, path.join(transWorkDir, 't1_real'), { kind: 'hw' });
  const t1VirtRaw = extractGradedFrames1080(part1, 0.00, 24, path.join(transWorkDir, 't1_virt'), { kind: 'ui' });
  const t1Virt = [...Array(6).fill(t1VirtRaw[0]), ...t1VirtRaw];

  const t2Virt = extractGradedFrames1080(part1, 67.33, 21, path.join(transWorkDir, 't2_virt'), { kind: 'ui', padTail: true });
  const t2Real = extractGradedFrames1080(hw09, 14.55, 21, path.join(transWorkDir, 't2_real'), { kind: 'hw' });

  const t3Real = extractGradedFrames1080(hw09, 16.517, 21, path.join(transWorkDir, 't3_real'), { kind: 'hw' });
  const t3VirtRaw = extractGradedFrames1080(part2, 0.00, 17, path.join(transWorkDir, 't3_virt'), { kind: 'ui' });
  const t3Virt = [...Array(4).fill(t3VirtRaw[0]), ...t3VirtRaw];

  const t1OutDir = path.join(transWorkDir, 't1_out');
  const t2OutDir = path.join(transWorkDir, 't2_out');
  const t3OutDir = path.join(transWorkDir, 't3_out');
  for (const d of [t1OutDir, t2OutDir, t3OutDir, titleFramesDir]) {
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
  }

  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });

    // 1. Transition #1: 7-point silhouette Real Birch Cat House -> Virtual Birch Cat House Morph
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#F6ECE0;position:relative;}
      #virt{position:absolute;inset:0;width:1920px;height:1080px;transform-origin:304px 623px;will-change:transform,opacity;}
      #real-wrap{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;overflow:hidden;will-change:transform,opacity,clip-path;}
      #house-poly{position:absolute;inset:0;width:1920px;height:1080px;will-change:clip-path;}
      #real{position:absolute;inset:0;width:1920px;height:1080px;display:block;}
      #scan-glow{position:absolute;top:240px;left:0;width:130px;height:660px;pointer-events:none;background:linear-gradient(90deg,transparent 0%,rgba(255,244,224,0.85) 48%,rgba(244,190,152,0.55) 68%,transparent 100%);filter:blur(12px);opacity:0;}
      #scan-line{position:absolute;top:260px;left:0;width:4px;height:600px;pointer-events:none;background:linear-gradient(180deg,transparent,rgba(255,250,240,0.95) 20%,rgba(255,246,232,0.95) 80%,transparent);box-shadow:0 0 18px 5px rgba(246,196,158,0.65);opacity:0;}
    </style></head><body>
      <img id="virt"><div id="real-wrap"><div id="house-poly"><img id="real"></div></div>
      <div id="scan-glow"></div><div id="scan-line"></div>
    </body></html>`, { waitUntil: 'load' });

    const polyStart = [[0, 35], [0, 0], [44.6, 0], [100, 0], [100, 37.5], [100, 100], [0, 100]];
    const polyHouse = [[15.1, 33.5], [10.2, 34.3], [44.6, 1.3], [82.9, 37.5], [76.5, 36.2], [75.3, 97.6], [15.4, 96.6]];

    for (let i = 0; i < 30; i++) {
      const p = i / 29;
      const moveP = easeInOutCubic(clamp01(p / 0.58));
      const scale = 1.0 - 0.55 * moveP;
      const tx = -84 * moveP;
      const ty = 344 * moveP;
      const virtScale = 1.24 - 0.24 * easeOutCubic(clamp01(p / 0.68));
      const virtOp = clamp01(p / 0.24);
      const polyP = easeInOutCubic(clamp01(p / 0.54));
      const polyCss = 'polygon(' + polyStart.map(([sx, sy], k) => {
        const [ex, ey] = polyHouse[k];
        return `${(sx + (ex - sx) * polyP).toFixed(2)}% ${(sy + (ey - sy) * polyP).toFixed(2)}%`;
      }).join(', ') + ')';
      const scanP = easeInOutCubic(clamp01((p - 0.44) / 0.50));
      const wipeLeftInRealPx = 190 + scanP * (1620 - 190);
      const wrapClip = p > 0.44 ? `inset(0px 0px 0px ${wipeLeftInRealPx.toFixed(1)}px)` : 'none';
      const realOp = p > 0.84 ? Math.max(0, 1 - (p - 0.84) / 0.14) : 1;
      const screenScanX = tx + wipeLeftInRealPx * scale;
      const scanVis = (p >= 0.42 && p <= 0.96) ? Math.sin(Math.PI * clamp01((p - 0.42) / 0.54)) : 0;

      await page.evaluate(async (rSrc, vSrc, st) => {
        const load = (el, src) => new Promise(res => { el.onload = res; el.src = src; });
        await Promise.all([load(document.getElementById('real'), rSrc), load(document.getElementById('virt'), vSrc)]);
        const v = document.getElementById('virt');
        v.style.transform = `scale(${st.virtScale.toFixed(5)})`;
        v.style.opacity = st.virtOp.toFixed(4);
        const rw = document.getElementById('real-wrap');
        rw.style.transform = `translate3d(${st.tx.toFixed(2)}px,${st.ty.toFixed(2)}px,0) scale(${st.scale.toFixed(5)})`;
        rw.style.clipPath = st.wrapClip;
        rw.style.opacity = st.realOp.toFixed(4);
        document.getElementById('house-poly').style.clipPath = st.polyCss;
        const sg = document.getElementById('scan-glow');
        const sl = document.getElementById('scan-line');
        sg.style.transform = `translate3d(${(st.screenScanX - 65).toFixed(2)}px,0,0)`;
        sg.style.opacity = (st.scanVis * 0.92).toFixed(4);
        sl.style.transform = `translate3d(${(st.screenScanX - 2).toFixed(2)}px,0,0)`;
        sl.style.opacity = (st.scanVis * 0.95).toFixed(4);
      }, imgDataUrl(t1Real[i]), imgDataUrl(t1Virt[i]), { virtScale, virtOp, tx, ty, scale, polyCss, wrapClip, realOp, screenScanX, scanVis });
      await page.screenshot({ path: path.join(t1OutDir, `f_${String(i).padStart(3, '0')}.png`) });
    }
    ff(['-framerate', '30', '-i', path.join(t1OutDir, 'f_%03d.png'), '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', ...BT709_ENC, path.join(transWorkDir, 't1_morph.mp4')]);

    // 2. Transition #2: Locked Doorway Portal Dive -> Real Cat House Mia
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#2A1F19;position:relative;}
      #virt{position:absolute;inset:0;width:1920px;height:1080px;transform-origin:304px 623px;will-change:transform,opacity;}
      #real-mask{position:absolute;inset:0;width:1920px;height:1080px;overflow:hidden;will-change:clip-path,opacity;}
      #real{position:absolute;inset:0;width:1920px;height:1080px;transform-origin:50% 50%;will-change:transform;}
      #ring{position:absolute;border-radius:50%;pointer-events:none;box-shadow:0 0 46px 18px rgba(255,224,166,0.75), inset 0 0 38px 12px rgba(255,232,184,0.65);border:5px solid rgba(255,244,218,0.82);opacity:0;}
    </style></head><body>
      <img id="virt"><div id="real-mask"><img id="real"></div><div id="ring"></div>
    </body></html>`, { waitUntil: 'load' });

    for (let i = 0; i < 21; i++) {
      const p = i / 20;
      const e = easeInOutCubic(p);
      const vScale = 1.0 + 4.8 * Math.pow(e, 1.15);
      const cx = 304, cy = 623;
      const portalP = easeInOutCubic(clamp01((p - 0.08) / 0.80));
      const rad = 104 + Math.pow(portalP, 1.35) * 1780;
      const realOp = clamp01((p - 0.06) / 0.20);
      const realScale = 1.24 - 0.24 * easeOutCubic(p);
      const ringOp = (p >= 0.06 && p <= 0.84) ? Math.sin(Math.PI * clamp01((p - 0.06) / 0.78)) * 0.88 : 0;

      await page.evaluate(async (vSrc, rSrc, st) => {
        const load = (el, src) => new Promise(res => { el.onload = res; el.src = src; });
        await Promise.all([load(document.getElementById('virt'), vSrc), load(document.getElementById('real'), rSrc)]);
        document.getElementById('virt').style.transform = `scale(${st.vScale.toFixed(4)})`;
        const rm = document.getElementById('real-mask');
        rm.style.clipPath = `circle(${st.rad.toFixed(1)}px at ${st.cx}px ${st.cy}px)`;
        rm.style.opacity = st.realOp.toFixed(4);
        document.getElementById('real').style.transform = `scale(${st.realScale.toFixed(4)})`;
        const rg = document.getElementById('ring');
        rg.style.left = `${(st.cx - st.rad).toFixed(1)}px`;
        rg.style.top = `${(st.cy - st.rad).toFixed(1)}px`;
        rg.style.width = `${(st.rad * 2).toFixed(1)}px`;
        rg.style.height = `${(st.rad * 2).toFixed(1)}px`;
        rg.style.opacity = st.ringOp.toFixed(4);
      }, imgDataUrl(t2Virt[i]), imgDataUrl(t2Real[i]), { vScale, cx, cy, rad, realOp, realScale, ringOp });
      await page.screenshot({ path: path.join(t2OutDir, `f_${String(i).padStart(3, '0')}.png`) });
    }
    ff(['-framerate', '30', '-i', path.join(t2OutDir, 'f_%03d.png'), '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', ...BT709_ENC, path.join(transWorkDir, 't2_portal.mp4')]);

    // 3. Transition #3: Full-Screen Real Mia -> 1px Fly-Dock into #cam-img Viewfinder
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#F6ECE0;position:relative;}
      #virt{position:absolute;inset:0;width:1920px;height:1080px;transform-origin:75% 25%;will-change:transform,opacity;}
      #fly{position:absolute;overflow:hidden;will-change:left,top,width,height,border-radius,opacity,box-shadow;}
      #fly img{width:100%;height:100%;object-fit:cover;display:block;}
    </style></head><body>
      <img id="virt"><div id="fly"><img id="real"></div>
    </body></html>`, { waitUntil: 'load' });

    const TGT = { l: 1436, t: 44, w: 430, h: 322, r: 20 };
    for (let i = 0; i < 21; i++) {
      const p = i / 20;
      const e = easeInOutCubic(clamp01(p / 0.86));
      const l = TGT.l * e, t = TGT.t * e;
      const w = 1920 + (TGT.w - 1920) * e, h = 1080 + (TGT.h - 1080) * e, r = TGT.r * e;
      const virtScale = 1.06 - 0.06 * easeOutCubic(p);
      const virtOp = clamp01(p / 0.35);
      const flyOp = p > 0.70 ? Math.max(0, 1 - (p - 0.70) / 0.30) : 1;
      const shadowOp = Math.sin(Math.PI * clamp01(p / 0.88)) * 0.36;
      const borderOp = clamp01(e * 1.4) * (1 - clamp01((p - 0.75) / 0.25)) * 0.88;

      await page.evaluate(async (vSrc, rSrc, st) => {
        const load = (el, src) => new Promise(res => { el.onload = res; el.src = src; });
        await Promise.all([load(document.getElementById('virt'), vSrc), load(document.getElementById('real'), rSrc)]);
        const v = document.getElementById('virt');
        v.style.transform = `scale(${st.virtScale.toFixed(4)})`;
        v.style.opacity = st.virtOp.toFixed(4);
        const f = document.getElementById('fly');
        f.style.left = `${st.l.toFixed(2)}px`;
        f.style.top = `${st.t.toFixed(2)}px`;
        f.style.width = `${st.w.toFixed(2)}px`;
        f.style.height = `${st.h.toFixed(2)}px`;
        f.style.borderRadius = `${st.r.toFixed(1)}px`;
        f.style.opacity = st.flyOp.toFixed(4);
        f.style.boxShadow = `0 18px 48px rgba(42,30,22,${st.shadowOp.toFixed(3)}), 0 0 0 3px rgba(217,100,79,${st.borderOp.toFixed(3)})`;
      }, imgDataUrl(t3Virt[i]), imgDataUrl(t3Real[i]), { l, t, w, h, r, virtScale, virtOp, flyOp, shadowOp, borderOp });
      await page.screenshot({ path: path.join(t3OutDir, `f_${String(i).padStart(3, '0')}.png`) });
    }
    ff(['-framerate', '30', '-i', path.join(t3OutDir, 'f_%03d.png'), '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', ...BT709_ENC, path.join(transWorkDir, 't3_flydock.mp4')]);

    // 4. Animated Fraunces End Card + CC Credits
    const nunitoB64 = b64Font('nunito.woff2');
    const frauncesB64 = b64Font('fraunces.woff2');
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      @font-face { font-family: 'Nunito'; src: url(data:font/woff2;base64,${nunitoB64}) format('woff2'); font-weight: 400 700; }
      @font-face { font-family: 'Fraunces'; src: url(data:font/woff2;base64,${frauncesB64}) format('woff2'); font-weight: 400 700; }
      * { box-sizing: border-box; margin: 0; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; position: relative; background: radial-gradient(circle at 50% 44%, #FFF9EF 0%, #F7EBDC 54%, #E6D2B8 100%); display: grid; place-items: center; }
      .card { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 20px; will-change: transform; }
      .heart { width: 50px; height: 50px; fill: #D95E47; margin-bottom: 6px; }
      h1 { font-family: 'Fraunces', serif; font-weight: 600; font-size: 98px; line-height: 1.05; letter-spacing: -0.02em; color: #3A2C26; }
      .sub { font-family: 'Nunito', sans-serif; font-weight: 600; font-size: 32px; color: #635047; margin-top: 4px; }
      .by { font-family: 'Nunito', sans-serif; font-weight: 600; font-size: 24px; color: #7E6A5F; margin-top: 26px; letter-spacing: 0.02em; }
      .credits { position: absolute; right: 44px; bottom: 26px; text-align: right; font-family: 'Nunito', sans-serif; font-weight: 500; font-size: 16px; line-height: 1.48; color: rgba(99, 80, 71, 0.78); }
    </style></head><body>
      <div class="card" id="card">
        <svg class="heart" viewBox="0 0 16 16"><path d="M8 14.2C7.4 13.7 1.6 9.5 1.6 5.4 1.6 3.1 3.3 1.5 5.4 1.5c1.2 0 2.1.6 2.6 1.5.5-.9 1.4-1.5 2.6-1.5 2.1 0 3.8 1.6 3.8 3.9 0 4.1-5.8 8.3-6.4 8.8z"/></svg>
        <h1>Pawport</h1>
        <p class="sub">A daily cat-care game for a smart cat house</p>
        <p class="by">Rongze Xie</p>
      </div>
      <div class="credits" id="credits">
        Music: "Wholesome" by Kevin MacLeod (incompetech.com, CC BY 4.0)<br>
        Foley: Freesound &amp; Kenney (CC0)
      </div>
    </body></html>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    for (let i = 0; i < titleTotalFrames; i++) {
      const p = i / Math.max(1, titleTotalFrames - 1);
      const easeOut = 1 - Math.pow(1 - p, 3);
      const scale = 1.045 - 0.045 * easeOut;
      const ty = 10 * (1 - easeOut);
      const credOp = Math.min(1, Math.max(0, (p - 0.12) / 0.25));
      await page.evaluate((sc, y, cop) => {
        document.getElementById('card').style.transform = `translateY(${y.toFixed(2)}px) scale(${sc.toFixed(5)})`;
        document.getElementById('credits').style.opacity = cop.toFixed(4);
      }, scale, ty, credOp);
      await page.screenshot({ path: path.join(titleFramesDir, `t_${String(i).padStart(3, '0')}.png`) });
    }
    const fadeOutSt = ((titleTotalFrames - 13) / 30).toFixed(3);
    ff([
      '-framerate', '30', '-i', path.join(titleFramesDir, 't_%03d.png'),
      '-vf', `scale=in_range=full:out_range=tv:out_color_matrix=bt709,fps=30,format=yuv420p,fade=t=out:st=${fadeOutSt}:d=0.433`,
      ...BT709_ENC,
      path.join(clipsDir, 's14_title.mp4'),
    ]);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  return {
    t1: path.join(transWorkDir, 't1_morph.mp4'),
    t2: path.join(transWorkDir, 't2_portal.mp4'),
    t3: path.join(transWorkDir, 't3_flydock.mp4'),
  };
}

async function main() {
  const part1 = path.join(capDir, 'part1_gameplay.mp4');
  const part2 = path.join(capDir, 'part2_real_mia.mp4');
  const part3 = path.join(capDir, 'part3_social.mp4');
  const hw14 = path.join(hwDir, '14_1747927153.mov');
  const hw09 = path.join(hwDir, '09_2072218362.mov');

  const edgePng = path.join(platesDir, 'split_edge.png');
  const sweepMov = path.join(platesDir, 'sweep.mov');
  const subFiles = timeline.beats
    .filter(b => b.subtitle)
    .map(b => ({ id: b.id, png: path.join(platesDir, `sub_${b.id}.png`), start: b.sub_start, end: b.sub_end }));

  const spec = [
    { id: 's01_a01', src: path.join(sdrDir, 'IMG_8852_sdr.mp4'), ss: 0.20, frames: 138, kind: 'live', breathe: 1.030, fadeIn: true, trans: { type: 'fade', d: 12, mode: 'center', sweep: true } },
    { id: 's02_03a_morph_ui', isOpeningMorphUi: true, frames: 249, trans: { type: 'dissolve', d: 8, mode: 'center' } },
    { id: 's03b_phone_plan', src: path.join(phoneDir, '2687646578.mov'), ss: 18.80, frames: 168, kind: 'hw', trans: { type: 'fade', d: 8, mode: 'center' } },
    { id: 's04_hw2_hop', src: path.join(hwDir, '03_FullSizeRender.mov'), ss: 8.30, frames: 69, kind: 'hw', breathe: 1.038, trans: { type: 'fade', d: 8, mode: 'center' } },
    { id: 's05_07a_serve_bridge', isServeBridge: true, ss: 15.20, frames: 498, trans: { type: 'dissolve', d: 6, mode: 'center' } },
    { id: 's07b_phone_water', src: path.join(phoneDir, '3970740256.mov'), ss: 1.55, frames: 69, kind: 'hw', trans: { type: 'dissolve', d: 6, mode: 'center' } },
    { id: 's07c_ui_hearts', src: part1, ss: 33.25, frames: 138, kind: 'ui', trans: { type: 'fade', d: 10, mode: 'center', sweep: true } },
    { id: 's07d_ui_allow', src: part1, ss: 41.55, frames: 72, kind: 'ui', trans: { type: 'dissolve', d: 6, mode: 'center' } },
    { id: 's07e_phone_porch', src: path.join(sdrDir, 'IMG_8854_sdr.mp4'), ss: 0.30, frames: 116, kind: 'live', preVf: 'crop=1280:720:420:100', trans: { type: 'dissolve', d: 6, mode: 'center' } },
    { id: 's07f_ui_blanket', src: part1, ss: 55.90, frames: 144, kind: 'ui', trans: { type: 'fade', d: 10, mode: 'trail' } },
    { id: 's08_split_twin', isSplitTwin: true, ss: 60.50, frames: 129, trans: { type: 'fade', d: 10, mode: 'center' } },
    { id: 's09_11_mia_chain', isMiaChain: true, frames: 307, trans: { type: 'smoothleft', d: 12, mode: 'trail', sweep: true } },
    { id: 's12_ui_social', src: part3, ss: 0.00, frames: 396, kind: 'ui', padTail: true, trans: { type: 'fade', d: 12, mode: 'center', sweep: true } },
    { id: 's13_j02', src: path.join(sdrDir, 'IMG_8853_sdr.mp4'), ss: 0.45, frames: 146, kind: 'live', breathe: 1.022, trans: { type: 'fade', d: 14, mode: 'center' } },
    { id: 's14_title', isTitle: true, ss: 0.00, frames: 61 },
  ];

  const totalNominal = spec.reduce((a, b) => a + b.frames, 0);
  if (totalNominal !== 2700) throw new Error(`Expected 2700 nominal frames, got ${totalNominal}`);

  const leftPad = new Array(spec.length).fill(0);
  const rightPad = new Array(spec.length).fill(0);
  const cutFrame = [];
  let acc = 0;
  for (let i = 0; i < spec.length; i++) {
    acc += spec[i].frames;
    cutFrame.push(acc);
    if (i < spec.length - 1) {
      const tr = spec[i].trans;
      if (tr.mode === 'trail') {
        rightPad[i] = tr.d;
        leftPad[i + 1] = 0;
      } else {
        rightPad[i] = Math.floor(tr.d / 2);
        leftPad[i + 1] = tr.d - rightPad[i];
      }
    }
  }

  const titleTotalFrames = leftPad[spec.length - 1] + spec[spec.length - 1].frames;
  const trans = await renderBespokeTransitionsAndTitle(titleTotalFrames);

  const segPaths = [];
  for (let i = 0; i < spec.length; i++) {
    const s = spec[i];
    const lp = leftPad[i], rp = rightPad[i];
    const totalF = lp + s.frames + rp;
    const adjSs = Math.max(0, +((s.ss || 0) - lp / 30).toFixed(4));
    const outPath = path.join(clipsDir, `${s.id}.mp4`);

    if (s.isTitle) {
      // Already rendered cleanly
    } else if (s.isOpeningMorphUi) {
      const partAF = lp + 36, partBF = 30, partCF = 183 + rp;
      const aSs = +(4.80 - partAF / 30).toFixed(4);
      const fc = [
        `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1,${HW_GRADE},trim=end_frame=${partAF},setpts=PTS-STARTPTS[a]`,
        `[1:v]fps=30,setsar=1,trim=end_frame=${partBF},setpts=PTS-STARTPTS[b]`,
        `[2:v]${UI_CONV},fps=30,setsar=1,trim=end_frame=${partCF},setpts=PTS-STARTPTS[c]`,
        `[a][b][c]concat=n=3:v=1:a=0,format=yuv420p[out]`,
      ].join(';');
      ff(['-ss', String(aSs), '-i', hw14, '-i', trans.t1, '-ss', '0.80', '-i', part1, '-an', '-filter_complex', fc, '-map', '[out]', '-frames:v', String(totalF), ...BT709_ENC, outPath]);
    } else if (s.isMiaChain) {
      const partAF = lp + 37, partBF = 21, partCF = 38, partDF = 21, partEF = 190 + rp;
      const aSs = +(66.10 - lp / 30).toFixed(4);
      const fc = [
        `[0:v]${UI_CONV},fps=30,setsar=1,trim=end_frame=${partAF},setpts=PTS-STARTPTS[a]`,
        `[1:v]fps=30,setsar=1,trim=end_frame=${partBF},setpts=PTS-STARTPTS[b]`,
        `[2:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1,${HW_GRADE},trim=end_frame=${partCF},setpts=PTS-STARTPTS[c]`,
        `[3:v]fps=30,setsar=1,trim=end_frame=${partDF},setpts=PTS-STARTPTS[d]`,
        `[4:v]${UI_CONV},fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=0.8,trim=end_frame=${partEF},setpts=PTS-STARTPTS[e]`,
        `[a][b][c][d][e]concat=n=5:v=1:a=0,format=yuv420p[out]`,
      ].join(';');
      ff(['-ss', String(aSs), '-i', part1, '-i', trans.t2, '-ss', '15.25', '-i', hw09, '-i', trans.t3, '-ss', '0.5667', '-i', part2, '-an', '-filter_complex', fc, '-map', '[out]', '-frames:v', String(totalF), ...BT709_ENC, outPath]);
    } else if (s.isServeBridge) {
      const tIn = (lp + 216) / 30, tOut = (lp + 420) / 30;
      const dIn = 0.50, dOut = 0.45, tExitStart = tOut - dOut, splitDurF = 204;
      const xExpr = `if(lt(t,${tIn.toFixed(4)}),-1032,if(lt(t,${(tIn + dIn).toFixed(4)}),-1032*pow(1-(t-${tIn.toFixed(4)})/${dIn},3),if(lt(t,${tExitStart.toFixed(4)}),0,if(lt(t,${tOut.toFixed(4)}),-1032*pow((t-${tExitStart.toFixed(4)})/${dOut},3),-1032))))`;
      const fc = [
        `[0:v]${UI_CONV},fps=30,setsar=1,trim=end_frame=${totalF},setpts=PTS-STARTPTS[bg]`,
        `[1:v]scale=1000:1080:force_original_aspect_ratio=increase,crop=1000:1080:560:0,fps=30,setsar=1,${HW_GRADE},trim=end_frame=113,setpts=PTS-STARTPTS[la]`,
        `[2:v]scale=1000:1080:force_original_aspect_ratio=increase,crop=1000:1080:320:0,fps=30,setsar=1,${HW_GRADE},trim=end_frame=99,setpts=PTS-STARTPTS[lb]`,
        `[la][lb]xfade=transition=fade:duration=0.2667:offset=3.500,trim=end_frame=${splitDurF},setpts=PTS-STARTPTS,format=rgba[hwvid]`,
        `[3:v]format=rgba,loop=loop=${splitDurF - 1}:size=1:start=0,fps=30,setpts=PTS-STARTPTS[edge]`,
        `[hwvid][edge]hstack=inputs=2,setpts=PTS-STARTPTS+${tIn.toFixed(4)}/TB[hwpanel]`,
        `[bg][hwpanel]overlay=x='${xExpr}':y=0:eof_action=pass:enable='between(t,${tIn.toFixed(4)},${tOut.toFixed(4)})',format=yuv420p[out]`,
      ].join(';');
      ff(['-ss', String(adjSs), '-i', part1, '-ss', '22.50', '-i', path.join(hwDir, '04_FullSizeRender.mov'), '-ss', '3.50', '-i', path.join(hwDir, '07_913181644.mov'), '-i', edgePng, '-an', '-filter_complex', fc, '-map', '[out]', '-frames:v', String(totalF), ...BT709_ENC, outPath]);
    } else if (s.isSplitTwin) {
      const dIn = 0.50, dOut = 0.42, tEnd = s.frames / 30, tExitStart = tEnd - dOut;
      const xExpr = `if(lt(t,${dIn}),-994*pow(1-t/${dIn},3),if(lt(t,${tExitStart.toFixed(4)}),0,if(lt(t,${tEnd.toFixed(4)}),-994*pow((t-${tExitStart.toFixed(4)})/${dOut},3),-994)))`;
      const fc = [
        `[1:v]${UI_CONV},fps=30,setsar=1,trim=end_frame=${totalF},setpts=PTS-STARTPTS,split=2[p_bg][p_rsrc]`,
        `[p_bg]crop=962:1080:0:0,gblur=sigma=24[bg_left]`,
        `[p_rsrc]crop=840:945:0:135,scale=958:1080:flags=lanczos,setsar=1[bg_right]`,
        `[bg_left][bg_right]hstack=inputs=2[bg]`,
        `[0:v]scale=962:1080:force_original_aspect_ratio=increase,crop=962:1080:364:0,fps=30,setsar=1,${HW_GRADE},trim=end_frame=${totalF},setpts=PTS-STARTPTS,format=rgba[hwvid]`,
        `[2:v]format=rgba,loop=loop=${totalF - 1}:size=1:start=0,fps=30,setpts=PTS-STARTPTS[edge]`,
        `[hwvid][edge]hstack=inputs=2[hwpanel]`,
        `[bg][hwpanel]overlay=x='${xExpr}':y=0:shortest=1,format=yuv420p[out]`,
      ].join(';');
      ff(['-ss', '6.30', '-i', path.join(hwDir, '08_2216099413.mov'), '-ss', String(adjSs), '-i', part1, '-i', edgePng, '-an', '-filter_complex', fc, '-map', '[out]', '-frames:v', String(totalF), ...BT709_ENC, outPath]);
    } else {
      const vfParts = [];
      if (s.preVf) vfParts.push(s.preVf);
      if (s.kind === 'ui') {
        vfParts.push(UI_CONV, 'fps=30', 'setsar=1');
      } else {
        vfParts.push('scale=1920:1080:force_original_aspect_ratio=increase', 'crop=1920:1080', 'fps=30', 'setsar=1', s.kind === 'live' ? LIVE_GRADE : HW_GRADE);
      }
      if (s.padTail) vfParts.push('tpad=stop_mode=clone:stop_duration=0.8');
      if (s.breathe) {
        const dz = (s.breathe - 1).toFixed(4);
        vfParts.push(`zoompan=z='${s.breathe.toFixed(4)}-${dz}*min(on/${totalF},1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30`);
      }
      if (s.fadeIn) vfParts.push('fade=t=in:st=0:d=0.35:color=#F6ECE0');
      ff(['-ss', String(adjSs), '-i', s.src, '-an', '-vf', vfParts.join(','), '-frames:v', String(totalF), ...BT709_ENC, outPath]);
    }

    const nf = probeFrames(outPath);
    if (nf !== totalF) throw new Error(`${s.id}: got ${nf} frames, expected ${totalF}`);
    segPaths.push(outPath);
  }

  const rawFinalOut = path.join(buildDir, 'Pawport_Game_90s_Final.raw.mp4');
  const finalOut = path.join(videoDir, 'Pawport_Game_90s_Final.mp4');
  const masterAudio = path.join(audioDir, 'master_mix_90s.wav');
  const blankBuf = fs.readFileSync(path.join(platesDir, 'blank.png'));
  const loadedSubs = subFiles.map(sf => ({ ...sf, buf: fs.readFileSync(sf.png) }));

  const inputs = segPaths.flatMap(p => ['-i', p]);
  const sweepIdx = segPaths.length, subIdx = segPaths.length + 1, audIdx = segPaths.length + 2;
  inputs.push('-i', sweepMov, '-f', 'image2pipe', '-framerate', '30', '-c:v', 'png', '-i', 'pipe:0', '-i', masterAudio);

  const fc = segPaths.map((_, i) => `[${i}:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v${i}]`);
  let curLabel = 'v0';
  const sweepStarts = [];
  for (let i = 0; i < spec.length - 1; i++) {
    const tr = spec[i].trans;
    const offsetFrames = cutFrame[i] - leftPad[i + 1];
    const nextLabel = i === spec.length - 2 ? 'vbase' : `x${i}`;
    fc.push(`[${curLabel}][v${i + 1}]xfade=transition=${tr.type}:duration=${(tr.d / 30).toFixed(4)}:offset=${(offsetFrames / 30).toFixed(4)}[${nextLabel}]`);
    curLabel = nextLabel;
    if (tr.sweep) sweepStarts.push(+((offsetFrames + tr.d / 2) / 30 - 0.300).toFixed(4));
  }

  fc.push(`[${sweepIdx}:v]format=rgba,fps=30,split=${sweepStarts.length}${sweepStarts.map((_, k) => `[sw${k}]`).join('')}`);
  let ovLabel = 'vbase';
  sweepStarts.forEach((st, k) => {
    const outLbl = k === sweepStarts.length - 1 ? 'vswept' : `vo${k}`;
    fc.push(`[sw${k}]setpts=PTS-STARTPTS+${st.toFixed(4)}/TB[swp${k}]`);
    fc.push(`[${ovLabel}][swp${k}]overlay=0:0:eof_action=pass:enable='between(t,${st.toFixed(4)},${(st + 0.62).toFixed(4)})'[${outLbl}]`);
    ovLabel = outLbl;
  });

  fc.push(`[${subIdx}:v]format=rgba,setpts=PTS-STARTPTS[sub]`);
  fc.push(`[${ovLabel}][sub]overlay=0:0:shortest=1,format=yuv420p[vout]`);

  const proc = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc.join(';'),
    '-map', '[vout]', '-map', `${audIdx}:a`, ...BT709_ENC,
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', '-t', '90.000', rawFinalOut,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const done = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (code, sig) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code} (${sig})`))));
  });
  let pipeErr;
  proc.stdin.on('error', e => { pipeErr = e; });

  for (let f = 0; f < 2700; f++) {
    const t = f / 30.0;
    const hit = loadedSubs.find(sf => t >= sf.start && t < sf.end);
    if (pipeErr) throw pipeErr;
    if (!proc.stdin.write(hit ? hit.buf : blankBuf)) await new Promise(r => proc.stdin.once('drain', r));
  }
  proc.stdin.end();
  await done;

  ff([
    '-i', rawFinalOut, '-c', 'copy',
    '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-movflags', '+faststart', finalOut,
  ]);
  fs.rmSync(rawFinalOut, { force: true });
  console.log(`Final video built: ${finalOut}`);
}

main().catch(err => { console.error(err); process.exit(1); });
