/** A list's known total for a membership and the live revision it was read at; null means no port count. */
export type HeldRecordListTotal = { membership: string; revision: number; total: number | null };

/** The key of a list's rows request, including its cursor and live revision. */
export function totalRequestKeyOf(
  queryKey: string,
  after: string | null,
  revision: number,
): string {
  return JSON.stringify([queryKey, after, revision]);
}

/** Whether a list asks for its total: it holds none for this membership and live revision. */
export function asksTotalOf(
  held: HeldRecordListTotal | undefined,
  membership: string,
  revision: number,
): boolean {
  return !(held?.membership === membership && held.revision === revision);
}
