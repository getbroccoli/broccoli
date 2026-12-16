import { searchWordsOf } from "./searchQueryOf";

export type TitleHighlightPart = { text: string; matched: boolean };

/** Splits a title into runs matched by any search word, ignoring case as literal substrings. */
export function titleHighlightOf(title: string, search: string | undefined): TitleHighlightPart[] {
  if (!title) return [];
  const words = [...new Set(searchWordsOf(search))].sort((a, b) => b.length - a.length);
  if (words.length === 0) return [{ text: title, matched: false }];
  const pattern = new RegExp(words.map(escapeRegExp).join("|"), "giu");
  const parts: TitleHighlightPart[] = [];
  let at = 0;
  for (const match of title.matchAll(pattern)) {
    const index = match.index ?? at;
    if (index > at) parts.push({ text: title.slice(at, index), matched: false });
    parts.push({ text: match[0], matched: true });
    at = index + match[0].length;
  }
  if (at < title.length) parts.push({ text: title.slice(at), matched: false });
  return parts;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
