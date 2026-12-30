// node run.mjs <address> "<a question the engine can answer>"
// Tests a real engine and writes scorecard.json next to this file.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEngine, normalizeEndpoint, table, PROMISE_IDS } from './checks.mjs';

export const SCORECARD = join(dirname(fileURLToPath(import.meta.url)), 'scorecard.json');

const [, , address, question] = process.argv;
if (!address || !question) {
  console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

const endpoint = normalizeEndpoint(address);
const result = await checkEngine(endpoint, question);
if (!result.reachable) {
  console.error(`No MCP answer from ${endpoint}: ${result.error}`);
  process.exit(1);
}

const card = { engine: endpoint, question, checked_at: new Date().toISOString(), promises: result.promises };
writeFileSync(SCORECARD, JSON.stringify(card, null, 2) + '\n');

const kept = result.promises.filter((p) => p.kept).length;
console.log(table(result.promises));
console.log(`\nkept ${kept} of ${PROMISE_IDS.length}. Wrote ${SCORECARD}`);
