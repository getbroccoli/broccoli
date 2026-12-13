import { type DataTableSort, SortMenu, TableToolbarButton } from "@getbroccoli/web-sdk/ui";
import { TreeStructure } from "@phosphor-icons/react";

import { t } from "@/i18n";

type Props<SortKey extends string> = {
  columns: readonly { sortKey?: SortKey; header: string }[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  onOpenChart?: () => void;
};

/** The right of the People toolbar: the org chart, when the caller may open it, and Sort. */
export function PeopleToolbarEnd<SortKey extends string>({
  columns,
  sort,
  onSortChange,
  onOpenChart,
}: Props<SortKey>) {
  return (
    <>
      {onOpenChart && (
        <TableToolbarButton
          icon={<TreeStructure aria-hidden />}
          label={t("people.orgChart.open")}
          onClick={onOpenChart}
        />
      )}
      <SortMenu
        columns={columns.flatMap(({ sortKey, header }) => (sortKey ? [{ sortKey, header }] : []))}
        sort={sort}
        onSortChange={onSortChange}
      />
    </>
  );
}
