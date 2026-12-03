import type { ApolloCache } from "@apollo/client";
import type { ComponentType } from "react";

/** A module's part of a person's overview, under their key facts; it reads its own data. */
export type PersonOverviewPart = ComponentType<{ employee: { id: string; firstName: string } }>;

/** How a module drops what it cached about a person, after a change to them that can change it. */
export type PersonCachePart = (cache: ApolloCache, employeeId: string) => void;

/** A module's lines in a person's history. */
export interface PersonHistoryPart {
  /** The fields it writes, which belong with the person's employment terms; `x.*` covers each `x.` field. */
  fields: string[];
  /** How a change to one of them reads after its author; null for a field it does not write. */
  changedAs: (change: HistoryChange) => string | null;
}

/** One field's change in a history line, with the names the server gave its old and new values. */
export interface HistoryChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  oldLabel?: string | null;
  newLabel?: string | null;
}
