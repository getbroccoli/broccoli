import { portFilterOf, type RecordListFilter } from "@getbroccoli/web-sdk/pages";
import { createContext } from "react";

/** Clears a list's selection when a call from its bulk actions succeeds. */
export const ClearBulkSelection = createContext<(() => void) | null>(null);

/** The selection to clear for each dialog opened from a bulk action, keyed by its open path. */
export const BulkDialogs = createContext<Map<string, () => void> | null>(null);

/** Identifies the list's membership independently of its display and page position. */
export function bulkScopeOf({
  recordType,
  filter,
}: {
  recordType: string;
  filter: readonly RecordListFilter[];
}): string {
  const clauses = filter.map((clause) => JSON.stringify(portFilterOf(clause))).sort();
  return JSON.stringify([recordType, clauses]);
}

/** Restores the draft before clearing picks that the draft may also hold. */
export function completeBulkDialog(restore?: () => void, clear?: () => void): void {
  restore?.();
  clear?.();
}
