// node confirm.mjs <address> [question]
// Asks the same engine a different question and checks that each promise's
// kept/broken result still matches scorecard.json. Does not change scorecard.json.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEngine, normalizeEndpoint, PROMISE_IDS } from './checks.mjs';

const SCORECARD = join(dirname(fileURLToPath(import.meta.url)), 'scorecard.json');
// Second question used for our engine. Other teams should pass their own.
const DEFAULT_QUESTION = 'how big can a Worker be';

const [, , address, given] = process.argv;
if (!address) {
  console.error('usage: node confirm.mjs <address> [a different question the engine can answer]');
  process.exit(2);
}

let card;
try {
  card = JSON.parse(readFileSync(SCORECARD, 'utf8'));
} catch {
  console.error(`No scorecard at ${SCORECARD}. Run: node run.mjs <address> "<question>" first.`);
  process.exit(2);
}

const endpoint = normalizeEndpoint(address);
const question = given ?? DEFAULT_QUESTION;
if (endpoint !== card.engine) {
  console.error(`scorecard.json was made for ${card.engine}, not ${endpoint}.`);
  process.exit(2);
}
if (question === card.question) {
  console.error(`Pick a different question. The scorecard used: "${card.question}"`);
  process.exit(2);
}

const again = await checkEngine(endpoint, question);
if (!again.reachable) {
  console.error(`No MCP answer from ${endpoint}: ${again.error}`);
  process.exit(1);
}

const rows = PROMISE_IDS.map((id) => {
  const before = card.promises.find((p) => p.id === id);
  const now = again.promises.find((p) => p.id === id);
  return { id, before: before.kept, now: now.kept, holds: before.kept === now.kept, evidence: now.evidence };
});

for (const r of rows) {
  const label = (k) => (k ? 'KEPT  ' : 'BROKEN');
  console.log(`${r.holds ? 'same ' : 'DIFF '} ${r.id.padEnd(8)} scorecard ${label(r.before)} | confirm ${label(r.now)} | ${r.evidence}`);
}

const holds = rows.every((r) => r.holds);
console.log(`\nQuestion: "${question}"`);
console.log(holds ? 'scorecard.json still holds.' : 'scorecard.json does NOT hold: see DIFF rows.');
process.exit(holds ? 0 : 1);
