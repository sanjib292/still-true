// Asks the engine again with a different question and checks that every result
// in scorecard.json still holds. Does not change scorecard.json.
// Usage: node confirm.mjs <address> ["<a different question>"]
// Without a second argument the question is read from confirm-question.txt.
import { readFile } from 'node:fs/promises';
import { createClient } from './mcp-client.mjs';
import { judgeAll } from './judges.mjs';

const SCORECARD = new URL('./scorecard.json', import.meta.url);
const CONFIRM_QUESTION = new URL('./confirm-question.txt', import.meta.url);

async function main() {
  const [address, given] = process.argv.slice(2);
  if (!address) {
    console.error('usage: node confirm.mjs <address> ["<a different question>"]');
    process.exitCode = 2;
    return;
  }

  let card;
  try {
    card = JSON.parse(await readFile(SCORECARD, 'utf8'));
  } catch {
    console.error('No scorecard.json here. Run: node run.mjs <address> "<question>" first.');
    process.exitCode = 1;
    return;
  }

  let question = given?.trim() ?? '';
  if (!question) {
    try {
      question = (await readFile(CONFIRM_QUESTION, 'utf8')).trim();
    } catch {
      question = '';
    }
  }
  if (!question) {
    console.error('Give a second question: node confirm.mjs <address> "<question>", or put it in confirm-question.txt.');
    process.exitCode = 2;
    return;
  }
  if (question === card.question.trim()) {
    console.error(`The confirm question must differ from the scorecard question "${card.question}".`);
    process.exitCode = 2;
    return;
  }

  const client = createClient(address);
  const init = await client.initialize();
  if (init.transport) {
    console.error(`No answer from ${address}: ${init.error}. Nothing was checked; scorecard.json is unchanged.`);
    process.exitCode = 1;
    return;
  }

  const results = await judgeAll(client, question);
  const changed = [];
  for (const old of card.promises) {
    const now = results.find((r) => r.id === old.id);
    const same = now !== undefined && now.kept === old.kept;
    if (!same) changed.push(old.id);
    const kept = now ? String(now.kept) : 'no result';
    console.log(`${same ? 'same   ' : 'CHANGED'} ${old.id.padEnd(8)} scorecard ${old.kept} now ${kept}: ${now?.evidence ?? ''}`);
  }

  console.log('');
  if (changed.length === 0) {
    console.log(`Scorecard holds: all ${card.promises.length} results match for "${question}".`);
  } else {
    console.log(`Scorecard does NOT hold for "${question}". Changed: ${changed.join(', ')}.`);
    process.exitCode = 1;
  }
}

main();
