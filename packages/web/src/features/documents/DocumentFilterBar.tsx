import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import { FilterBar, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { COLOUR_CLASSES, useLabels } from "@/features/labels";
import { t } from "@/i18n";
import { filterBarText } from "@/lib/filterBarText";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

type Props = {
  query: string | undefined;
  onQueryChange: (query: string | undefined) => void;
  chips: readonly FilterChip[];
  onChipsChange: (chips: FilterChip[]) => void;
  /** The categories to filter by; left out where the list stays in one or the company has none. */
  categories?: readonly { key: string; name: string }[];
  /** The toolbar's right side. */
  trailing?: ReactNode;
};

/** The app's filter field for documents: a search by name, their Labels and maybe their Category. */
export function DocumentFilterBar({
  query,
  onQueryChange,
  chips,
  onChipsChange,
  categories,
  trailing,
}: Props) {
  const labels = useLabels().data?.labels ?? [];
  const fields: FilterField[] = [
    ...(categories
      ? [
          {
            name: "category",
            label: t("documents.list.category"),
            kind: "choice" as const,
            options: categories.map(({ key, name }) => ({ id: key, label: name })),
          },
        ]
      : []),
    {
      name: "labels",
      label: t("documents.list.labels"),
      // A choice also offers "is empty", which finds the documents without a label.
      kind: "choice",
      options: labels.map(({ id, name, colour }) => ({
        id,
        label: name,
        className: COLOUR_CLASSES[colour],
      })),
    },
  ];
  return (
    <FilterBar
      text={filterBarText()}
      fields={fields}
      chips={chips}
      onChange={onChipsChange}
      maxChips={MAX_LIST_FILTERS}
      search={{
        query,
        onFind: (text) => onQueryChange(text?.slice(0, SEARCH_MAX_LENGTH)),
        label: (text) => t("documents.list.find", { text }),
      }}
      trailing={trailing}
    />
  );
}
