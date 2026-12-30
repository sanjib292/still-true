/** npm run record : asks the live services about the example statements and saves the answers with their time. */
import { writeFileSync } from 'node:fs';
import { checkLive } from './checker.ts';
import { load } from './load.ts';
import { complete, EXAMPLES, nameOf, type Recorded } from './recorded.ts';
import { Router } from './router.ts';

const engine = load();
const router = new Router({ key: process.env['PRODUCK_API_KEY'] });
const out: Recorded = {};
for (const statement of EXAMPLES) {
  const live = await checkLive(engine, router, statement);
  if (!complete(live) || live.steps.some((step) => step.covered || step.old)) { console.error(`Not saved, a service failed: ${statement}`); process.exitCode = 1; continue; }
  out[nameOf(statement)] = live;
  console.log(`${live.steps.map((step) => `${step.service} ${step.at}`).join(', ')} | ${statement}`);
}
if (!process.exitCode) writeFileSync(new URL('../data/recorded.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
