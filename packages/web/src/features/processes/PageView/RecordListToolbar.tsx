import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SortMenu,
  TableToolbarButton,
  TableViews,
} from "@getbroccoli/web-sdk/ui";
import { Columns } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { EmployeeFilterBar } from "@/features/employees";
import { t } from "@/i18n";

import { ListFilterChips } from "./ListFilterChips";
import { ListFilterPicker } from "./ListFilterPicker";
import type { useRecordList } from "./useRecordList";

export type RecordListToolbarList = Pick<
  ReturnType<typeof useRecordList>,
  "query" | "changeSearch" | "viewer"
>;

export type RecordListToolbarProps = {
  list: RecordListToolbarList;
  /** The table's columns; those with a sort key fill the Sort menu. */
  columns: readonly { sortKey?: string; header: string }[];
  filterBar: boolean;
  /** The record type's title field, which the filter field offers to find typed text in. */
  titleField: string | undefined;
  actions?: ReactNode;
};

/** The left of a record list's toolbar: views, filters and their chips. */
export function RecordListToolbarStart({
  list: { query, changeSearch, viewer },
  filterBar,
  titleField,
}: RecordListToolbarProps) {
  const { views, view, hasToolbarFilters, viewerFilter, filterSlots, allowedFields } = query;
  const changeView = (slug: string) => {
    if (slug !== view)
      changeSearch({ view: slug, sort: undefined, filter: undefined, columns: undefined });
  };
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
        />
      )}
      {hasToolbarFilters && (
        <ListFilterPicker
          fields={allowedFields}
          disabled={viewerFilter.length >= filterSlots}
          onAdd={(condition) => changeSearch({ filter: [...viewerFilter, condition] })}
        />
      )}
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

/** The right of a record list's toolbar: its actions, Sort and Columns. */
export function RecordListToolbarEnd({
  list,
  columns,
  actions,
  sorts,
}: RecordListToolbarProps & { sorts: boolean }) {
  const { query, changeSearch } = list;
  return (
    <>
      {actions && <div className="mr-1 flex flex-wrap gap-2 empty:hidden">{actions}</div>}
      {sorts && (
        <SortMenu
          columns={columns.flatMap(({ sortKey, header }) => (sortKey ? [{ sortKey, header }] : []))}
          sort={query.sort ?? { key: "", direction: "asc" }}
          onSortChange={({ key, direction }) =>
            changeSearch({ sort: direction === "asc" ? key : `-${key}` })
          }
        />
      )}
      {query.hasColumnMenu && <ColumnsPicker list={list} />}
    </>
  );
}

/** A record list's "…" menu items: Reset columns and Reset view. */
export function RecordListToolbarMenu({
  list: { query, changeSearch, viewer },
}: {
  list: RecordListToolbarList;
}) {
  return (
    <>
      {query.hasColumnMenu && (
        <DropdownMenuItem onClick={() => changeSearch({ columns: undefined })}>
          {t("processes.list.resetColumns")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() => {
          changeSearch({ sort: undefined, filter: undefined, columns: undefined });
          if (viewer.chips.length > 0) viewer.setChips([]);
        }}
      >
        {t("processes.list.resetView")}
      </DropdownMenuItem>
    </>
  );
}

/** The list's Columns menu, whose choice lives in the page address. */
function ColumnsPicker({ list: { query, changeSearch } }: { list: RecordListToolbarList }) {
  const { allowedFields, defaultColumns, columns } = query;
  const visibleCount = allowedFields.filter(({ name }) => columns.includes(name)).length;
  const toggleColumn = (name: string) => {
    const shown = new Set(columns);
    if (!shown.delete(name)) shown.add(name);
    const next = allowedFields.map((field) => field.name).filter((field) => shown.has(field));
    const isDefault =
      next.length === defaultColumns.length &&
      next.every((field, at) => field === defaultColumns[at]);
    changeSearch({ columns: isDefault ? undefined : next });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <TableToolbarButton
            type="button"
            icon={<Columns aria-hidden />}
            label={t("processes.list.columns")}
          />
        }
      />
      <DropdownMenuContent align="end">
        {allowedFields.map(({ name, label }) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={columns.includes(name)}
            disabled={columns.includes(name) && visibleCount === 1}
            onCheckedChange={() => toggleColumn(name)}
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
