import { searchWordsOf } from "@getbroccoli/web-sdk/pages";

/** The most matched runs a title renders, so dense searches keep a bounded number of marks. */
export const MAX_TITLE_HIGHLIGHTS = 12;

export type TitleHighlightPart = { text: string; matched: boolean };

/** Splits a title into runs matched by any search word, ignoring case as literal substrings. */
export function titleHighlightOf(title: string, search: string | undefined): TitleHighlightPart[] {
  if (!title) return [];
  const words = [...new Set(searchWordsOf(search))].sort((a, b) => b.length - a.length);
  if (words.length === 0) return [{ text: title, matched: false }];
  const pattern = new RegExp(words.map(escapeRegExp).join("|"), "giu");
  const ranges: [number, number][] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(title)) !== null) {
    const start = match.index;
    ranges.push([start, start + match[0].length]);
    pattern.lastIndex = start + 1;
  }
  const parts: TitleHighlightPart[] = [];
  let at = 0;
  for (const [start, end] of mergeRanges(ranges).slice(0, MAX_TITLE_HIGHLIGHTS)) {
    if (start > at) parts.push({ text: title.slice(at, start), matched: false });
    parts.push({ text: title.slice(start, end), matched: true });
    at = end;
  }
  if (at < title.length) parts.push({ text: title.slice(at), matched: false });
  return parts;
}

/** Merges overlapping and adjacent ranges into sorted, non-overlapping ones. */
function mergeRanges(ranges: readonly [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
