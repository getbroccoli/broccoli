import type { ApolloCache } from "@apollo/client";
import type { ComponentType } from "react";

/** The person a module's tab is about, as the panel knows them before reading the module's data. */
export interface PersonTabPerson {
  id: string;
  firstName: string;
}

/** A module's tab in a person's panel, after Overview; its component reads its own data. */
export interface PersonTabPart {
  /**
   * The tab's name in the panel's `tab` search parameter. `overview`, `documents`, `terms` and
   * `history` are the panel's own, and no two modules may use one id.
   */
  id: string;
  /** The tab strip's label. */
  label: string;
  /**
   * Whether the panel shows the tab, read on each render. Read only what decides visibility, such as
   * whether the viewer may see any of it: `Component` reads what it shows when the tab mounts.
   * Undefined while that is still being read, so the tabs appear together instead of moving.
   */
  useShown: (person: PersonTabPerson) => boolean | undefined;
  Component: ComponentType<{ employee: PersonTabPerson }>;
}

/**
 * What removing a person leaves behind in a module, shown in the dialog that asks to remove them.
 * It reads its own data once that dialog opens, warns, and shows nothing when there is nothing to
 * warn about; it can't stop the removal.
 */
export type PersonRemovalPart = ComponentType<{ employee: PersonTabPerson }>;

/** How a module drops what it cached about a person, after a change to them that can change it or their removal. */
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
