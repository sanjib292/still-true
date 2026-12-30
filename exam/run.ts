/** Runs the exam and prints every miss. Usage: node exam/run.ts tuned|held */
import { readFileSync } from 'node:fs';
import { load } from '../src/load.ts';

const set = process.argv[2] === 'held' ? 'held' : 'tuned';
const cases = (JSON.parse(readFileSync(new URL('statements.json', import.meta.url), 'utf8')) as Record<string, [string, string, string][]>)[set] ?? [];
const engine = load();
let right = 0;
let unsafe = 0;
for (const [statement, expected, figure] of cases) {
  const got = engine.check(statement);
  const shown = (got.answer?.line ?? '').replace(/\s/g, '');
  const good = got.verdict === expected && shown.includes(figure.replace(/\s/g, ''));
  if (good) right++;
  if (got.verdict === 'still_true' && expected !== 'still_true') unsafe++;
  if (!good) console.log(`MISS  ${statement}\n      wanted ${expected} (${figure}), got ${got.verdict}\n      ${got.was ? `then: ${got.was.line.slice(0, 160)}\n      ` : ''}now: ${got.answer?.line.slice(0, 200) ?? 'nothing'}\n      ${got.answer?.url ?? ''}`);
}
console.log(`${set}: ${right} of ${cases.length} right. ${unsafe} old or wrong figures passed as still true.`);
