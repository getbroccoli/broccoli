/**
 * A record's done and total as counts, a missing or negative value counting 0, and done's share
 * of the total in percent: at most 100, and 0 of a total of 0.
 */
export function progressOf(done: unknown, total: unknown) {
  const doneCount = countOf(done);
  const totalCount = countOf(total);
  const share = totalCount === 0 ? 0 : Math.min(100, (doneCount / totalCount) * 100);
  return { done: doneCount, total: totalCount, share };
}

function countOf(value: unknown): number {
  return typeof value === "number" && value > 0 ? value : 0;
}
