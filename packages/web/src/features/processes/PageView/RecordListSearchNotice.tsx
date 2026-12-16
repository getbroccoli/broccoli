import { MagnifyingGlass, Tray } from "@phosphor-icons/react";
import { Button, TableState, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { searchEmptyStateOf } from "./searchEmptyState";

type Props = {
  search?: string;
  labelPlural?: string;
  viewName?: string;
  filters: readonly FilterChip[];
  fields: readonly FilterField[];
  onSearchAll: () => void;
  onClearSearch: () => void;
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
}: Props) {
  if (!search || !labelPlural) {
    return <TableState icon={Tray} title={t("processes.list.noMatches")} />;
  }
  const empty = searchEmptyStateOf({ labelPlural, viewName, query: search, filters, fields });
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
