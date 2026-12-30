import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Engine } from './engine.ts';
import type { IndexFile } from './types.ts';

export function readIndexes(folder = new URL('../data/', import.meta.url)): IndexFile[] {
  const names = readdirSync(folder).filter((name) => name.endsWith('.json.gz')).sort();
  if (!names.length) throw new Error('There is no index yet. Run: npm run fetch && npm run index');
  return names.map((name) => JSON.parse(gunzipSync(readFileSync(new URL(name, folder))).toString('utf8')) as IndexFile);
}

export const load = (): Engine => new Engine(readIndexes());
