/**
 * Replays real edits. For each one, states the figure as the page gave it before the edit,
 * and expects the engine to notice. Also states lines that are on the pages today.
 * Usage: node exam/replay.ts [how many of each] [seed]
 */
import { readIndexes } from '../src/load.ts';
import { Engine } from '../src/engine.ts';
import { sameValue, values } from '../src/text.ts';

const count = Number(process.argv[2] ?? 300);
let seed = Number(process.argv[3] ?? 2026);
const random = (): number => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const files = readIndexes();

const old: { say: string; now: string; fooled: boolean }[] = [];
const today: { say: string; now: string }[] = [];
for (const page of files.flatMap((file) => file.pages)) {
  for (const line of page.lines) {
    if (line.kind === 'code' || line.text.length > 220 || line.text.length < 25 || !values(line.text).some((value) => value.unit)) continue;
    const past = line.past[0];
    const lost = past && past.text.length < 220 && values(past.text).some((value) => value.unit && !values(line.text).some((other) => sameValue(value, other)));
    // The plain way to check: open the right page and look for the figure on it.
    if (lost) old.push({ say: `${page.title}: ${past.text}`, now: line.text, fooled: values(past.text).filter((value) => value.unit).every((value) => page.lines.some((other) => values(other.text).some((there) => sameValue(value, there)))) });
    else if (!past) today.push({ say: `${page.title}: ${line.text}`, now: line.text });
  }
}
const pick = <T>(list: T[]): T[] => { const copy = [...list]; const out: T[] = []; while (out.length < count && copy.length) out.push(copy.splice(Math.floor(random() * copy.length), 1)[0] as T); return out; };

const engine = new Engine(files);
const tally: Record<string, number> = {};
let shown = 0;
const asked = pick(old);
for (const { say, now } of asked) {
  const got = engine.check(say);
  tally[got.verdict] = (tally[got.verdict] ?? 0) + 1;
  if (got.answer?.line === now) shown++;
  else if (process.argv.includes('--show') && got.verdict === 'still_true') console.log(`OLD ${say}\n    ${got.answer?.line}\n    ${got.answer?.url}`);
}
const kept = pick(today);
const fine = kept.filter(({ say }) => engine.check(say).verdict === 'still_true').length;
console.log(`Edits to choose from: ${old.length}. Lines of today to choose from: ${today.length}.`);
console.log(`Old figures: ${asked.length} stated, ${asked.length - (tally['still_true'] ?? 0)} caught, ${tally['still_true'] ?? 0} passed as still true. The new line was shown for ${shown}.`);
console.log(`Plain way, for comparison: open the right page and look for the figure anywhere on it. It passes ${asked.filter((item) => item.fooled).length} of ${asked.length} old figures as still true.`);
console.log(`Verdicts: ${Object.entries(tally).map(([name, n]) => `${name} ${n}`).join(', ')}.`);
console.log(`Today's figures: ${kept.length} stated, ${fine} confirmed.`);
