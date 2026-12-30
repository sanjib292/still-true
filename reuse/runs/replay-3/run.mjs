// run.mjs - judges a real engine against the eight promises and writes scorecard.json.
// Broken promises are reported as they are; they do not make this command fail.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeAll, madeUpQuestion } from './judges.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [address, question] = process.argv.slice(2);

if (!address || !question) {
  console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

let judged;
try {
  judged = await judgeAll(address, question, { totalMs: 50000 });
} catch (err) {
  console.error(`No MCP engine answered at ${address}: ${err.message}.`);
  console.error('Start the engine or check the address. No scorecard was written.');
  process.exit(2);
}

const card = {
  engine: address,
  question,
  made_up_question: madeUpQuestion(question),
  written_at: new Date().toISOString(),
  promises: judged.promises.map((p) => ({ id: p.id, promise: p.text, kept: p.kept, evidence: p.evidence })),
};
const path = join(here, 'scorecard.json');
writeFileSync(path, `${JSON.stringify(card, null, 2)}\n`);

const keptCount = card.promises.filter((p) => p.kept).length;
console.log(`Scorecard for ${address}`);
console.log(`question: ${question}`);
for (const p of card.promises) {
  console.log(`  ${p.kept ? 'kept  ' : 'BROKEN'} ${p.id.padEnd(8)} ${p.evidence}`);
}
console.log(`\nKept ${keptCount} of ${card.promises.length}. ${judged.calls} calls in ${judged.elapsed_ms} ms.`);
console.log(`Scorecard written: ${path}`);
