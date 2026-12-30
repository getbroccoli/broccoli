import { MagnifyingGlass, Tray } from "@phosphor-icons/react";
import { Button, TableState, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useFilterPeopleNames } from "@/features/employees";

import { searchEmptyStateOf } from "./searchEmptyState";

type Props = {
  search?: string;
  labelPlural?: string;
  viewName?: string;
  filters: readonly FilterChip[];
  fields: readonly FilterField[];
  onSearchAll: () => void;
  onClearSearch: () => void;
  canSearchAll?: boolean;
  /** The open view's own words for no rows. */
  viewEmpty?: string;
};

/** The table's no-rows notice: a searched empty state with its way out, or the plain line. */
export function RecordListSearchNotice({
  search,
  labelPlural,
  viewName,
  filters,
  fields,
  onSearchAll,
  onClearSearch,
  canSearchAll,
  viewEmpty,
}: Props) {
  const personLabel = useFilterPeopleNames(fields, filters);
  if (!search || !labelPlural) {
    return <TableState icon={Tray} title={viewEmpty ?? t("processes.list.noMatches")} />;
  }
  const empty = searchEmptyStateOf({
    labelPlural,
    viewName,
    query: search,
    filters,
    fields,
    personLabel,
    canSearchAll,
  });
  return (
    <TableState
      icon={MagnifyingGlass}
      title={empty.title}
      detail={empty.detail}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {empty.searchAll && <Button onClick={onSearchAll}>{empty.searchAll}</Button>}
          <Button variant="outline" onClick={onClearSearch}>
            {empty.clearSearch}
          </Button>
        </div>
      }
    />
  );
}
