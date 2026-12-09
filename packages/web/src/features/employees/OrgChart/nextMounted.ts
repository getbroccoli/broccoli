/**
 * The ids to mount now: every shown id already mounted, in shown order, plus the first batchSize
 * not yet mounted. Ids no longer shown are left out, so a later Expand all batches again.
 */
export function nextMounted(
  shownIds: readonly string[],
  mounted: ReadonlySet<string>,
  batchSize: number,
): string[] {
  const next: string[] = [];
  let added = 0;
  for (const id of shownIds) {
    if (mounted.has(id)) {
      next.push(id);
    } else if (added < batchSize) {
      next.push(id);
      added += 1;
    }
  }
  return next;
}
