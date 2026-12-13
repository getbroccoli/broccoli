import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import {
  Button,
  type DataTableSort,
  type FilterChip,
  type FilterField,
  SortMenu,
  TableToolbarButton,
} from "@getbroccoli/web-sdk/ui";
import { TreeStructure } from "@phosphor-icons/react";

import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { EmployeeFilterBar } from "./EmployeeFilterBar";

type Props = {
  query: string | undefined;
  onQueryChange: (query: string | undefined) => void;
  fields: readonly FilterField[];
  chips: readonly FilterChip[];
  onFilterChange: (chips: FilterChip[]) => void;
  /** Whether People hides its custom field columns because they did not load. */
  customFieldsFailed: boolean;
  onRetryCustomFields: () => void;
};

/** The left of the People toolbar: the filter field, which also searches, and a retry for missing columns. */
export function PeopleToolbar({
  query,
  onQueryChange,
  fields,
  chips,
  onFilterChange,
  customFieldsFailed,
  onRetryCustomFields,
}: Props) {
  return (
    <>
      <EmployeeFilterBar
        fields={fields}
        chips={chips}
        onChange={onFilterChange}
        maxChips={MAX_LIST_FILTERS}
        search={{
          query,
          onFind: (text) => onQueryChange(text?.slice(0, SEARCH_MAX_LENGTH)),
          label: (text) => t("people.search.find", { text }),
        }}
      />
      {customFieldsFailed && (
        <p
          role="alert"
          className="order-last flex basis-full items-center gap-2 text-sm text-muted-foreground"
        >
          {t("people.error.customFields")}
          <Button variant="link" size="sm" onClick={onRetryCustomFields}>
            {t("people.error.retry")}
          </Button>
        </p>
      )}
    </>
  );
}

/** The right of the People toolbar: the org chart, when the caller may open it, and Sort. */
export function PeopleToolbarEnd<SortKey extends string>({
  columns,
  sort,
  onSortChange,
  onOpenChart,
}: {
  columns: readonly { sortKey?: SortKey; header: string }[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  onOpenChart?: () => void;
}) {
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
