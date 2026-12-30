// Asks the engine a second, different question and checks that scorecard.json still holds:
// each promise must get the same kept/broken verdict as in the scorecard.
// Usage: node confirm.mjs <address>

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SECOND_QUESTION = 'how big can a Worker be';
const address = process.argv[2];

if (!address) {
  console.error('usage: node confirm.mjs <address>');
  process.exit(2);
}

const saved = JSON.parse(readFileSync(join(here, 'scorecard.json'), 'utf8'));
const card = await runChecks(address, SECOND_QUESTION);

if (!card.calls[0]?.ok) {
  console.error(`No answer from an engine at ${address}. Cannot confirm.`);
  process.exit(1);
}

if (saved.engine !== address) {
  console.log(`note: scorecard was made against ${saved.engine}, now checking ${address}`);
}

let holds = true;
console.log(`Second question: "${SECOND_QUESTION}"\n`);
for (const before of saved.promises) {
  const now = card.promises.find((p) => p.id === before.id);
  const same = now.kept === before.kept;
  holds = holds && same;
  console.log(`${same ? 'same  ' : 'CHANGED'} ${before.id.padEnd(8)} scorecard ${before.kept ? 'kept' : 'BROKEN'}, now ${now.kept ? 'kept' : 'BROKEN'}. ${now.evidence}`);
}
console.log(`\nScorecard ${holds ? 'HOLDS' : 'DOES NOT HOLD'} on the second question.`);
process.exitCode = holds ? 0 : 1;
