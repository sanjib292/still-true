// node run.mjs <address> "<a question the engine can answer>"
import { writeFile } from "node:fs/promises";
import { printCard, testEngine } from "./promises.mjs";

const [address, question] = process.argv.slice(2);
if (!URL.canParse(address ?? "") || !question?.trim()) {
  console.error('Use: node run.mjs <address> "<a question the engine can answer>"');
  process.exit(2);
}

try {
  const promises = await testEngine(address, question);
  const keptCount = promises.filter((promise) => promise.kept).length;
  const card = { address, question, tested_at: new Date().toISOString(), kept: keptCount, of: promises.length, promises };
  await writeFile(new URL("scorecard.json", import.meta.url), `${JSON.stringify(card, null, 2)}\n`);
  printCard(promises);
  console.log(`\n${keptCount} of ${promises.length} promises kept. Written to scorecard.json.`);
} catch (error) {
  console.error(`Could not test the engine: ${error.message}. No scorecard written.`);
  process.exit(2);
}
