// Proves the test itself: it must pass a pretend engine that keeps all eight promises,
// and catch each of eight pretend engines that breaks one promise.

import { startFakeEngine, BREAKS } from './fake-engine.mjs';
import { runChecks, PROMISES } from './checks.mjs';

const QUESTION = 'what is the memory limit of a Worker';
const started = performance.now();

const cases = [
  { name: 'good', breakId: null },
  ...BREAKS.map((id) => ({ name: id, breakId: id })),
];

const engines = await Promise.all(cases.map((c) => startFakeEngine(c.breakId)));
let cards;
try {
  cards = await Promise.all(engines.map((e) => runChecks(e.address, QUESTION)));
} finally {
  await Promise.all(engines.map((e) => e.close()));
}

const keptOf = (card, id) => card.promises.find((p) => p.id === id).kept;
const goodPasses = PROMISES.every((p) => keptOf(cards[0], p.id));
const results = cases.slice(1).map((c, i) => ({
  target: c.breakId,
  caught: keptOf(cards[i + 1], c.breakId) === false,
  evidence: cards[i + 1].promises.find((p) => p.id === c.breakId).evidence,
}));
const caughtCount = results.filter((r) => r.caught).length;

// Matrix: rows are promises, columns are engines.
const width = 8;
const head = ['promise'.padEnd(10), 'good'.padEnd(width), ...BREAKS.map((b) => b.padEnd(width))].join(' ');
console.log(head);
for (const p of PROMISES) {
  const cells = cards.map((card) => (keptOf(card, p.id) ? 'kept' : 'BROKEN').padEnd(width));
  console.log([p.id.padEnd(10), ...cells].join(' '));
}

console.log('\nGood engine:', goodPasses ? 'passes all 8 promises' : 'FAILS a promise (test is wrong or engine is wrong)');
console.log(`Broken engines caught by their own promise: ${caughtCount} of ${BREAKS.length}`);
for (const r of results) {
  console.log(`  ${r.caught ? 'caught' : 'MISSED'}  ${r.target.padEnd(8)} ${r.evidence}`);
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`\nprove finished in ${seconds} s`);
process.exitCode = goodPasses && caughtCount === BREAKS.length ? 0 : 1;
