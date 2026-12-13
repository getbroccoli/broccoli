/** One label's change in a history line: the name it gained, or the one it lost. */
type LabelChange = { oldValue: string | null; newValue: string | null };

/** The names a history line added and removed, each still its own name rather than part of a sentence. */
export interface LabelNames {
  added: string[];
  removed: string[];
}

/** The history field a record's labels change: one change per label added or removed. */
const LABELS_FIELD = "labels";

/**
 * The labels a line added and removed; null for a line of any other field, and for the older lines
 * that stored both name lists as JSON.
 */
export function labelsSentenceOf(
  changes: readonly ({ field: string } & LabelChange)[],
): LabelNames | null {
  if (!changes.every(({ field }) => field === LABELS_FIELD)) return null;
  const added = changes.flatMap(({ oldValue, newValue }) =>
    oldValue === null && newValue !== null ? [newValue] : [],
  );
  const removed = changes.flatMap(({ oldValue, newValue }) =>
    newValue === null && oldValue !== null ? [oldValue] : [],
  );
  return added.length > 0 || removed.length > 0 ? { added, removed } : null;
}
