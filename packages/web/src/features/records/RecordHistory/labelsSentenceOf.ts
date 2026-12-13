import { type MessageKey, t } from "@/i18n";

/** One label's change in a history line: the name it gained, or the one it lost. */
type LabelChange = { oldValue: string | null; newValue: string | null };

/** The history field a record's labels change: one change per label added or removed. */
const LABELS_FIELD = "labels";

/**
 * The sentence for the labels a line added or removed; null for a line of any other field, and for
 * the older lines that stored both name lists as JSON.
 */
export function labelsSentenceOf(
  changes: readonly ({ field: string } & LabelChange)[],
): string | null {
  if (!changes.every(({ field }) => field === LABELS_FIELD)) return null;
  const added = changes.flatMap(({ oldValue, newValue }) =>
    oldValue === null && newValue !== null ? [newValue] : [],
  );
  const removed = changes.flatMap(({ oldValue, newValue }) =>
    newValue === null && oldValue !== null ? [oldValue] : [],
  );
  const sentences = [
    sentenceOf(added, "records.history.labelAdded", "records.history.labelsAdded"),
    sentenceOf(removed, "records.history.labelRemoved", "records.history.labelsRemoved"),
  ].filter((sentence) => sentence !== null);
  return sentences.length > 0 ? sentences.join(" and ") : null;
}

/** One sentence for the labels a line added or removed; null for none. */
function sentenceOf(names: string[], one: MessageKey, many: MessageKey): string | null {
  if (names.length === 0) return null;
  return names.length === 1 ? t(one, { names: names[0]! }) : t(many, { names: names.join(", ") });
}
