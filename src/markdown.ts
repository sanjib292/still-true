import { squash } from './text.ts';

export type Kind = 'text' | 'row' | 'item' | 'code';

/** The smallest piece of a page that can answer a question by itself. */
export interface Piece {
  kind: Kind;
  text: string;
  headings: string[];
  line: number;
}

export interface Page { title: string; description: string; pieces: Piece[] }

/** Removes what a reader of the finished page would never see. */
export function visible(source: string): string {
  const blank = (match: string): string => match.replace(/[^\n]/g, '');
  return source
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, blank)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '');
}

export function plain(markdown: string): string {
  // Code spans are set aside first, so `<button>` is text and not a tag.
  const spans: string[] = [];
  const held = markdown.replace(/(`+)(.+?)\1/g, (_, __, code: string) => `\u0001${spans.push(code.trim()) - 1}\u0001`);
  return squash(
    held
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/?[A-Za-z][^>]*>/g, '')
      .replace(/\{\{[<%].*?[>%]\}\}/g, '')
      .replace(/\{\s*["'`]([^"'`]*)["'`]\s*\}/g, '$1')
      .replace(/\[\^[^\]]+\]/g, '')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(?<![\w*])[*_]([^*_]+)[*_](?![\w*])/g, '$1')
      .replace(/`+/g, '')
      .replace(/\\([\\`*_{}[\]()#+\-.!<>|])/g, '$1')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\u0001(\d+)\u0001/g, (_, n: string) => spans[Number(n)] ?? ''),
  );
}

/** Splits prose into sentences, but not inside "e.g." or "v1.2". */
export function sentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z"'(])/);
  const out: string[] = [];
  for (const part of parts) {
    const previous = out.at(-1);
    const continues = /^(This|That|These|Those|It|They|However|Otherwise|Instead|Then|Therefore|For example|Such)\b/.test(part);
    if (previous !== undefined && (/\b(e\.g|i\.e|etc|vs|approx|Dr|Mr|No)\.$/.test(previous) || (continues && previous.length + part.length < 320))) {
      out[out.length - 1] = `${previous} ${part}`;
    } else out.push(part);
  }
  return out.filter((part) => /[A-Za-z0-9]/.test(part));
}

const cells = (row: string): string[] =>
  row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(plain);

export function parse(source: string): Page {
  const lines = visible(source).split('\n');
  const page: Page = { title: '', description: '', pieces: [] };
  let start = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      const front = lines.slice(1, end);
      const field = (name: string): string => {
        const line = front.find((entry) => entry.startsWith(`${name}:`));
        return line ? plain(line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '')) : '';
      };
      page.title = field('title');
      page.description = field('description').replace(/^[>|]-?$/, '');
      start = end + 1;
    }
  }

  const headings: string[] = [];
  let prose: string[] = [];
  let proseLine = 0;
  let proseKind: Kind = 'text';
  let lead = '';

  const push = (kind: Kind, text: string, line: number): void => {
    if (text.length > 1 && text.length < 1500) page.pieces.push({ kind, text, headings: headings.filter(Boolean), line });
  };
  const flush = (): void => {
    if (!prose.length) return;
    const text = plain(prose.join(' '));
    if (proseKind === 'item') push('item', lead && !/[.!?]$/.test(text) && lead.length < 160 ? `${lead} ${text}` : text, proseLine);
    else {
      for (const sentence of sentences(text)) push('text', sentence, proseLine);
      lead = text.endsWith(':') ? sentences(text).at(-1) ?? '' : '';
    }
    prose = [];
  };

  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim().replace(/^(>\s?)+(\[![A-Z]+\])?/, '').trim();
    const fence = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fence) {
      flush();
      const mark = fence[1] as string;
      const body: string[] = [];
      const at = i + 1;
      while (++i < lines.length && !(lines[i] ?? '').trim().startsWith(mark)) body.push(lines[i] ?? '');
      push('code', body.join('\n').trim(), at);
      continue;
    }
    if (!trimmed) { flush(); continue; }
    if (/^(import|export)\s.*(from\s+['"]|=)/.test(trimmed) || /^:::|^\{\{[<%].*[>%]\}\}$|^<\/?[A-Za-z][^>]*>$/.test(trimmed)) { flush(); continue; }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      lead = '';
      const depth = (heading[1] as string).length;
      const name = plain((heading[2] as string).replace(/\{\s*#.*?\}|\{\/\*.*$/g, ''));
      if (depth === 1 && !page.title) page.title = name;
      headings.length = Math.min(headings.length, depth - 1);
      while (headings.length < depth - 1) headings.push('');
      headings.push(name);
      continue;
    }
    if (trimmed.includes('|') && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test((lines[i + 1] ?? '').trim())) {
      flush();
      const head = cells(trimmed);
      i += 2;
      while (i < lines.length && (lines[i] ?? '').includes('|')) {
        const row = cells(lines[i] ?? '');
        const text = row.map((cell, n) => (cell ? (head[n] && /\w/.test(head[n]) ? `${head[n]}: ${cell}` : cell) : '')).filter(Boolean).join(' | ');
        push('row', text, i + 1);
        i++;
      }
      i--;
      continue;
    }
    const item = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(trimmed);
    if (item) {
      flush();
      proseKind = 'item';
      proseLine = i + 1;
      prose = [item[1] as string];
      continue;
    }
    if (!prose.length) { proseLine = i + 1; proseKind = 'text'; }
    prose.push(trimmed);
  }
  flush();
  if (!page.title) page.title = page.pieces[0]?.headings[0] ?? '';
  return page;
}
