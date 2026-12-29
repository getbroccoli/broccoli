import type {
  PersonCachePart,
  PersonHistoryPart,
  PersonRemovalPart,
  PersonTabPart,
} from "@getbroccoli/web-sdk/people";
import type { EmploymentTermsPart, MoveFacts, TermsMove } from "@getbroccoli/web-sdk/terms";

import { extensionPoint } from "@/lib/modules";

/** Modules' tabs in a person's panel, after Overview; a tab shows only for the people its hook names. */
export const personTabs = extensionPoint<readonly PersonTabPart[]>("a person's tabs");

/** Modules' warnings in the dialog that asks to remove a person. */
export const personRemovalParts = extensionPoint<PersonRemovalPart>("removing a person");

/** How each module drops what it cached about a person, after a change to them that can change it. */
export const personCacheParts = extensionPoint<PersonCachePart>("a person's cache");

/** Modules' lines in a person's history. */
export const personHistoryParts = extensionPoint<PersonHistoryPart>("a person's history");

/** Modules' rows on a person's Employment terms tab, with their edit and what a move does to them. */
export const employmentTermsParts = extensionPoint<EmploymentTermsPart>(
  "a person's Employment terms tab",
);

/** What a terms move does to each enabled module's settings, for its save line. */
export function useModuleMoveFacts(move: TermsMove | null): MoveFacts[] {
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  return employmentTermsParts.useParts().map((part) => part.useMoveFacts(move));
}

/** What enabled modules say a change to a person's terms or week from a date does to them. */
export function useModuleSaveNotes() {
  const parts = employmentTermsParts.useParts();
  return (change: { firstName: string; startDate: string; today: string }) =>
    parts.flatMap(({ saveNote }) => saveNote?.(change) ?? []);
}
