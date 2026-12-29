import {
  type DataTableSort,
  GroupMenu,
  SortMenu,
  TableToolbarButton,
} from "@getbroccoli/web-sdk/ui";
import { TreeStructure } from "@phosphor-icons/react";

import { t } from "@/i18n";

type Props<SortKey extends string> = {
  columns: readonly { sortKey?: SortKey; header: string }[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  onOpenChart?: () => void;
  grouped: boolean;
  onGroupedChange: (grouped: boolean) => void;
};

/** The right of the People toolbar: the org chart, when the caller may open it, Group and Sort. */
export function PeopleToolbarEnd<SortKey extends string>({
  columns,
  sort,
  onSortChange,
  onOpenChart,
  grouped,
  onGroupedChange,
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
      <GroupMenu
        fields={[{ name: "department", label: t("people.filter.department.title") }]}
        value={grouped ? "department" : undefined}
        onChange={(field) => onGroupedChange(field !== undefined)}
      />
      <SortMenu
        columns={columns.flatMap(({ sortKey, header }) => (sortKey ? [{ sortKey, header }] : []))}
        sort={sort}
        onSortChange={onSortChange}
      />
    </>
  );
}
