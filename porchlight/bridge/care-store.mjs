import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createCareService } from '../public/src/care-service.js';

// One small file for the local bridge. Simulator and physical devices have separate records.
export async function createCareStore(file, scopeOf) {
  let saved = { scopes: {} }, writes = Promise.resolve();
  try { saved = JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const persist = body => {
    writes = writes.catch(() => {}).then(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file + '.tmp', body); await rename(file + '.tmp', file);
    });
    return writes;
  };
  return createCareService(saved, persist, scopeOf);
}
