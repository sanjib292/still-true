import { readdirSync, readFileSync } from 'node:fs';
import { Engine } from './engine.ts';
import type { IndexFile } from './types.ts';

export function load(folder = new URL('../data/', import.meta.url)): Engine {
  const files = readdirSync(folder).filter((name) => name.endsWith('.json')).sort();
  return new Engine(files.map((name) => JSON.parse(readFileSync(new URL(name, folder), 'utf8')) as IndexFile));
}
