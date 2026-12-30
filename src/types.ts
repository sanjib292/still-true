import type { Line, Past } from './history.ts';

export interface SourceInfo {
  id: string; name: string; repo: string; licence: string;
  /** The exact commit the pages were read from. */
  head: string;
  /** Lines older than this day are dated "on or before". */
  historyFrom: string;
  readOn: string;
}
export interface PageRecord {
  url: string; path: string; title: string; description: string;
  updated: string | null; chars: number; lines: Line[]; gone: Past[];
}
export interface IndexFile { source: SourceInfo; pages: PageRecord[] }
