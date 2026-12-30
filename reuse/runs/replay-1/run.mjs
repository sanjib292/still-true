// Tests a real engine and writes scorecard.json next to this file.
// Broken promises are reported as they are; they do not make this command fail.
// Usage: node run.mjs <address> "<a question the engine can answer>"
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { score, Unreachable } from './lib/score.mjs';

const [address, question] = process.argv.slice(2);
if (!address || !question) {
  console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

try {
  const { promises, honestQuestion } = await score(address, question);
  const card = {
    engine: address,
    question,
    honest_question: honestQuestion,
    written_at: new Date().toISOString(),
    promises: promises.map(({ id, kept, evidence }) => ({ id, kept, evidence })),
  };
  const file = join(import.meta.dirname, 'scorecard.json');
  await writeFile(file, `${JSON.stringify(card, null, 2)}\n`);
  for (const p of card.promises) {
    console.log(`${p.kept ? 'KEPT  ' : 'BROKEN'} ${p.id.padEnd(8)} ${p.evidence}`);
  }
  const kept = card.promises.filter((p) => p.kept).length;
  console.log(`\n${kept} of ${card.promises.length} promises kept. Scorecard written: ${file}`);
} catch (err) {
  if (err instanceof Unreachable) {
    console.error(`run: ${err.message}. No scorecard written.`);
    process.exit(1);
  }
  throw err;
}
