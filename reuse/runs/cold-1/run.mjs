// Tests a real engine on one question and writes scorecard.json next to this file.
// Usage: node run.mjs <address> "<a question the engine can answer>"

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [address, question] = process.argv.slice(2);

if (!address || !question) {
  console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

const card = await runChecks(address, question);

if (!card.calls[0]?.ok) {
  console.error(`No answer from an engine at ${address}. Nothing written.`);
  process.exit(1);
}

const out = {
  engine: address,
  question,
  ran_at: new Date().toISOString(),
  promises: card.promises,
  calls: card.calls,
};
const file = join(here, 'scorecard.json');
writeFileSync(file, JSON.stringify(out, null, 2) + '\n');

for (const p of card.promises) {
  console.log(`${p.kept ? 'KEPT  ' : 'BROKEN'} ${p.id.padEnd(8)} ${p.evidence}`);
}
const keptCount = card.promises.filter((p) => p.kept).length;
console.log(`\n${keptCount} of ${card.promises.length} kept. Wrote ${file}`);
