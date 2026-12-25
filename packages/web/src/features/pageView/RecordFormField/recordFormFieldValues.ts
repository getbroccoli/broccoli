/**
 * The number a typed draft commits, null for an empty one, or undefined when it commits nothing:
 * text that is no number, or the value the record already holds.
 */
export function numberCommit(draft: string, current: number | null): number | null | undefined {
  const text = draft.trim();
  if (text === "") return current === null ? undefined : null;
  const number = Number(text);
  if (!Number.isFinite(number)) return undefined;
  return number === current ? undefined : number;
}
