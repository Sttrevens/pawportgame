// Mix Pawport 90.000s Master Audio (relative-path portable build):
//   - Stem 1: Centered stereo dry VO (assets/audio/master_vo_90s.wav)
//   - Stem 2: "Wholesome" by Kevin MacLeod (CC BY 4.0), -7.0 dB, vocal-pocket EQ + gentle sidechain ducking
//   - Stem 3: 3 real microphone-recorded CC0 physical foley moments (lamp switch, Canon DSLR shutter, paper card slide)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const videoDir = path.resolve(here, '..');
const audioDir = path.join(videoDir, 'assets', 'audio');
const foleyDir = path.join(audioDir, 'foley');

const voPath = path.join(audioDir, 'master_vo_90s.wav');
const bgmPath = path.join(audioDir, 'bgm', 'Wholesome_KevinMacLeod_CCBY4.mp3');
const buildDir = path.join(videoDir, '.build');
const sfxStemPath = path.join(buildDir, 'master_sfx_90s.wav');
const outMixPath = path.join(audioDir, 'master_mix_90s.wav');

import fs from 'node:fs';
fs.mkdirSync(buildDir, { recursive: true });

const cues = [
  // 1. Real physical lamp toggle switch click when the cat house LED turns ON
  { at: 56.47, file: path.join(foleyDir, 'switch_lamp_single.wav'), vol: 0.48, eq: 'highpass=120,lowpass=9000' },
  // 2. Real Canon T2i mechanical camera shutter when snapping real cat Mia's photo
  { at: 65.71, file: path.join(foleyDir, 'shutter_canon.mp3'),      vol: 0.62, eq: 'highpass=120,lowpass=11000' },
  // 3. Real paper card slide when Mia's postcard is sent to Lin's porch
  { at: 76.78, file: path.join(foleyDir, 'card-slide-3.ogg'),       vol: 0.44, eq: 'highpass=150,lowpass=8500' },
];

const sfxInputs = ['-f', 'lavfi', '-t', '90.000', '-i', 'anullsrc=r=48000:cl=stereo'];
const sfxChains = ['[0:a]anull[base]'];
const mixTags = ['[base]'];

cues.forEach((c, idx) => {
  const inIdx = idx + 1;
  const ms = Math.round(c.at * 1000);
  sfxInputs.push('-i', c.file);
  sfxChains.push(
    `[${inIdx}:a]aformat=sample_rates=48000:channel_layouts=mono,pan=stereo|c0=c0|c1=c0,${c.eq},volume=${c.vol},adelay=${ms}|${ms}[c${idx}]`
  );
  mixTags.push(`[c${idx}]`);
});

sfxChains.push(
  `${mixTags.join('')}amix=inputs=${mixTags.length}:duration=first:normalize=0,atrim=0:90.000,asetpts=PTS-STARTPTS[sfxout]`
);

execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  ...sfxInputs,
  '-filter_complex', sfxChains.join(';'),
  '-map', '[sfxout]',
  '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
  sfxStemPath,
], { stdio: 'inherit' });

const masterFc = [
  '[0:a]asplit=2[vo_mix][vo_sc]',
  '[1:a]atrim=0:90.000,asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,' +
    'highpass=f=75,equalizer=f=1400:width_type=o:width=1.8:g=-3.5,lowpass=f=12000,' +
    'volume=-7.0dB,afade=t=in:st=0:d=0.6,afade=t=out:st=87.4:d=2.4[bgm_prep]',
  '[bgm_prep][vo_sc]sidechaincompress=threshold=0.018:ratio=2.8:attack=35:release=500:makeup=1[bgm_duck]',
  '[2:a]atrim=0:90.000,asetpts=PTS-STARTPTS[sfx_clean]',
  '[vo_mix][bgm_duck][sfx_clean]amix=inputs=3:duration=first:normalize=0,alimiter=limit=0.89:attack=3:release=50:level=false,atrim=0:90.000,asetpts=PTS-STARTPTS[out]',
].join(';');

execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-i', voPath,
  '-i', bgmPath,
  '-i', sfxStemPath,
  '-filter_complex', masterFc,
  '-map', '[out]',
  '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
  outMixPath,
], { stdio: 'inherit' });

const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', outMixPath], { encoding: 'utf8' }).trim();
console.log(`Master audio ready: ${outMixPath} (${Number(dur).toFixed(3)}s, ${cues.length} foley cues)`);
