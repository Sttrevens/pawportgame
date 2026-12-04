import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { createSimulator as sharedSimulator } from '../public/src/simulator.js';

export function createSimulator({ framesDir, now } = {}) {
  return sharedSimulator({ loadFrame: name => readFile(path.join(framesDir, name)), bootId: randomBytes(8).toString('hex'), now });
}
