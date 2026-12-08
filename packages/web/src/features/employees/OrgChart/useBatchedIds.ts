import { useEffect, useState } from "react";

import { nextMounted } from "./orgChartBatch";

/** Cards mounted per animation frame: 40 keeps one batch well under the 200 ms a press may take. */
const BATCH_SIZE = 40;

/** The ids mounted so far, and the shown set they were mounted for. */
type MountedBatch = {
  shownIds: readonly string[];
  mounted: ReadonlySet<string>;
};

/**
 * The shown ids to mount now: the first batch with the change's own render, then one more batch per
 * animation frame. A card still shown stays mounted, and one no longer shown is forgotten.
 */
export function useBatchedIds(shownIds: readonly string[]): ReadonlySet<string> {
  const [batch, setBatch] = useState<MountedBatch>(() => mountFirstBatch(shownIds));
  let current = batch;
  if (batch.shownIds !== shownIds) {
    current = mountFirstBatch(shownIds, batch.mounted);
    // A render-phase update re-renders at once, so the first batch commits with the change.
    setBatch(current);
  }
  useEffect(() => {
    if (current.mounted.size === current.shownIds.length) return;
    const frame = requestAnimationFrame(() => setBatch(addNextBatch));
    return () => cancelAnimationFrame(frame);
  }, [current]);
  return current.mounted;
}

/** The ids to mount when the shown set changes: the ones still mounted plus the first new batch. */
function mountFirstBatch(
  shownIds: readonly string[],
  mounted: ReadonlySet<string> = new Set(),
): MountedBatch {
  return { shownIds, mounted: new Set(nextMounted(shownIds, mounted, BATCH_SIZE)) };
}

/** Adds the next batch of shown ids, or returns the same batch once every shown id is mounted. */
function addNextBatch(batch: MountedBatch): MountedBatch {
  const mounted = nextMounted(batch.shownIds, batch.mounted, BATCH_SIZE);
  if (mounted.length === batch.mounted.size) return batch;
  return { shownIds: batch.shownIds, mounted: new Set(mounted) };
}
