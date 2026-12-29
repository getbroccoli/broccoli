import type { ReactNode } from "react";

import { EmployeeFilterBar } from "@/features/employees";
import { t } from "@/i18n";

import { LinkFilterPicker } from "./LinkFilterPicker";
import type { RecordListToolbarProps } from "./recordListToolbar";
import { searchQueryOf } from "../searchQueryOf";

/** The left of a record list's toolbar: its filters and their chips. */
export function RecordListToolbarStart({
  list: { query, changeSearch, setAfter, viewer, personal },
  filterBar,
  searchHint,
  searchPlaceholder,
  trailing,
}: RecordListToolbarProps & { trailing?: ReactNode }) {
  const { views, filterSlots } = query;
  return (
    <>
      {filterBar && (
        <EmployeeFilterBar
          fields={viewer.chipFields}
          chips={viewer.chips}
          onChange={viewer.setChips}
          maxChips={filterSlots}
          renderLinkPicker={(picker) => <LinkFilterPicker {...picker} />}
          search={{
            query: query.search,
            accepts: (text) => searchQueryOf(text) !== undefined,
            onFind: (text) => {
              if (text === undefined) {
                setAfter(null);
                changeSearch({ q: undefined });
                return;
              }
              const normalized = searchQueryOf(text);
              if (normalized === undefined) return;
              setAfter(null);
              changeSearch({ q: normalized });
            },
            label: (text) => t("processes.list.search", { text }),
            description: searchHint,
            placeholder: searchPlaceholder,
            removeLabel: (queryText) => t("filters.removeSearch", { query: queryText }),
          }}
          views={
            views.length > 0
              ? { views, onChange: personal.changeView, heading: t("processes.list.savedViews") }
              : undefined
          }
          trailing={trailing}
        />
      )}
      {!filterBar && trailing}
    </>
  );
}
