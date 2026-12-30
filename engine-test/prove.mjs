// Tests the test: it must pass a good pretend engine and catch eight that each break one promise.
import { testEngine } from "./promises.mjs";
import { FLAWS, QUESTION, startPretend } from "./pretend.mjs";

const cases = [
  { name: "good", about: "keeps every promise", expect: "" },
  ...Object.entries(FLAWS).map(([flaw, about]) => ({ name: flaw, about, expect: flaw, options: { flaw } })),
  { name: "good, JSON", about: "extra: keeps every promise, but answers in JSON over an event stream", expect: "", options: { style: "data" } },
];

const outcomes = await Promise.all(
  cases.map(async ({ expect, options }) => {
    const engine = await startPretend(options);
    try {
      const promises = await testEngine(engine.address, QUESTION);
      const brokenIds = promises.filter((promise) => !promise.kept).map((promise) => promise.id).join(", ");
      // Exactly the planted flaw, nothing more: a test that fails everything would catch all eight too.
      return { right: brokenIds === expect, brokenIds };
    } finally {
      engine.stop();
    }
  }),
);

cases.forEach(({ name, about }, i) => {
  const { right, brokenIds } = outcomes[i];
  console.log(`${right ? "ok   " : "WRONG"}  ${name.padEnd(10)}  ${about} -> ${brokenIds ? `caught: ${brokenIds}` : "nothing broken"}`);
});
const caught = outcomes.slice(1, 9).filter((outcome) => outcome.right).length;
const passed = outcomes.every((outcome) => outcome.right);
console.log(`\nGood engine ${outcomes[0].right ? "passed" : "FAILED"}, ${caught} of 8 broken engines caught. ${passed ? "The test works." : "The test does NOT work."}`);
process.exitCode = passed ? 0 : 1;
