// prove.mjs - shows the judges pass the good pretend engines and catch each planted flaw,
// and catch exactly that flaw and nothing else. Talks only to local pretend engines.
import { startPretendEngine, FLAW_IDS } from './pretend.mjs';
import { judgeAll } from './judges.mjs';

const QUESTION = 'what is the memory limit of a Worker';
const ENGINES = [
  { name: 'good, JSON replies', flaw: 'none', sse: false },
  { name: 'good, event-stream replies', flaw: 'none', sse: true },
  ...FLAW_IDS.map((id) => ({ name: `flaw: ${id}`, flaw: id, sse: false })),
];

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

async function main() {
  const started = Date.now();
  const rows = [];
  let allOk = true;

  for (const engine of ENGINES) {
    const pretend = await startPretendEngine({ flaw: engine.flaw, sse: engine.sse });
    try {
      const { promises } = await judgeAll(pretend.address, QUESTION, { totalMs: 50000 });
      const broken = promises.filter((p) => !p.kept);
      const expected = engine.flaw === 'none' ? [] : [engine.flaw];
      const ok = sameSet(broken.map((p) => p.id), expected);
      allOk &&= ok;
      rows.push({ name: engine.name, expected, broken, ok, evidence: broken.map((p) => `${p.id}: ${p.evidence}`) });
    } catch (err) {
      allOk = false;
      rows.push({ name: engine.name, expected: engine.flaw === 'none' ? [] : [engine.flaw], broken: [], ok: false, evidence: [`judging failed: ${err.message}`] });
    } finally {
      await pretend.close();
    }
  }

  console.log('engine'.padEnd(30) + 'expected'.padEnd(12) + 'broken'.padEnd(12) + 'result');
  for (const row of rows) {
    const broken = row.broken.map((p) => p.id);
    console.log(
      row.name.padEnd(30) +
        (row.expected.join(',') || 'none').padEnd(12) +
        (broken.join(',') || 'none').padEnd(12) +
        (row.ok ? 'PASS' : 'FAIL'),
    );
    for (const line of row.evidence) console.log(`    ${line}`);
  }

  const flawRows = rows.filter((r) => r.expected.length);
  const caught = flawRows.filter((r) => r.ok).length;
  const goodRows = rows.filter((r) => !r.expected.length);
  const goodPass = goodRows.filter((r) => r.ok).length;
  console.log(`\nGood engines passed: ${goodPass} of ${goodRows.length}. Flaws caught for exactly their own promise: ${caught} of ${flawRows.length}.`);
  console.log(`Took ${Date.now() - started} ms.`);
  console.log(allOk ? 'PROOF OK' : 'PROOF FAILED');
  process.exitCode = allOk ? 0 : 1;
}

await main();
