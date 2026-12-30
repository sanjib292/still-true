// Proves the test: it must pass the good pretend engines and catch each of the
// eight broken ones for exactly its own planted flaw.
import { startPretendEngine, FLAWS } from './pretend.mjs';
import { createClient } from './mcp-client.mjs';
import { judgeAll } from './judges.mjs';

const QUESTION = 'what is the memory limit of a Worker';

const CASES = [
  { name: 'good engine', options: {}, expect: [] },
  { name: 'good engine, JSON over an event stream', options: { sse: true }, expect: [] },
  ...FLAWS.map((flaw) => ({ name: `broken: ${flaw}`, options: { flaw }, expect: [flaw] })),
];

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

async function main() {
  let mismatches = 0;
  for (const c of CASES) {
    const engine = await startPretendEngine(c.options);
    try {
      const client = createClient(engine.address);
      await client.initialize();
      const results = await judgeAll(client, QUESTION);
      const broken = results.filter((r) => !r.kept).map((r) => r.id);
      const ok = sameSet(broken, c.expect);
      if (!ok) mismatches += 1;
      const expected = c.expect.length ? c.expect.join(', ') : 'none';
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}: broken = [${broken.join(', ') || 'none'}]${ok ? '' : `, expected [${expected}]`}`);
      for (const r of results.filter((x) => !x.kept)) console.log(`        ${r.id}: ${r.evidence}`);
    } finally {
      await engine.close();
    }
  }
  if (mismatches === 0) {
    console.log(`\nProof passed: the good engines keep all ${FLAWS.length} promises and each broken engine is caught for its own flaw only.`);
  } else {
    console.log(`\nProof failed: ${mismatches} case(s) did not match.`);
  }
  process.exitCode = mismatches === 0 ? 0 : 1;
}

main();
