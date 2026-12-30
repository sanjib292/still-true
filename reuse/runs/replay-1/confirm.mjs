// Asks the same engine a different question and checks that every result in
// scorecard.json still holds. Does not write any file.
// Usage: node confirm.mjs <address> "<a second, different question>"
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { score, Unreachable } from './lib/score.mjs';

const [address, question2] = process.argv.slice(2);
if (!address) {
  console.error('usage: node confirm.mjs <address> "<a second, different question>"');
  process.exit(2);
}
if (!question2) {
  console.error('confirm: needs a second question. Usage: node confirm.mjs <address> "<question>"');
  process.exit(2);
}

const file = join(import.meta.dirname, 'scorecard.json');
let card;
try {
  card = JSON.parse(await readFile(file, 'utf8'));
} catch {
  console.error(`confirm: no readable scorecard at ${file}. Run node run.mjs first.`);
  process.exit(2);
}
if (card.engine !== address) {
  console.error(`confirm: the scorecard is for ${card.engine}, not ${address}. Nothing checked.`);
  process.exit(2);
}
if (question2 === card.question) {
  console.error('confirm: the second question must differ from the first one in the scorecard.');
  process.exit(2);
}

try {
  const { promises } = await score(address, question2);
  const changed = [];
  for (const old of card.promises) {
    const now = promises.find((p) => p.id === old.id);
    const newKept = now ? now.kept : null;
    console.log(`${newKept === old.kept ? 'same   ' : 'CHANGED'} ${old.id.padEnd(8)} was ${old.kept}, now ${newKept}. ${now?.evidence ?? 'not judged'}`);
    if (newKept !== old.kept) changed.push(old.id);
  }
  if (changed.length === 0) {
    console.log(`\nScorecard holds: all ${card.promises.length} results are unchanged for "${question2}".`);
    process.exitCode = 0;
  } else {
    console.log(`\nScorecard does NOT hold: ${changed.length} result(s) changed: ${changed.join(', ')}.`);
    process.exitCode = 1;
  }
} catch (err) {
  if (err instanceof Unreachable) {
    console.error(`confirm: ${err.message}.`);
    process.exit(1);
  }
  throw err;
}
