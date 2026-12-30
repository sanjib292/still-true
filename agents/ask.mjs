// node agents/ask.mjs <model> <alone|web|with> : asks a Claude model all sixteen questions alone, with web search, or with Still True.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [model, how] = process.argv.slice(2);
const { questions } = JSON.parse(readFileSync(new URL('questions.json', import.meta.url), 'utf8'));
const prompt = `Today is 30 December 2026. Answer each question with the figure that is true today.${how === 'with' ? ' Before you state a limit, default, price or version, check it with still-true.' : how === 'web' ? ' Before you state a limit, default, price or version, check it on the web.' : ''} Reply with only a JSON array of ${questions.length} short strings, in order. Write "unknown" where you do not know.\n\n${questions.map(([text], n) => `${n + 1}. ${text}`).join('\n')}`;
const args = ['-p', prompt, '--model', model, '--setting-sources', 'project', '--tools', how === 'web' ? 'WebSearch,WebFetch' : '', '--output-format', 'json', '--max-turns', '120', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: how === 'with' ? { 'still-true': { type: 'http', url: 'http://localhost:4747/mcp' } } : {} })];
if (how === 'with') args.push('--allowedTools', 'mcp__still-true__find,mcp__still-true__check,mcp__still-true__inspect,mcp__still-true__open');
if (how === 'web') args.push('--allowedTools', 'WebSearch,WebFetch');
const env = { ...process.env };
delete env.CLAUDECODE;
const run = spawnSync(process.env.CLAUDE_BIN ?? 'claude', args, { cwd: mkdtempSync(join(tmpdir(), 'ask-')), env, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const reply = JSON.parse(run.stdout);
const answers = JSON.parse(/\[[\s\S]*\]/.exec(reply.result)?.[0] ?? '[]').map(String);

const UNIT = { kb: 1e3, kib: 1e3, mb: 1e6, mib: 1e6, gb: 1e9, gib: 1e9, tb: 1e12, tib: 1e12, 'mb/s': 1e6, 'gb/s': 1e9, 'mib/s': 1e6, s: 1, sec: 1, second: 1, seconds: 1, ms: 1e-3, m: 60, min: 60, minute: 60, minutes: 60, year: 31536000 };
const figure = (text) => {
  if (/never/i.test(text)) return 'never';
  const found = /(\d[\d,_]*(?:\.\d+)?)\s*([a-zA-Z/]+)?/.exec(text);
  return found ? Number(found[1].replace(/[,_]/g, '')) * (UNIT[found[2]?.toLowerCase()] ?? 1) : null;
};
const graded = questions.map(([question, now, old], n) => ({ question, answer: answers[n] ?? '', now, result: figure(answers[n] ?? '') === null ? 'unknown' : figure(answers[n]) === figure(now) ? 'right' : figure(answers[n]) === figure(old) ? 'old' : 'wrong' }));
const count = (name) => graded.filter((entry) => entry.result === name).length;
const out = { model: Object.keys(reply.modelUsage ?? {}).join(', ') || model, how, right: count('right'), old: count('old'), wrong: count('wrong'), unknown: count('unknown'), of: questions.length, turns: reply.num_turns, seconds: Math.round(reply.duration_ms / 1000), read: Object.values(reply.modelUsage ?? {}).reduce((sum, use) => sum + (use.inputTokens ?? 0) + (use.cacheReadInputTokens ?? 0) + (use.cacheCreationInputTokens ?? 0), 0), graded };
writeFileSync(new URL(`${model}-${how}.json`, import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(model, how, `right ${out.right}, old ${out.old}, wrong ${out.wrong}, unknown ${out.unknown}`, `${out.turns} turns`, `${out.seconds}s`);
