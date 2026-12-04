import { cp, mkdir, rm } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const web = new URL('ios/Porchlight/Web/', root);
await rm(web, { recursive: true, force: true });
await mkdir(web, { recursive: true });
await cp(new URL('public/', root), web, { recursive: true });
await cp(new URL('bridge/frames/', root), new URL('frames/', web), { recursive: true });
console.log('Bundled the current game, shared care rules and simulator images for iOS.');
