import { load } from './load.ts';

const [command, ...rest] = process.argv.slice(2);
const text = rest.join(' ');
if (!['find', 'check', 'open'].includes(command ?? '') || !text) {
  console.error('Usage: node src/cli.ts find "question" | check "statement" | open <id>');
  process.exit(2);
}
const engine = load();
console.log(JSON.stringify(command === 'find' ? engine.find(text) : command === 'check' ? engine.check(text) : engine.open(text), null, 2));
