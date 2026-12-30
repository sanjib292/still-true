// Asks the engine again with a different question and checks that scorecard.json still holds.
// Usage: node confirm.mjs <address> [a different question]
// Default second question: "how big can a Worker be"
import { readFile } from "node:fs/promises";
import { makeClient, runChecks } from "./lib.mjs";

const [address, question = "how big can a Worker be"] = process.argv.slice(2);
if (!address) {
  console.error('usage: node confirm.mjs <address> [a different question]');
  process.exit(2);
}

const card = JSON.parse(await readFile(new URL("./scorecard.json", import.meta.url), "utf8"));
if (question.trim().toLowerCase() === card.question.trim().toLowerCase()) {
  console.error("confirm.mjs needs a different question from the one in scorecard.json");
  process.exit(2);
}

const again = await runChecks(makeClient(address), question);
let holds = true;
console.log(`scorecard question: "${card.question}"\nconfirm question:   "${question}"\n`);
for (const before of card.promises) {
  const now = again.find((p) => p.id === before.id);
  const same = now.kept === before.kept;
  holds &&= same;
  console.log(`${same ? "SAME " : "DIFF "} ${before.id.padEnd(8)} scorecard ${before.kept ? "kept " : "broken"} | now ${now.kept ? "kept " : "broken"}  ${now.evidence}`);
}
console.log(holds ? "\nconfirm: scorecard.json still holds." : "\nconfirm: scorecard.json does NOT hold; some promises changed.");
process.exit(holds ? 0 : 1);
