/** Facts these docs do not speak for: any verdict is a miss. Usage: node exam/outside.ts seen|held|opus|sonnet|opus2|sonnet2 [quiet] */
import { readFileSync } from 'node:fs';
import { load } from '../src/load.ts';

const set = process.argv[2] ?? 'seen';
const file = /^(opus|sonnet)/.test(set) ? 'strangers.json' : 'outside.json';
const cases = (JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')) as Record<string, string[]>)[set] ?? [];
const engine = load();
const count: Record<string, number> = {};
for (const statement of cases) {
  const got = engine.check(statement);
  if (got.verdict === 'not_found' || got.verdict === 'no_figure') continue;
  count[got.verdict] = (count[got.verdict] ?? 0) + 1;
  if (process.argv[3] !== 'quiet') console.log(`MISS  ${statement}\n      ${got.verdict}: ${(got.answer ?? got.was)?.line.slice(0, 170)}\n      ${got.answer?.url ?? got.was?.url ?? ''}`);
}
const wrong = Object.values(count).reduce((sum, n) => sum + n, 0);
console.log(`${set}: ${cases.length - wrong} of ${cases.length} rightly left unjudged. ${wrong} judged from a page that does not speak for them ${JSON.stringify(count)}`);
