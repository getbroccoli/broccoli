import type { ReactNode } from "react";

import { EmployeeFilterBar } from "@/features/employees";
import { t } from "@/i18n";

import { LinkFilterPicker } from "./LinkFilterPicker";
import { ListFilterChips } from "./ListFilterChips";
import { ListFilterPicker } from "./ListFilterPicker";
import { PersonalListViews } from "./PersonalListViews";
import type { RecordListToolbarProps } from "./recordListToolbar";
import { searchQueryOf } from "./searchQueryOf";

/** The left of a record list's toolbar: views, filters and their chips. */
export function RecordListToolbarStart({
  list: { query, changeSearch, setAfter, viewer, personal },
  filterBar,
  searchHint,
  searchPlaceholder,
  trailing,
  visibility,
}: RecordListToolbarProps & {
  trailing?: ReactNode;
  visibility: "desktop" | "mobile" | "always";
}) {
  const { views, view, hasToolbarFilters, viewerFilter, filterSlots, allowedFields } = query;
  return (
    <>
      {views.length > 0 && (
        <PersonalListViews personal={personal} activeSlug={view} visibility={visibility} />
      )}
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
      {hasToolbarFilters && (
        <ListFilterPicker
          fields={allowedFields}
          disabled={viewerFilter.length >= filterSlots}
          onAdd={(condition) => changeSearch({ filter: [...viewerFilter, condition] })}
        />
      )}
      {!filterBar && trailing}
      {viewerFilter.length > 0 && (
        <div className="order-last basis-full">
          <ListFilterChips
            filters={viewerFilter}
            fields={allowedFields}
            onRemove={(at) => {
              const filter = viewerFilter.filter((_, index) => index !== at);
              changeSearch({ filter: filter.length > 0 ? filter : undefined });
            }}
          />
        </div>
      )}
    </>
  );
}
