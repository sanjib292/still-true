import { existsSync, readFileSync } from 'node:fs';
import type { Live } from './checker.ts';

/**
 * Real answers to the statements people are most likely to try, saved with the time they were
 * given. They are used only when a live service does not answer, and always say they are saved.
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

/** The live answer, or the saved one when a service failed and we have one. */
export function orSaved(live: Live, statement: string, recorded: Recorded): Live {
  const kept = Object.hasOwn(recorded, nameOf(statement)) ? recorded[nameOf(statement)] : undefined;
  if (!kept || !live.steps.length || complete(live)) return live;
  const saved = kept.steps.map((step) => step.at).sort()[0] as string;
  return { ...kept, saved, summary: kept.summary && `Saved answer from ${day(saved)}: ${kept.summary}`, steps: kept.steps.map((step) => ({ ...step, old: true })) };
}
