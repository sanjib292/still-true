import type { Live } from './checker.ts';
import type { Checked, Found, Hit, NotFound } from './engine.ts';

/** Short plain text for an agent. Page text always sits between quote marks, as data. */
const quote = (text: string): string => `"${text.replace(/"/g, "'")}"`;
const since = (hit: Hit): string => (hit.since ? `on the page since ${hit.since}` : `on the page since ${hit.historyFrom} or earlier`);
const source = (hit: Hit): string => `${hit.page}${hit.heading ? `, ${hit.heading}` : ''}: ${hit.url} (${since(hit)}, read ${hit.readOn})`;

export function sayFound(result: Found | NotFound): string {
  if (result.status === 'not_found') {
    return [`NOT FOUND. ${result.reason}`, result.missing.length ? `Not covered: ${result.missing.join(', ')}.` : '', result.closest ? `Closest page: ${result.closest.url}` : '', 'Do not guess an answer from this.'].filter(Boolean).join('\n');
  }
  const { answer } = result;
  const was = answer.was[0];
  return [
    `${quote(answer.line)}`, source(answer),
    was ? `Until ${was.until} it said: ${quote(was.line)}` : '',
    `Line id: ${answer.id}`,
  ].filter(Boolean).join('\n');
}

export function sayChecked(result: Checked): string {
  const title = { still_true: 'STILL TRUE', was_true: 'WAS TRUE, NOT NOW', mixed: 'THE DOCS DISAGREE', says_otherwise: 'THE PAGE SAYS OTHERWISE', no_figure: 'NO VERDICT', not_found: 'NOT FOUND' }[result.verdict];
  return [
    `${title}. ${result.summary}`,
    result.was ? `Then: ${quote(result.was.line)}` : '',
    result.answer ? `Now: ${quote(result.answer.line)}\n${source(result.answer)}` : '',
    result.stillSays ? `But this still says: ${quote(result.stillSays.line)}\n${source(result.stillSays)}` : '',
    result.was && !result.answer ? `Page: ${result.was.url}` : '',
    result.closest ? `Closest line: ${quote(result.closest.line)}\n${result.closest.url}` : '',
    result.verdict === 'not_found' ? 'Do not repeat the statement as a fact.' : '',
  ].filter(Boolean).join('\n');
}

export function sayLive(live: Live): string {
  const title = { still_true: 'STILL TRUE', was_true: 'WAS TRUE, NOT NOW', mixed: 'MIXED', says_otherwise: 'NOT TRUE', no_figure: 'NO VERDICT', not_found: 'NOT FOUND', unchecked: 'NOT CHECKED' };
  return [
    live.verdict ? `${title[live.verdict]}. ${live.summary}` : '',
    ...live.evidence.map((item) => `${quote(item.line)} ${item.url}${item.when ? ` (${item.when})` : ''}`),
    ...live.repeating.map((page) => `Still wrong on the web: ${page.url}`),
    ...live.reading.map((page) => `To read, not checked: ${page.url}`),
    ...live.steps.map((step) => (step.direct ? `Read ${step.service}’s own page at ${step.at}, directly and not through Produck.` : step.ok ? `${step.old ? `Not live. Saved answer from ${step.service} at` : `Asked ${step.service} live at`} ${step.at}: ${step.note}` : step.covered ? `${/credits/.test(step.note) ? `${step.service || 'Web search'}: no search credits left` : `${step.service || 'A service'} did not answer`}, so ${step.covered} was asked.` : `Live check failed. ${step.job}: ${step.note}`)),
  ].filter(Boolean).join('\n');
}
