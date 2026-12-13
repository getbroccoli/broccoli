import { TableViews } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { EmployeeFilterBar } from "@/features/employees";
import { t } from "@/i18n";

import { LinkFilterPicker } from "./LinkFilterPicker";
import { ListFilterChips } from "./ListFilterChips";
import { ListFilterPicker } from "./ListFilterPicker";
import type { RecordListToolbarProps } from "./recordListToolbar";

/** The left of a record list's toolbar: views, filters and their chips. */
export function RecordListToolbarStart({
  list: { query, changeSearch, viewer },
  filterBar,
  titleField,
  trailing,
}: RecordListToolbarProps & { trailing?: ReactNode }) {
  const { views, view, hasToolbarFilters, viewerFilter, filterSlots, allowedFields } = query;
  const changeView = (slug: string) =>
    changeSearch({
      view: slug,
      sort: undefined,
      filter: undefined,
      columns: undefined,
      chips: undefined,
    });
  const title = viewer.chipFields.find(({ name, kind }) => name === titleField && kind === "text");
  return (
    <>
      {views.length > 0 && <TableViews views={views} active={view ?? ""} onChange={changeView} />}
      {filterBar && (
        <EmployeeFilterBar
          fields={viewer.chipFields}
          chips={viewer.chips}
          onChange={viewer.setChips}
          maxChips={filterSlots}
          renderLinkPicker={(picker) => <LinkFilterPicker {...picker} />}
          search={
            title && viewer.chips.length < filterSlots
              ? {
                  onFind: (text) =>
                    text &&
                    viewer.setChips([
                      ...viewer.chips,
                      { field: title.name, operator: "contains", value: text },
                    ]),
                  label: (text) => t("processes.list.find", { text, field: title.label }),
                }
              : undefined
          }
          views={
            views.length > 0
              ? { views, onChange: changeView, heading: t("processes.list.savedViews") }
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
