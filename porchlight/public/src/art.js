// Drawings as SVG strings. No DOM access here, so tools/make-frames.mjs can import it too.

export const COATS = {
  miso: { base: '#E09A58', dark: '#BD7438', belly: '#F8E6CF', iris: '#8FA650', marks: 'stripes' },
  pepper: { base: '#9A9693', dark: '#6F6B68', belly: '#E2DCD5', iris: '#D0A640', marks: 'stripes', notch: true },
  tofu: { base: '#F6F1E9', dark: '#DDD3C5', belly: '#FFFFFF', iris: '#6FA3C7', marks: 'none' },
  inky: { base: '#3D3739', dark: '#2A2527', belly: '#F3EEE8', iris: '#EBC866', marks: 'bib' },
  clem: { base: '#F6F1E9', dark: '#3D3739', belly: '#FFFFFF', iris: '#8FA650', marks: 'patches', patch: '#E09A58' }
};
// The stand-in for a real cat in the simulator's camera pictures.
export const GUEST_COAT = { base: '#8C7359', dark: '#5E4A38', belly: '#E9DCCB', iris: '#B9A04A', marks: 'stripes' };

const INK = '#2B2224';
const NIGHT = '#0C0E15';

// Side view for the porch, facing left, origin at the ground under the body.
// Every pose's parts are present; styles.css shows the ones for the current data-pose.
export function catSvg(id) {
  const c = COATS[id];
  const ink = id === 'inky' ? c.iris : INK;
  const stripes = c.marks === 'stripes';
  const patches = c.marks === 'patches';
  const tail = patches ? c.dark : c.base;
  const stroke = `stroke="${c.dark}" stroke-linecap="round" fill="none"`;
  const body = stripes ? `<g ${stroke} stroke-width="3.2"><path d="M2 -47v9"/><path d="M13 -46v9"/><path d="M24 -42v8"/></g>`
    : patches ? `<ellipse cx="18" cy="-35" rx="13" ry="10" fill="${c.patch}"/><ellipse cx="-2" cy="-42" rx="8" ry="6" fill="${c.dark}"/>` : '';
  const ear = patches ? c.patch : c.base;
  return `<g class="cat-art">
    <path class="cat-tail" d="M30 -12 C 60 -10 62 -40 49 -52" fill="none" stroke="${tail}" stroke-width="9" stroke-linecap="round"/>
    <rect class="leg leg-b" x="17" y="-15" width="10" height="15" rx="5" fill="${patches ? c.base : c.dark}"/>
    <ellipse cx="6" cy="-25" rx="31" ry="24" fill="${c.base}"/>
    ${body}
    <ellipse cx="-13" cy="-14" rx="11" ry="13" fill="${c.belly}"/>
    <rect class="leg leg-a" x="-25" y="-17" width="9" height="17" rx="4.5" fill="${c.base}"/>
    <rect class="leg leg-b" x="-12" y="-15" width="9" height="15" rx="4.5" fill="${c.base}"/>
    <g class="cat-head">
      <path d="M-40 -52 L-43 -71 L-28 -60 Z" fill="${c.base}"/>
      <path d="M-19 -60 L-12 -76 L-5 -58 Z" fill="${ear}"/>
      <circle cx="-23" cy="-46" r="17" fill="${c.base}"/>
      ${patches ? `<circle cx="-14" cy="-52" r="8" fill="${c.patch}"/>` : stripes ? `<g ${stroke} stroke-width="2.4"><path d="M-22 -62v5"/><path d="M-16 -61v4"/></g>` : ''}
      <ellipse cx="-32" cy="-40" rx="8" ry="6" fill="${c.belly}"/>
      <ellipse class="gape" cx="-35" cy="-36" rx="4" ry="5.5" fill="#7A3B3B"/>
      <path class="tongue" d="M-38 -37c-1 5-1 8 2 8s3-4 2-8z" fill="#E88C8C"/>
      <circle class="eye" cx="-27" cy="-49" r="2.2" fill="${ink}"/>
      <path class="eye-shut" d="M-30 -49q3 2.6 6 0" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round"/>
      <circle cx="-39" cy="-42" r="1.6" fill="#C9837A"/>
    </g>
    <g class="cat-face">
      <path d="M-38 -54 L-36 -72 L-25 -61 Z" fill="${c.base}"/>
      <path d="M-21 -61 L-10 -72 L-8 -54 Z" fill="${ear}"/>
      <circle cx="-23" cy="-46" r="17" fill="${c.base}"/>
      ${patches ? `<circle cx="-15" cy="-52" r="8" fill="${c.patch}"/>` : stripes ? `<g ${stroke} stroke-width="2.4"><path d="M-23 -62v5"/><path d="M-28 -61v4"/><path d="M-18 -61v4"/></g>` : ''}
      <ellipse cx="-23" cy="-39" rx="8" ry="5.5" fill="${c.belly}"/>
      <circle cx="-30" cy="-47" r="2.6" fill="${ink}"/><circle cx="-16" cy="-47" r="2.6" fill="${ink}"/>
      <path d="M-25 -42h4l-2 2.4z" fill="#C9837A"/>
    </g>
  </g>`;
}

// Curled up, seen through the round door. Origin at the centre of the loaf.
export function loafSvg(id) {
  const c = COATS[id];
  const ink = id === 'inky' ? c.iris : INK;
  const patches = c.marks === 'patches';
  return `<g class="loaf-art">
    <ellipse cx="0" cy="6" rx="30" ry="17" fill="${c.base}"/>
    ${patches ? `<ellipse cx="10" cy="2" rx="11" ry="8" fill="${c.patch}"/>` : ''}
    ${c.marks === 'stripes' ? `<g stroke="${c.dark}" stroke-width="3" stroke-linecap="round"><path d="M4 -9v7"/><path d="M14 -7v6"/></g>` : ''}
    <path d="M24 12 C 10 24 -8 22 -18 14" fill="none" stroke="${patches ? c.dark : c.base}" stroke-width="7" stroke-linecap="round"/>
    <g class="loaf-head">
      <path d="M-27 -2 L-28 -15 L-18 -8 Z" fill="${c.base}"/><path d="M-13 -9 L-9 -20 L-3 -8 Z" fill="${patches ? c.patch : c.base}"/>
      <circle cx="-16" cy="2" r="12" fill="${c.base}"/>
      <path class="eye-shut" d="M-22 3q3 2.4 6 0" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>
      <circle class="eye" cx="-19" cy="2" r="2.2" fill="${ink}"/>
    </g>
  </g>`;
}

// ---- What a camera sees: the cat face-on, 320 x 240, drawn over the camera picture.

const lit = (c, id) => ({
  base: c.base, dark: c.dark, belly: c.belly, patch: c.patch, tail: c.marks === 'patches' ? c.dark : c.base,
  line: id === 'inky' ? c.iris : INK, pink: '#E8A9A0', nose: '#D98A84', mouth: '#6B4A44', gape: '#7A3B3B', tongue: '#E88C8C', tooth: '#FFFFFF',
  whisker: c.marks === 'none' || c.marks === 'patches' ? '#C9BFB2' : '#FFF8EE'
});
const unlit = () => Object.fromEntries(['base', 'dark', 'belly', 'patch', 'tail', 'line', 'pink', 'nose', 'mouth', 'gape', 'tongue', 'tooth', 'whisker'].map(key => [key, NIGHT]));

const eyeArc = (x, y, up, ink) => `<path d="M${x - 10} ${y}q10 ${up ? -10 : 9} 20 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
const eyeOpen = (x, y, iris) => `<circle cx="${x}" cy="${y}" r="11.5" fill="${iris}"/><ellipse cx="${x}" cy="${y}" rx="6.5" ry="9.5" fill="#1E1A1C"/><circle cx="${x - 3.5}" cy="${y - 4}" r="3" fill="#fff"/>`;
const eyeGlow = (x, y) => `<g class="glow-eye"><circle cx="${x}" cy="${y}" r="26" fill="#DDF29A" opacity=".10"/><circle cx="${x}" cy="${y}" r="17" fill="#DDF29A" opacity=".16"/><ellipse cx="${x}" cy="${y}" rx="11" ry="9" fill="#E6F7A6"/><ellipse cx="${x}" cy="${y}" rx="3" ry="8" fill="#10131A"/></g>`;

// A head centred on 0,0, about 104 wide. eyes: open, down, up, wink, glow, glow1, none.
function head(c, p, eyes, mouth) {
  const L = -22, R = 22, Y = -6;
  const eye = {
    open: eyeOpen(L, Y, c.iris) + eyeOpen(R, Y, c.iris),
    down: eyeArc(L, Y, false, p.line) + eyeArc(R, Y, false, p.line),
    up: eyeArc(L, Y + 3, true, p.line) + eyeArc(R, Y + 3, true, p.line),
    wink: eyeOpen(L, Y, c.iris) + eyeArc(R, Y, false, p.line),
    glow: eyeGlow(L, Y) + eyeGlow(R, Y),
    glow1: eyeGlow(L, Y),
    none: ''
  }[eyes];
  const patches = c.marks === 'patches';
  const leftEar = c.notch ? 'M-48 -16 L-50 -38 L-42 -42 L-48 -50 L-44 -66 Q-22 -54 -10 -38 Z' : 'M-48 -16 Q-52 -52 -44 -66 Q-22 -54 -10 -38 Z';
  const marks = c.marks === 'stripes'
    ? `<g stroke="${p.dark}" stroke-linecap="round" fill="none"><path d="M0 -42v14M-13 -39v11M13 -39v11" stroke-width="5"/><path d="M-50 2h12M-48 12h10M50 2h-12M48 12h-10" stroke-width="4"/></g>`
    : patches ? `<ellipse cx="-22" cy="-16" rx="24" ry="20" fill="${p.patch}"/><ellipse cx="24" cy="-22" rx="18" ry="13" fill="${p.dark}"/>` : '';
  const jaw = mouth === 'yawn'
    ? `<ellipse cx="0" cy="24" rx="11" ry="15" fill="${p.gape}"/><ellipse cx="0" cy="32" rx="7" ry="6" fill="${p.tongue}"/><path d="M-7 11l2.5 6l2.5-6zM2 11l2.5 6l2.5-6z" fill="${p.tooth}"/>`
    : mouth === 'tongue' ? `<path d="M-5 19q-2 15 5 17q8-2 5-17z" fill="${p.tongue}"/>`
    : `<path d="M0 13.5v4M0 17.5q-5 5-9.5 1M0 17.5q5 5 9.5 1" fill="none" stroke="${p.mouth}" stroke-width="2" stroke-linecap="round"/>`;
  return `<path d="${leftEar}" fill="${patches ? p.patch : p.base}"/><path d="M48 -16 Q52 -52 44 -66 Q22 -54 10 -38 Z" fill="${patches ? p.dark : p.base}"/>
    <path d="M-42 -26 Q-44 -46 -40 -54 Q-28 -46 -20 -36 Z" fill="${p.pink}"/><path d="M42 -26 Q44 -46 40 -54 Q28 -46 20 -36 Z" fill="${p.pink}"/>
    <ellipse cx="0" cy="0" rx="52" ry="44" fill="${p.base}"/>${marks}
    <ellipse cx="-10" cy="18" rx="13" ry="10" fill="${p.belly}"/><ellipse cx="10" cy="18" rx="13" ry="10" fill="${p.belly}"/><ellipse cx="0" cy="27" rx="10" ry="8" fill="${p.belly}"/>
    <path d="M-20 18l-34-6M-20 22l-34 4M20 18l34-6M20 22l34 4" stroke="${p.whisker}" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>
    ${jaw}<path d="M-5.5 7h11l-5.5 6.5z" fill="${p.nose}" stroke="${p.nose}" stroke-width="1.5" stroke-linejoin="round"/>
    ${eye}`;
}

function bowlPortrait(c, id, pose, isLit) {
  const p = isLit ? lit(c, id) : unlit();
  const eyes = !isLit ? 'glow' : { look: 'open', eat: 'down', lick: 'up', yawn: 'up' }[pose] || 'open';
  const mouth = pose === 'yawn' ? 'yawn' : pose === 'lick' ? 'tongue' : 'shut';
  const at = pose === 'eat' ? 'translate(160 134)' : pose === 'yawn' ? 'translate(160 88) rotate(-5)' : 'translate(160 96)';
  const patch = c.marks === 'patches' ? `<ellipse cx="206" cy="150" rx="24" ry="20" fill="${p.patch}"/><ellipse cx="118" cy="168" rx="16" ry="14" fill="${p.dark}"/>` : '';
  return `<g class="shot-art at-bowl pose-${pose}${isLit ? '' : ' dark'}">
    <ellipse cx="160" cy="160" rx="72" ry="40" fill="${p.base}"/>${patch}
    <ellipse cx="160" cy="158" rx="30" ry="30" fill="${p.belly}"/>
    <ellipse cx="134" cy="192" rx="17" ry="10" fill="${p.belly}"/><ellipse cx="186" cy="192" rx="17" ry="10" fill="${p.belly}"/>
    <g transform="${at}"><g class="shot-head">${head(c, p, eyes, mouth)}</g></g>
  </g>`;
}

function nestPortrait(c, id, pose, isLit) {
  const p = isLit ? lit(c, id) : unlit();
  const eyes = isLit ? (pose === 'peek' ? 'wink' : 'down') : pose === 'peek' ? 'glow1' : 'none';
  const marks = c.marks === 'stripes' ? `<path d="M150 88v20M176 86v20M202 90v18M228 100v14" stroke="${p.dark}" stroke-width="8" stroke-linecap="round"/>`
    : c.marks === 'patches' ? `<ellipse cx="204" cy="124" rx="36" ry="26" fill="${p.patch}"/><ellipse cx="150" cy="104" rx="22" ry="14" fill="${p.dark}"/>` : '';
  return `<g class="shot-art at-nest pose-${pose}${isLit ? '' : ' dark'}">
    <g class="shot-body"><ellipse cx="172" cy="146" rx="100" ry="60" fill="${p.base}"/>${marks}</g>
    <path d="M264 150 C 262 214 172 220 116 198" fill="none" stroke="${p.tail}" stroke-width="24" stroke-linecap="round"/>
    <g transform="translate(100 ${pose === 'peek' ? 136 : 144}) rotate(${pose === 'peek' ? -6 : 0}) scale(.82)"><g class="shot-head">${head(c, p, eyes, 'shut')}</g></g>
    <ellipse cx="132" cy="190" rx="18" ry="10" fill="${p.belly}"/>
  </g>`;
}

// frame: { cat, pose, place, lit } as game.js frameAt returns it.
export function portraitSvg(frame, coat = COATS[frame.cat]) {
  return frame.place === 'nest' ? nestPortrait(coat, frame.cat, frame.pose, frame.lit) : bowlPortrait(coat, frame.cat, frame.pose, frame.lit);
}
// Just the face, for lists. viewBox -60 -72 120 124.
export const faceSvg = id => head(COATS[id], lit(COATS[id], id), 'open', 'shut');

// ---- The porch, 844 x 390. Colours come from CSS custom properties set by time of day.

const corners = (x, y, w, h, n = 10) => `<path d="M${x} ${y + n}v-${n}h${n}M${x + w - n} ${y}h${n}v${n}M${x + w} ${y + h - n}v${n}h-${n}M${x + n} ${y + h}h-${n}v-${n}"/>`;

export function sceneSvg() {
  const planks = [298, 324, 354].map(y => `<path d="M0 ${y}H844" stroke="var(--deck-line)" stroke-width="1.5"/>`).join('');
  const stars = [[36, 118], [140, 96], [250, 70], [330, 132], [432, 76], [520, 104], [590, 150], [470, 168], [80, 180], [220, 44], [560, 60], [404, 120]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.1 : 1.7}"/>`).join('');
  const fence = (from, to) => {
    let out = `<rect x="${from - 6}" y="251" width="${to - from + 12}" height="4"/>`;
    for (let x = from; x < to; x += 17) out += `<rect x="${x}" y="240" width="10" height="34" rx="3"/>`;
    return out;
  };
  const windows = [0, 1, 2].map(i => {
    const x = 284 + i * 37;
    return `<g class="hopper-window" data-kind="${i}">
      <rect x="${x}" y="106" width="28" height="50" rx="6" fill="var(--glass)"/>
      <clipPath id="hw${i}"><rect x="${x}" y="106" width="28" height="50" rx="6"/></clipPath>
      <rect class="hopper-fill" x="${x}" y="106" width="28" height="50" clip-path="url(#hw${i})" fill="var(--food-${i})"/>
      <path d="M${x + 14} 160 L${x + 14} 168 L334 186" fill="none" stroke="var(--house-dark)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>
    </g>`;
  }).join('');
  return `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" style="stop-color:var(--sky-top)"/><stop offset="1" style="stop-color:var(--sky-low)"/>
    </linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#FFD998" stop-opacity=".85"/><stop offset="1" stop-color="#FFD998" stop-opacity="0"/></radialGradient>
    <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFDFA6" stop-opacity=".6"/><stop offset="1" stop-color="#FFDFA6" stop-opacity=".08"/></linearGradient>
    <clipPath id="door"><circle cx="186" cy="218" r="37"/></clipPath>
    <clipPath id="bowl-clip"><path d="M409 282h78v-30h-78z"/></clipPath>
  </defs>
  <rect width="844" height="272" fill="url(#sky)"/>
  <g class="stars" fill="#FFF6DE">${stars}</g>
  <circle class="orb" r="26"/>
  <g class="clouds" fill="#FFFFFF">
    <g class="cloud cloud-a"><ellipse cx="120" cy="92" rx="34" ry="11"/><ellipse cx="142" cy="84" rx="22" ry="12"/><ellipse cx="100" cy="86" rx="16" ry="9"/></g>
    <g class="cloud cloud-b"><ellipse cx="560" cy="186" rx="30" ry="9"/><ellipse cx="578" cy="179" rx="18" ry="10"/></g>
  </g>
  <path d="M0 236 C 90 204 170 222 250 214 S 420 190 520 216 S 720 236 844 206 V272 H0Z" fill="var(--hill-far)"/>
  <path d="M0 256 C 120 236 220 252 330 246 S 560 232 680 250 S 800 258 844 246 V272 H0Z" fill="var(--hill-near)"/>
  <g fill="var(--fence)">${fence(6, 100)}${fence(536, 840)}</g>
  <g class="watcher" hidden transform="translate(72 241)">
    <path class="watcher-tail" d="M9 -4c8 2 10 12 5 20" fill="none" stroke="var(--watcher)" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="0" cy="-11" rx="11" ry="12" fill="var(--watcher)"/><circle cx="-1" cy="-29" r="9" fill="var(--watcher)"/>
    <path d="M-9 -32l1-11l7 6zM1 -37l7-6l1 11z" fill="var(--watcher)"/>
    <circle cx="-4.5" cy="-29" r="1.5" fill="#FFE9A8"/><circle cx="2.5" cy="-29" r="1.5" fill="#FFE9A8"/>
  </g>
  <g class="flies" fill="#FFF2A8"><circle cx="64" cy="216" r="1.8"/><circle cx="548" cy="232" r="1.6"/><circle cx="596" cy="204" r="1.8"/><circle cx="24" cy="196" r="1.5"/><circle cx="516" cy="188" r="1.5"/></g>
  <rect y="270" width="844" height="120" fill="var(--deck)"/>
  <rect y="270" width="844" height="5" fill="var(--deck-line)" opacity=".6"/>
  ${planks}

  <g class="catnip" hidden transform="translate(-556 0)">
    <path d="M582 262c-4-20 1-34 8-43M593 262c0-18 7-28 14-36M588 262c-9-12-16-18-23-20" fill="none" stroke="var(--leaf)" stroke-width="4" stroke-linecap="round"/>
    <circle cx="590" cy="218" r="3" fill="#E6C7E8"/><circle cx="607" cy="225" r="3" fill="#E6C7E8"/><circle cx="565" cy="241" r="3" fill="#E6C7E8"/>
    <path d="M571 258h40l-5 22h-30z" fill="var(--pot)"/><rect x="568" y="254" width="46" height="7" rx="3.5" fill="var(--pot)"/>
  </g>

  <ellipse cx="250" cy="275" rx="170" ry="7" fill="var(--shadow)"/>
  <!-- the nest: a closed box with a round door. Light strip 1 is inside, at the top. -->
  <path d="M90 160 L186 124 L282 160 Z" fill="var(--house-dark)" stroke="var(--house-dark)" stroke-width="10" stroke-linejoin="round"/>
  <rect x="96" y="158" width="184" height="114" rx="12" fill="var(--house)"/>
  <rect x="96" y="256" width="184" height="16" fill="var(--house-top)" opacity=".7"/>
  <circle cx="186" cy="218" r="42" fill="var(--house-dark)"/>
  <circle class="door-dark" cx="186" cy="218" r="37"/>
  <g clip-path="url(#door)">
    <circle class="nest-glow" cx="186" cy="200" r="64" fill="url(#glow)"/>
    <path class="blanket blanket-1" hidden d="M146 240c16-8 62-8 80 0v22h-80z" fill="var(--blanket)"/>
    <path class="blanket blanket-2" hidden d="M146 240c16-8 62-8 80 0" fill="none" stroke="#FFF6EA" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round" opacity=".8"/>
    <g id="napper" transform="translate(188 234)"></g>
    <path class="strip nest-strip" d="M162 189 Q186 180 210 189" fill="none" stroke-width="4" stroke-linecap="round"/>
  </g>
  <ellipse class="nest-spill" cx="186" cy="278" rx="58" ry="7" fill="#FFD998"/>
  <g class="focus focus-nest">${corners(140, 172, 92, 92)}</g>
  <circle id="nest-button" class="tap" cx="186" cy="218" r="44" role="button" tabindex="0"/>

  <!-- the feeder: three hoppers into one bowl. Light strip 2 is under the canopy, camera 1 looks at the bowl. -->
  <rect x="272" y="92" width="124" height="180" rx="10" fill="var(--house-top)"/>
  <rect x="272" y="256" width="124" height="16" fill="var(--house-dark)" opacity=".25"/>
  <rect x="264" y="82" width="140" height="14" rx="7" fill="var(--house-dark)"/>
  ${windows}
  <path d="M392 212 C 410 216 424 236 431 258" fill="none" stroke="var(--house-dark)" stroke-width="14" stroke-linecap="round"/>
  <path d="M396 226 L420 200" stroke="var(--house-dark)" stroke-width="5" stroke-linecap="round"/>
  <path class="bowl-glow" d="M404 202 H490 L528 292 H372 Z" fill="url(#cone)"/>
  <rect x="388" y="188" width="112" height="11" rx="5.5" fill="var(--house-dark)"/>
  <rect class="strip bowl-strip" x="404" y="199" width="86" height="4" rx="2"/>
  <circle cx="383" cy="244" r="7.5" fill="#2B2628"/><circle cx="383" cy="244" r="3.4" fill="#61758A"/><circle cx="381.6" cy="242.6" r="1.1" fill="#DCE8F2"/>
  <circle class="cam-led" cx="383" cy="231" r="1.8"/>

  <ellipse cx="448" cy="287" rx="50" ry="6" fill="var(--shadow)"/>
  <g id="bowl">
    <g clip-path="url(#bowl-clip)">
      <ellipse class="food food-0" cx="435" cy="282" rx="22" ry="0" fill="var(--food-0)"/>
      <ellipse class="food food-1" cx="453" cy="282" rx="20" ry="0" fill="var(--food-1)"/>
      <ellipse class="food food-2" cx="465" cy="282" rx="16" ry="0" fill="var(--food-2)"/>
    </g>
    <path d="M405 270h86c0 12-10 18-22 18h-42c-12 0-22-6-22-18z" fill="var(--bowl)"/>
    <rect x="401" y="266" width="94" height="7" rx="3.5" fill="var(--bowl-rim)"/>
  </g>
  <g id="pour" class="pour" hidden fill="var(--food-0)">
    <circle cx="432" cy="262" r="2.4"/><circle cx="435" cy="254" r="2"/><circle cx="430" cy="246" r="2.2"/>
  </g>
  <g class="focus focus-bowl">${corners(398, 206, 154, 88)}</g>
  <rect id="bowl-button" class="tap" x="398" y="200" width="100" height="94" rx="12" role="button" tabindex="0"/>

  <g id="visitor" class="visitor" hidden>
    <ellipse cx="6" cy="1" rx="38" ry="5" fill="var(--shadow)"/>
    <g id="visitor-art"></g>
    <rect id="pet-button" class="tap" x="-52" y="-84" width="116" height="92" rx="16" role="button" tabindex="0"/>
  </g>
  <g id="floaters"></g>`;
}

export const heartPath = 'M8 14.2 2.3 8.6a3.5 3.5 0 0 1 5-5L8 4.4l.7-.8a3.5 3.5 0 0 1 5 5z';
