// Tests a real engine and writes scorecard.json.
// Usage: node run.mjs <address> "<a question the engine can answer>"
// Example: node run.mjs http://localhost:4747/mcp "what is the memory limit of a Worker"
import { writeFile } from "node:fs/promises";
import { makeClient, runChecks } from "./lib.mjs";

const [address, question] = process.argv.slice(2);
if (!address || !question) {
  console.error('usage: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

const promises = await runChecks(makeClient(address), question);
const card = { engine: address, question, ran_at: new Date().toISOString(), promises };
await writeFile(new URL("./scorecard.json", import.meta.url), `${JSON.stringify(card, null, 2)}\n`);

for (const p of promises) {
  console.log(`${p.kept ? "KEPT  " : "BROKEN"} ${p.id.padEnd(8)} ${p.evidence}`);
}
console.log(`\n${promises.filter((p) => p.kept).length}/8 kept. Wrote scorecard.json.`);
