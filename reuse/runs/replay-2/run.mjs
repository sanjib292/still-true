// Tests a real engine and writes scorecard.json. Broken promises are reported
// as they are; they do not make this command fail.
// Usage: node run.mjs <address> "<a question the engine can answer>"
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from './mcp-client.mjs';
import { judgeAll } from './judges.mjs';

const SCORECARD = new URL('./scorecard.json', import.meta.url);

async function main() {
  const [address, question] = process.argv.slice(2);
  if (!address || !question) {
    console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
    process.exitCode = 2;
    return;
  }

  const client = createClient(address);
  const init = await client.initialize();
  if (init.transport) {
    console.error(`No answer from ${address}: ${init.error}. Check that the engine is running and the address is right.`);
    console.error('Nothing was judged and scorecard.json was not written.');
    process.exitCode = 1;
    return;
  }

  const results = await judgeAll(client, question);
  const card = {
    engine: address,
    question,
    written_at: new Date().toISOString(),
    promises: results.map(({ id, kept, evidence }) => ({ id, kept, evidence })),
  };
  await writeFile(SCORECARD, JSON.stringify(card, null, 2) + '\n');

  for (const r of results) {
    console.log(`${r.kept ? 'kept  ' : 'BROKEN'} ${r.id.padEnd(8)} ${r.evidence}`);
  }
  const kept = results.filter((r) => r.kept).length;
  console.log(`\n${kept} of ${results.length} promises kept. Scorecard written to ${fileURLToPath(SCORECARD)}`);
}

main();
