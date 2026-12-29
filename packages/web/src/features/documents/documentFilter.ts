import { fieldFilterOf, type FilterChip } from "@getbroccoli/web-sdk/ui";

/** What the filter chips ask of a document list, as the API's DocumentFilter names it. */
export type ChosenDocumentFilter = {
  categories?: string[];
  excludedCategories?: string[];
  labelIds?: string[];
  excludedLabelIds?: string[];
  /** True for documents without a label, false for those with one. */
  unlabelled?: boolean;
};

/** The filter for the chips whose value is ready; chips on one field that list values add up. */
export function documentFilterOf(chips: readonly FilterChip[]): ChosenDocumentFilter {
  const conditions = chips.flatMap((chip) => fieldFilterOf(chip) ?? []);
  const listed = (field: string, list: "inJson" | "notInJson") => {
    const values = conditions
      .filter((condition) => condition.field === field)
      .flatMap((condition) => condition[list] ?? [])
      .filter((value) => typeof value === "string");
    return values.length ? values : undefined;
  };
  const emptyOf = (field: string) =>
    conditions.find((condition) => condition.field === field && condition.isEmpty !== undefined)
      ?.isEmpty;
  return {
    // Every document has a category, so "is empty" matches none.
    categories: emptyOf("category") ? [] : listed("category", "inJson"),
    excludedCategories: listed("category", "notInJson"),
    labelIds: listed("labels", "inJson"),
    excludedLabelIds: listed("labels", "notInJson"),
    unlabelled: emptyOf("labels"),
  };
}

/** Whether the filter asks for anything. */
export function isFiltering(filter: ChosenDocumentFilter): boolean {
  return Object.values(filter).some((asked) => asked !== undefined);
}

/** Whether a document already loaded matches the filter's labels, as the API would decide. */
export function matchesLabels(
  document: { labels: readonly { id: string }[] },
  { labelIds, excludedLabelIds, unlabelled }: ChosenDocumentFilter,
): boolean {
  const holdsAny = (ids: readonly string[]) => document.labels.some(({ id }) => ids.includes(id));
  return (
    (!labelIds || holdsAny(labelIds)) &&
    !(excludedLabelIds && holdsAny(excludedLabelIds)) &&
    (unlabelled === undefined || (document.labels.length === 0) === unlabelled)
  );
}
