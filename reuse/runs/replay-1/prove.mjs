// Proves the test: the good pretend engines must keep all eight promises, and each
// flawed pretend engine must break exactly its planted promise and no other.
// Usage: node prove.mjs
import { startEngine, ENGINE_NAMES, PLANTED, FIXTURE_QUESTION } from './lib/pretend.mjs';
import { createClient } from './lib/mcp-client.mjs';
import { runPromises, honestQuestionFor } from './lib/judges.mjs';

const WATCHDOG_MS = 55000;
const watchdog = setTimeout(() => {
  console.error('prove: stopped after 55 seconds');
  process.exit(1);
}, WATCHDOG_MS);

async function proveOne(name) {
  const engine = await startEngine(name);
  try {
    const client = createClient(engine.url, { budgetMs: 50000 });
    await client.initialize().catch(() => {});
    const promises = await runPromises({
      client,
      question: FIXTURE_QUESTION,
      honestQuestion: honestQuestionFor(FIXTURE_QUESTION),
    });
    const broken = promises.filter((p) => !p.kept).map((p) => p.id);
    const expected = PLANTED[name];
    const pass = JSON.stringify([...broken].sort()) === JSON.stringify([...expected].sort());
    return { name, expected, broken, pass, promises };
  } finally {
    await engine.close();
  }
}

const results = await Promise.all(ENGINE_NAMES.map(proveOne));
clearTimeout(watchdog);

for (const r of results) {
  const want = r.expected.length ? `planted ${r.expected.join(', ')}` : 'nothing planted';
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name.padEnd(14)} ${want}; broken: ${r.broken.length ? r.broken.join(', ') : 'none'}`);
  if (!r.pass) {
    for (const p of r.promises.filter((x) => !x.kept)) console.log(`        ${p.id}: ${p.evidence}`);
  }
}

const failed = results.filter((r) => !r.pass);
if (failed.length === 0) {
  console.log(`\nprove: PASS. The good engines keep all eight promises; each of the ${results.length - 2} flawed engines is caught for exactly its planted promise.`);
  process.exitCode = 0;
} else {
  console.log(`\nprove: FAIL. ${failed.length} engine(s) did not match their planted result.`);
  process.exitCode = 1;
}
