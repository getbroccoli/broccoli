import { createContext } from "react";

/** Clears a list's selection when a call from its bulk actions succeeds. */
export const ClearBulkSelection = createContext<(() => void) | null>(null);

/** The selection to clear for each dialog opened from a bulk action, keyed by its open path. */
export const BulkDialogs = createContext<Map<string, () => void> | null>(null);
