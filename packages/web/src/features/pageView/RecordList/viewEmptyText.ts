import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { type DeclaredListView, resolveListViewTabs } from "./personalListViews";
import { sameFilters } from "./unsavedListView";

/** What the open view says without rows, until the viewer searches it or changes its filter. */
export function viewEmptyTextOf(
  declared: DeclaredListView | undefined,
  { search, chips }: { search?: string; chips: readonly FilterChip[] },
  chipFields: readonly FilterField[],
): string | undefined {
  if (!declared?.empty || search) return undefined;
  const [asDeclared] = resolveListViewTabs([declared], [], chipFields, true);
  return asDeclared && sameFilters(chips, asDeclared.chips) ? declared.empty : undefined;
}
