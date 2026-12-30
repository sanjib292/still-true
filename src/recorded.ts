import { existsSync, readFileSync } from 'node:fs';
import type { Live } from './checker.ts';

/**
 * Real answers to the statements people are most likely to try, saved with the time they were
 * given. They are used when the page opens, so that a visit spends no credits, and when a live service
 * does not answer. They always say they are saved, and from when.
 */
export type Recorded = Record<string, Live>;
export const EXAMPLES = [
  'express 4.17.1 has no known vulnerabilities',
  'Workers can run on 3 toasters',
  'A Worker on the paid plan can be up to 10 MB.',
  'The latest version of Next.js is 16.4.',
  'lodash 4.17.20 has no known vulnerabilities.',
  'An S3 object can be up to 5 TB',
  'AWS Lambda functions time out after 15 minutes at most',
  'SQS messages can be up to 256 KB',
  'Shopify products are limited to 100 variants each',
];
export const nameOf = (statement: string): string => statement.toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();

export function loadRecorded(file = new URL('../data/recorded.json', import.meta.url)): Recorded {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Recorded) : {};
}

export const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const complete = (live: Live): boolean => live.steps.length > 0 && live.steps.every((step) => step.ok || step.covered);

const savedDay = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** The saved answer to a statement, if we have one. */
export function savedAnswer(statement: string, recorded: Recorded, savedFor: Live['savedFor']): Live | null {
  const kept = Object.hasOwn(recorded, nameOf(statement)) ? recorded[nameOf(statement)] : undefined;
  if (!kept?.steps.length) return null;
  const saved = kept.steps.map((step) => step.at).sort()[0] as string;
  return { ...kept, saved, ...(savedFor ? { savedFor } : {}), summary: kept.summary && `Saved answer from ${savedDay(saved)}: ${kept.summary}`, steps: kept.steps.map((step) => ({ ...step, old: true })) };
}
const WRONG = new Set(['was_true', 'says_otherwise']);
const agree = (live: Live, kept: Live): boolean => (live.verdict === kept.verdict || (WRONG.has(live.verdict ?? '') && WRONG.has(kept.verdict ?? ''))) && live.swap?.to === kept.swap?.to;
/** The live answer, or the saved one when a service failed and we have one. */
export function orSaved(live: Live, statement: string, recorded: Recorded): Live {
  const direct = live.steps.some((step) => step.direct);
  if (!live.steps.length || (complete(live) && !direct)) return live;
  const kept = savedAnswer(statement, recorded, live.steps.some((step) => !step.ok && /credits/i.test(step.note)) ? 'credits' : 'failure');
  // The maker's page, read just now, gives no day of the change. The saved answer does, so it is shown if both agree.
  return kept && (!direct || agree(live, kept)) ? kept : live;
}
