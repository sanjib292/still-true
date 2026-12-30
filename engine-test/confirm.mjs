// node confirm.mjs <address> ["<another question the engine can answer>"]
import { readFile } from "node:fs/promises";
import { PROMISES, printCard, testEngine } from "./promises.mjs";

const [address, given] = process.argv.slice(2);
if (!URL.canParse(address ?? "")) stop('Use: node confirm.mjs <address> ["<another question the engine can answer>"]');

const card = await readFile(new URL("scorecard.json", import.meta.url), "utf8").then(JSON.parse).catch(() => null);
if (!card) stop("There is no readable scorecard.json. Run run.mjs first.");
const complete =
  Array.isArray(card.promises) &&
  card.promises.map((promise) => promise.id).join() === Object.keys(PROMISES).join() &&
  card.promises.every((promise) => typeof promise.kept === "boolean" && promise.evidence);
if (!complete) stop("scorecard.json does not hold all eight promises with kept and evidence.");
if (card.address !== address) stop(`scorecard.json is about ${card.address}, not ${address}.`);

const question = given?.trim() || reword(card.question);
if (question.toLowerCase() === card.question.toLowerCase()) stop("Ask a different question from the one in scorecard.json.");

const now = await testEngine(address, question).catch((error) => stop(`Could not test the engine: ${error.message}.`));
console.log(`First question:  ${card.question}\nSecond question: ${question}${given ? "" : " (reworded, because none was given)"}\n`);
printCard(now);
const changed = now.filter((promise, i) => promise.kept !== card.promises[i].kept);
if (changed.length === 0) {
  console.log("\nThe scorecard holds: all eight results are the same.");
} else {
  for (const { id, kept } of changed) console.log(`\n${id}: the scorecard says ${kept ? "broken" : "kept"}, now it is ${kept ? "kept" : "broken"}.`);
  console.log("\nThe scorecard does NOT hold.");
  process.exitCode = 1;
}

function reword(text) {
  const shorter = text.replace(/^(?:what|which|how|who|when|where)\s+(?:is|are|was|were|does|do|can)\s+(?:the\s+)?/i, "");
  return shorter === text ? `tell me ${text}` : shorter;
}

function stop(message) {
  console.error(message);
  process.exit(2);
}
