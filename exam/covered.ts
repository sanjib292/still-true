/** Statements about our five products, half of them false in tricky ways. Usage: node exam/covered.ts [quiet] */
import { readFileSync } from 'node:fs';
import { load } from '../src/load.ts';

interface Row { say: string; true: boolean; by: string; firstVerdict: string }
const { statements } = JSON.parse(readFileSync(new URL('./covered.json', import.meta.url), 'utf8')) as { statements: Row[] };
const engine = load();
const tally: Record<string, number> = {};
for (const row of statements) {
  const got = engine.check(row.say);
  const key = `${row.true ? 'true' : 'false'} statement, ${got.verdict}`;
  tally[key] = (tally[key] ?? 0) + 1;
  const wrong = row.true ? got.verdict === 'says_otherwise' || got.verdict === 'was_true' : got.verdict === 'still_true';
  if (wrong && process.argv[2] !== 'quiet') console.log(`WRONG  ${row.say}\n       ${got.verdict}: ${got.answer?.line.slice(0, 200)}\n       ${got.answer?.url}`);
}
for (const [key, n] of Object.entries(tally).sort()) console.log(`${key}: ${n}`);
