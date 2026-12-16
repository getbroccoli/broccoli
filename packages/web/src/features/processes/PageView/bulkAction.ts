import { portFilterOf, type RecordListFilter } from "@getbroccoli/web-sdk/pages";
import type { FieldFilter } from "@getbroccoli/web-sdk/ui";
import { createContext } from "react";

/** Clears a list's selection when a call from its bulk actions succeeds. */
export const ClearBulkSelection = createContext<(() => void) | null>(null);

/** Keeps the actions from showing while their list's new rows load. */
export const BulkActionsDisabled = createContext(false);

/** The selection to clear for each dialog opened from a bulk action, keyed by its open path. */
export const BulkDialogs = createContext<Map<string, () => void> | null>(null);

/** Identifies the list's membership independently of its display and page position. */
export function bulkScopeOf({
  recordType,
  filter,
  chips = [],
  search,
}: {
  recordType: string;
  filter: readonly RecordListFilter[];
  /** Viewer filter chips, which narrow the list under its own filter. */
  chips?: readonly FieldFilter[];
  /** The list's word search, which narrows what select all matches. */
  search?: string;
}): string {
  const clauses = filter.map((clause) => JSON.stringify(portFilterOf(clause))).sort();
  const chipClauses = chips.map((chip) => JSON.stringify(chip)).sort();
  return JSON.stringify([recordType, clauses, chipClauses, search ?? null]);
}
