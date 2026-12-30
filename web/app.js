const $ = (id) => document.getElementById(id);
const form = $('ask');
const box = $('statement');
const marked = $('marked');
const result = $('result');

/** Builds elements from text only, so nothing from a page is ever run as code. */
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) if (value !== undefined) key in node ? (node[key] = value) : node.setAttribute(key, value);
  node.append(...kids.filter((kid) => kid !== null && kid !== undefined));
  return node;
}
const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const number = (n) => n.toLocaleString('en-GB');
const isQuestion = (text) => /\?\s*$/.test(text) || /^(what|which|who|when|where|why|how|is|are|does|do|can|should|will)\b/i.test(text);

/** Word by word: what left the old line, what arrived in the new one. */
export function compare(before, after) {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const parts = [];
  const add = (type, text) => { const last = parts.at(-1); last?.type === type ? (last.text += text) : parts.push({ type, text }); };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { add('same', a[i++]); j++; }
    else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) add('gone', a[i++]);
    else add('new', b[j++]);
  }
  // "365 days" to "5 years" is one change, not two with a space between them.
  const joined = [];
  for (let n = 0; n < parts.length; n++) {
    const part = parts[n];
    const last = joined.at(-1);
    if (part.type === 'same' && !part.text.trim() && last && last.type !== 'same' && parts[n + 1] && parts[n + 1].type !== 'same') {
      for (const type of ['gone', 'new']) { const own = joined.slice(-2).find((entry) => entry.type === type); if (own) own.text += part.text; }
      continue;
    }
    const pair = last && last.type !== 'same' ? joined.slice(-2).filter((entry) => entry.type !== 'same') : [];
    const own = pair.find((entry) => entry.type === part.type);
    if (part.type !== 'same' && own) own.text += part.text; else joined.push(part);
  }
  return joined;
}
function side(parts, keep) {
  const [tag, type] = keep === 'old' ? ['del', 'gone'] : ['ins', 'new'];
  return parts.filter((part) => part.type === 'same' || part.type === type)
    .map((part) => (part.type === 'same' || !part.text.trim() ? part.text : el(tag, {}, part.text)));
}

/** If one figure was swapped for another, write that correction into the statement itself. */
function correct(statement, was, now) {
  const figure = /\$?\d[\d,.]*\d?(?:\s?(?:KB|MB|GB|TB|ms|seconds?|minutes?|hours?|days?|million|billion|%))?/gi;
  const parts = compare(was, now);
  for (let n = 0; n < parts.length - 1; n++) {
    if (parts[n].type !== 'gone') continue;
    const next = parts.slice(n + 1, n + 3).find((part) => part.type === 'new');
    if (!next) continue;
    const old = parts[n].text.match(/[\d.,]+/)?.[0].replace(/[.,]+$/, '');
    if (!old) continue;
    for (const match of statement.matchAll(figure)) {
      if (match[0].replace(/[^\d.]/g, '').replace(/\.$/, '') !== old.replace(/,/g, '')) continue;
      const unit = match[0].replace(/^[\d.,\s$]+/, '');
      let fresh = next.text.replace(/[():,;|]+/g, ' ').trim().replace(/[.]+$/, '');
      if (/^[\d.,]+$/.test(fresh) && unit) fresh += ` ${unit}`;
      if (fresh.length > 24) return null;
      return [statement.slice(0, match.index), el('del', {}, match[0]), ' ', el('ins', {}, fresh), statement.slice(match.index + match[0].length)];
    }
  }
  return null;
}

function entry(when, content, links, className) {
  return el('li', { className }, el('span', { className: 'when' }, when), el('div', {}, el('p', {}, ...content), el('div', { className: 'proof' }, ...links)));
}
const now = (hit, content) => entry(hit.since ? `Since ${short(hit.since)}` : `Since ${short(hit.historyFrom)} or earlier`, content,
  [link(hit.url, `${hit.source}: ${hit.page}`), '. ', link(hit.proof.file, 'See the line in the source'), ...(hit.proof.edit ? [' or ', link(hit.proof.edit, 'the edit that made it')] : []), '.'], 'now');
const then = (was, content, first) => entry(was.from ? `${short(was.from)} to ${short(was.until)}` : `Until ${short(was.until)}`, content,
  [link(was.edit, 'See the edit that changed it'), '.'], 'then');

function reading(ours, page, count = 1) {
  if (!page || page < ours * 3) return null;
  const bar = (label, size, className) => {
    const fill = el('span');
    fill.style.width = `${Math.max((size / page) * 100, 0.2)}%`;
    return el('div', { className: `bar ${className}` }, el('span', {}, label), fill);
  };
  return el('div', { className: 'reading' },
    bar('This answer', ours, 'ours'), bar(count > 1 ? `The ${count} whole pages` : 'The whole page', page, ''),
    el('p', {}, `About ${number(ours)} tokens for your agent to read instead of about ${number(page)}.`));
}

const RULING = {
  still_true: () => 'Still true. The page says this today.',
  was_true: (data) => (data.was ? `Not any more. The docs changed on ${day(data.was.until)}.` : 'Not any more.'),
  mixed: (data) => `Careful. The docs changed on ${day(data.was.until)}, but they still give your figure in one place.`,
  says_otherwise: () => 'No. The page gives a different figure.',
  no_figure: () => 'There’s no figure to compare here, so read the closest line yourself.',
  not_found: () => 'We can’t find this on any page we read, so don’t count on it.',
};
function evidence(data) {
  const items = [];
  if (data.was && data.answer && data.was.next) {
    const parts = compare(data.was.line, data.answer.line);
    items.push(then(data.was, side(parts, 'old')), now(data.answer, side(parts, 'new')));
    if (data.stillSays) items.push(entry('Also says today', [data.stillSays.line], [link(data.stillSays.url, `${data.stillSays.source}: ${data.stillSays.page}`), '. ', link(data.stillSays.proof.file, 'See the line in the source'), '.'], 'also'));
  } else {
    if (data.was) items.push(then(data.was, [el('del', {}, data.was.line)]));
    if (data.answer) items.push(now(data.answer, [el('span', { className: 'mark' }, data.answer.line)]));
  }
  return items.length ? el('ul', { className: 'dated' }, ...items) : nothing(data);
}
/** How the statement itself looks once it has been checked. */
function markUp(statement, data) {
  if (data.verdict === 'was_true' && data.was?.next && data.answer) return correct(statement, data.was.line, data.answer.line) ?? [el('del', {}, statement)];
  if (data.verdict === 'was_true' || data.verdict === 'says_otherwise') return [el('del', { className: 'whole' }, statement)];
  if (data.verdict === 'still_true') return [statement];
  return [el('span', { className: 'unsure' }, statement)];
}
function showChecks(all) {
  const count = (...names) => all.filter(({ data }) => names.includes(data.verdict)).length;
  const wrong = count('was_true', 'says_otherwise');
  const careful = count('mixed');
  const unknown = count('not_found', 'no_figure');
  let summary = RULING[all[0].data.verdict](all[0].data);
  if (all.length > 1) {
    const bits = [];
    if (wrong) bits.push(`${wrong} of ${all.length} sentences ${wrong === 1 ? 'is' : 'are'} out of date or wrong`);
    if (careful) bits.push(`${careful} ${careful === 1 ? 'needs' : 'need'} care`);
    if (unknown) bits.push(`${unknown} can’t be settled`);
    summary = bits.length ? `${bits.join(', ')}.` : `All ${all.length} sentences are still true.`;
  }
  marked.replaceChildren(...all.flatMap(({ statement, data }, n) => [n ? ' ' : '', ...markUp(statement, data)]));
  marked.hidden = false;
  box.hidden = true;
  const ours = all.reduce((sum, { data }) => sum + data.size, 0);
  const pages = new Map(all.filter(({ data }) => data.answer).map(({ data }) => [data.answer.url, data.pageSize]));
  return [el('p', { className: 'verdict' }, summary),
    ...all.map(({ statement, data }) => el('div', { className: 'one' }, el('p', { className: 'said' }, statement), all.length > 1 ? el('p', { className: 'ruling' }, RULING[data.verdict](data)) : null, evidence(data))),
    reading(ours, [...pages.values()].reduce((sum, size) => sum + size, 0), pages.size)];
}
function showFind(data) {
  if (data.status === 'not_found') return [el('p', { className: 'verdict' }, 'We don’t have a line that answers this.'), nothing(data)];
  const { answer } = data;
  const items = [now(answer, [el('span', { className: 'mark' }, answer.line)])];
  if (answer.was[0]) {
    const parts = compare(answer.was[0].line, answer.line);
    items.unshift(then(answer.was[0], side(parts, 'old')));
  }
  return [el('p', { className: 'verdict' }, answer.was[0] ? `This is today’s line. The docs changed it on ${day(answer.was[0].until)}.` : 'This is today’s line.'), el('ul', { className: 'dated' }, ...items), reading(data.size, data.pageSize)];
}
function nothing(data) {
  return el('div', {},
    el('p', { className: 'help' }, data.missing?.length ? `No single line covers: ${data.missing.join(', ')}.` : 'Nothing close enough turned up.'),
    el('p', { className: 'help' }, 'Name the product and the setting, such as “Workers memory limit”. If you did, the docs we read may not say it.'),
    data.closest?.line ? el('p', { className: 'help' }, `The closest line we found: “${data.closest.line.slice(0, 260)}” on `, link(data.closest.url, data.closest.page), '.')
      : data.closest ? el('p', { className: 'help' }, 'The closest page is ', link(data.closest.url, data.closest.page), '.') : null);
}

/** One sentence at a time, without cutting at "v1.2" or "Next.js". */
const sentences = (text) => text.split(/(?<=[.!?])\s+(?=[A-Z@a-z])|\n+/).map((part) => part.trim()).filter((part) => /\w{2}/.test(part)).slice(0, 10);

async function call(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout(25_000) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { plain: true });
  return data;
}

let turn = 0;
async function ask(text) {
  const mine = ++turn;
  box.hidden = false;
  marked.hidden = true;
  $('go').disabled = true;
  result.setAttribute('aria-busy', 'true');
  const wait = setTimeout(() => result.replaceChildren(...[70, 95, 82].map((width) => { const line = el('div', { className: 'waiting' }); line.style.width = `${width}%`; return line; })), 120);
  try {
    const parts = sentences(text);
    if (!parts.length) throw Object.assign(new Error('Write a full sentence, such as “Workers have a memory limit of 128 MB”.'), { plain: true });
    const shown = parts.length === 1 && isQuestion(parts[0])
      ? showFind(await call(`/api/find?q=${encodeURIComponent(parts[0])}`))
      : showChecks.bind(null, await Promise.all(parts.map(async (statement) => ({ statement, data: await call(`/api/check?claim=${encodeURIComponent(statement.slice(0, 400))}`) }))));
    if (mine !== turn) return;
    clearTimeout(wait);
    result.replaceChildren(...(typeof shown === 'function' ? shown() : shown).filter(Boolean));
  } catch (error) {
    if (mine !== turn) return;
    clearTimeout(wait);
    result.replaceChildren(el('p', { className: 'verdict' }, 'The check didn’t go through.'), el('p', { className: 'help' }, error.plain ? error.message : 'The engine didn’t answer. Check your connection, then press “Check it” again.'));
  } finally {
    if (mine === turn) { $('go').disabled = false; result.setAttribute('aria-busy', 'false'); }
  }
}

const fit = () => { form.className = `ask ${box.value.length > 260 ? 'longer' : box.value.length > 75 ? 'long' : ''}`; box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; };
function set(statement, scroll) {
  box.value = statement;
  box.hidden = false;
  marked.hidden = true;
  fit();
  if (scroll) window.scrollTo({ top: 0 });
  const next = new URL(location.href);
  next.searchParams.set('s', statement);
  history.replaceState(null, '', next);
  ask(statement);
}
box.addEventListener('input', fit);
window.addEventListener('resize', fit);
box.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); } });
marked.addEventListener('click', () => { marked.hidden = true; box.hidden = false; fit(); box.focus(); box.select(); });
form.addEventListener('submit', (event) => { event.preventDefault(); const text = box.value.trim(); if (text) set(text); else box.focus(); });

const TRIES = ['Turbopack maxMergeChunkSize defaults to 200000', 'What replaced middleware in Next.js?', 'Workers can run on 3 toasters'];
$('tries').append(...TRIES.map((text) => el('button', { type: 'button', onclick: () => set(text) }, text)));
$('command').textContent = `claude mcp add --transport http still-true ${location.origin}/mcp`;
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('command').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('command')); $('copy').textContent = 'Selected'; }
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 1800);
});

document.fonts?.ready.then(fit);
fit();
const first = new URLSearchParams(location.search).get('s');
if (first) box.value = first.slice(0, 1200);
fit();
ask(box.value);

fetch('/api/about').then((response) => (response.ok ? response.json() : Promise.reject())).then((about) => {
  const names = about.sources.map((source) => source.name);
  $('lately').replaceChildren(...about.recent.map((change) => el('li', {}, el('button', { type: 'button', onclick: () => set(change.before, true) },
    el('span', { className: 'when' }, short(change.on)),
    el('span', {}, el('span', { className: 'said' }, ...compare(change.before, change.after).map((part) => (part.type === 'same' || !part.text.trim() ? part.text : el(part.type === 'gone' ? 'del' : 'ins', {}, part.text)))), el('span', { className: 'where' }, `${change.source}: ${change.page}`))))));
  $('reads').textContent = `Checks against ${number(about.pages)} pages of docs from ${names.slice(0, -1).join(', ')} and ${names.at(-1)}, with every edit since January 2025.`;
  $('covers').textContent = `${number(about.pages)} pages of public docs from ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  $('history').textContent = `It dates a change by the day the docs were edited, not the day the product changed. It last read them on ${day(about.sources[0].readOn)}.`;
  $('credit').replaceChildren('Quotes come from public documentation under open licences: ', ...about.sources.flatMap((source, n) => [n ? ', ' : '', link(`https://github.com/${source.repo}`, source.name), ` (${source.licence})`]), '. Still True isn’t connected to any of them.');
}).catch(() => { $('lately').replaceChildren(el('li', { className: 'wait' }, 'The latest edits didn’t load. Reload the page to try again.')); });
