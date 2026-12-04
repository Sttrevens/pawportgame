// Draws the simulator's camera pictures: SVG -> PNG (qlmanage) -> 320x240 JPEG (sips). macOS only.
// Run: node tools/make-frames.mjs
//
// The pictures show the cat house with no game cat in them: the game draws its
// cats over whatever the camera sends, real or simulated. The one cat that is
// in a picture is the "guest", the stand-in for a real cat walking past.
import { mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { portraitSvg, GUEST_COAT } from '../public/src/art.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, 'frames-src');
const outDir = path.join(here, '..', 'bridge', 'frames');
const pngDir = path.join(srcDir, 'png');

// Quick Look thumbnails are square, so the 320x240 picture is drawn stretched to 320x320 and squeezed back by sips.
const wrap = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs>
<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>
<radialGradient id="pool" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#FFE3A8" stop-opacity=".42"/><stop offset="1" stop-color="#FFE3A8" stop-opacity="0"/></radialGradient>
</defs><g transform="scale(1 1.3333)">${inner}<rect width="320" height="240" fill="url(#vig)"/>
<text x="8" y="14" font-family="Helvetica" font-size="9" fill="#fff" opacity=".6">simulated</text></g></svg>`;
const shade = (lit, dark) => (lit ? '<rect width="320" height="240" fill="url(#pool)"/>' : `<rect width="320" height="240" fill="#0B0E18" opacity="${dark}"/>`);

// Camera 1 sits low on the feeder and looks across the bowl at whoever is eating.
function bowlView({ lit, food, guest }) {
  const planks = [34, 74, 122, 178].map(y => `<path d="M0 ${y}H320" stroke="#B48D63" stroke-width="2"/>`).join('')
    + '<path d="M96 0v34M214 0v34M40 34v40M262 34v40M150 74v48M20 122v56M300 122v56" stroke="#B48D63" stroke-width="1.5" opacity=".7"/>';
  const pile = food ? `<ellipse cx="160" cy="218" rx="50" ry="13" fill="#9A6B43"/><g fill="#7E5433"><circle cx="138" cy="214" r="4"/><circle cx="158" cy="220" r="4"/><circle cx="178" cy="213" r="4"/><circle cx="150" cy="209" r="3.5"/><circle cx="170" cy="222" r="3.5"/><circle cx="192" cy="219" r="3.5"/><circle cx="126" cy="221" r="3.5"/></g>` : '';
  const cat = guest ? portraitSvg({ cat: 'guest', place: 'bowl', pose: 'eat', lit }, GUEST_COAT) : '';
  return wrap(`<rect width="320" height="240" fill="#D2AC81"/>${planks}
    ${cat}
    <ellipse cx="160" cy="236" rx="104" ry="16" fill="#000" opacity=".16"/>
    <ellipse cx="160" cy="220" rx="94" ry="26" fill="#6E93A5"/><ellipse cx="160" cy="218" rx="80" ry="19" fill="#3F5E6E"/>${pile}
    <path d="M66 220a94 26 0 0 0 188 0v8a94 22 0 0 1-188 0z" fill="#5B7F92"/>
    ${shade(lit, 0.8)}`);
}
// Camera 2 is inside the nest, looking down at the floor.
function nestView({ lit, blanket }) {
  const floor = blanket
    ? `<path d="M0 240V132c60-34 260-34 320 0v108z" fill="#E6B5A4"/><path d="M0 170c70-30 250-30 320 0M0 208c70-26 250-26 320 0" fill="none" stroke="#F3D3C6" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/><path d="M36 240c20-60 228-60 248 0z" fill="#EDC5B6"/>`
    : `<path d="M0 240V140H320V240z" fill="#C49A70"/><path d="M0 172H320M0 208H320" stroke="#A9825B" stroke-width="2"/>`;
  return wrap(`<rect width="320" height="240" fill="#B58C66"/>
    <path d="M0 0H320V84H0Z" fill="#9E7651"/><path d="M0 84H320M0 42H320" stroke="#86613F" stroke-width="2"/>
    <path d="M0 0L36 84V240H0zM320 0L284 84V240h36z" fill="#8F6A48" opacity=".55"/>
    ${floor}
    ${lit ? '<rect x="70" y="0" width="180" height="7" rx="3.5" fill="#FFE9BE"/><ellipse cx="160" cy="6" rx="150" ry="40" fill="#FFE3A8" opacity=".3"/>' : ''}
    ${shade(lit, 0.9)}`);
}

await rm(srcDir, { recursive: true, force: true });
await mkdir(pngDir, { recursive: true });
await mkdir(outDir, { recursive: true });
for (const file of await readdir(outDir)) if (file.endsWith('.jpg')) await rm(path.join(outDir, file));
const jobs = [];
for (const lamp of ['on', 'off']) {
  const lit = lamp === 'on';
  jobs.push(
    [`c1-${lamp}-food`, bowlView({ lit, food: true })], [`c1-${lamp}-empty`, bowlView({ lit })], [`c1-${lamp}-guest`, bowlView({ lit, food: true, guest: true })],
    [`c2-${lamp}-bare`, nestView({ lit })], [`c2-${lamp}-blanket`, nestView({ lit, blanket: true })]
  );
}
for (const [name, svg] of jobs) await writeFile(path.join(srcDir, name + '.svg'), svg);
execFileSync('qlmanage', ['-t', '-s', '640', '-o', pngDir, ...jobs.map(([name]) => path.join(srcDir, name + '.svg'))], { stdio: 'ignore' });
for (const [name] of jobs) {
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '72', '-z', '240', '320', path.join(pngDir, name + '.svg.png'), '--out', path.join(outDir, name + '.jpg')], { stdio: 'ignore' });
}
await rm(pngDir, { recursive: true, force: true });
console.log(`${(await readdir(outDir)).filter(file => file.endsWith('.jpg')).length} frames in bridge/frames`);
