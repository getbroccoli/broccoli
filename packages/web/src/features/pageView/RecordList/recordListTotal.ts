/** A list's known total for a membership and the live revision it was read at; null means no port count. */
export type HeldRecordListTotal = { membership: string; revision: number; total: number | null };

/** Whether a list waits for its access reset to settle before hiding its total ends. */
export function resetPendingOf(reset: number, settled: number): boolean {
  return settled < reset;
}

/** What a list's last read was told: the live revision, the access reset and whether one is underway. */
export type ListReadState = { revision: number; reset: number; resetting: boolean };

/** Whether a list reads again: a new live revision or a settled access reset, and no reset underway. */
export function listReadsAgain(previous: ListReadState, next: ListReadState): boolean {
  if (next.resetting) return false;
  return previous.revision !== next.revision || previous.reset !== next.reset || previous.resetting;
}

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
