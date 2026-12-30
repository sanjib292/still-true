// confirm.mjs - asks the engine a second, different question and checks that every result
// in scorecard.json still holds. Reads scorecard.json; never changes it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeAll } from './judges.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [address, given] = process.argv.slice(2);
const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const fail = (message, code = 2) => {
  console.error(message);
  process.exit(code);
};

function readOptional(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

if (!address) fail('usage: node confirm.mjs <address> ["<a second, different question>"]');

const question = (given ?? readOptional(join(here, 'confirm-question.txt')) ?? '').trim();
if (!question) fail('No second question. Pass one as a second argument, or write it into confirm-question.txt.');

let card;
try {
  card = JSON.parse(readFileSync(join(here, 'scorecard.json'), 'utf8'));
} catch {
  fail('No readable scorecard.json. Run node run.mjs first.');
}
if (card.engine !== address) fail(`scorecard.json was made for ${card.engine}, not ${address}.`);
if (norm(question) === norm(card.question)) fail('The second question must differ from the scorecard question.');

let judged;
try {
  judged = await judgeAll(address, question, { totalMs: 50000 });
} catch (err) {
  fail(`No MCP engine answered at ${address}: ${err.message}. Scorecard left as it was.`);
}

console.log(`Confirming ${address} with: "${question}"`);
const changed = [];
for (const before of card.promises) {
  const now = judged.promises.find((p) => p.id === before.id);
  const same = Boolean(now) && now.kept === before.kept;
  if (!same) changed.push(before.id);
  const label = same ? 'same   ' : 'CHANGED';
  console.log(`  ${label} ${before.id.padEnd(8)} was kept=${before.kept}, now kept=${now?.kept}: ${now?.evidence ?? 'not judged'}`);
}

if (changed.length === 0) {
  console.log('\nScorecard holds for the second question.');
  process.exit(0);
}
console.log(`\nScorecard does not hold: changed for ${changed.join(', ')}.`);
process.exit(1);
