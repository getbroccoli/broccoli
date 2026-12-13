import { type ComponentProps, type ReactNode, useState } from "react";

import { Checkbox } from "../checkbox";
import { TableBody, TableHeader, TableRow } from "../table";
import { t } from "../../copy";
import { cn } from "../class-names";

import { SortableHeader, type DataTableSort } from "./SortableHeader";
import { BodyRow, PINNED_COLUMN, PINNED_EDGE } from "./BodyRow";
import { GroupHeading } from "./GroupHeading";
import { TablePager, type DataTablePager } from "./TablePager";
import { TableSkeleton } from "./TableStates";
import { ColumnsMenu } from "./ColumnsMenu";
import { useSavedColumns } from "./useSavedColumns";
import type { ColumnsState } from "./tableColumns";
import { TableToolbar } from "./TableToolbar";
import { DropdownMenuItem } from "../dropdown-menu";

/** Compact lists such as the directory, or comfortable ones with fewer, taller rows. */
type DataTableDensity = "compact" | "comfortable";

export interface DataTableColumn<Row, SortKey extends string = string> {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Set to make the column sortable by this key. */
  sortKey?: SortKey;
  className?: string;
}

/** Rows people can pick with checkboxes, such as to act on several at once. */
export interface DataTableSelection<Row> {
  selectedIds: ReadonlySet<string>;
  onChange: (selectedIds: ReadonlySet<string>) => void;
  /** Names a row for its checkbox, such as a person's name. */
  rowLabel: (row: Row) => string;
  /** True while the rows are not the query's own, so nobody can be picked or acted on. */
  disabled?: boolean;
}

interface DataTableProps<Row, SortKey extends string> {
  columns: DataTableColumn<Row, SortKey>[];
  /**
   * Names the table so a person can choose its columns and the browser remembers the choice.
   * The first column stays; columns without a heading, such as row actions, stay too.
   */
  tableId?: string;
  /** Undefined while the first page loads. */
  rows: Row[] | undefined;
  getRowId: (row: Row) => string;
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  /** Shown when there are no rows. */
  emptyState: ReactNode;
  /** Shown instead of the rows, such as an error. */
  notice?: ReactNode;
  /** True while rows load; rows already shown stay, dimmed. */
  isLoading?: boolean;
  /** The left side of the toolbar, such as views and the filter field; it may wrap chips onto a second line. */
  toolbar?: ReactNode;
  /** The right side of the toolbar, before Columns, such as a Sort menu. */
  toolbarEnd?: ReactNode;
  /** Items of the toolbar's "…" menu after Reset columns, such as Reset view. */
  menu?: ReactNode;
  pager?: DataTablePager;
  /** Shown at the left of the footer, such as how many rows there are. */
  summary?: ReactNode;
  density?: DataTableDensity;
  /** Opens a row on a click anywhere in it; keyboard users reach the same through a link in the row. */
  onRowClick?: (row: Row) => void;
  /** Checkboxes in the first column. */
  selection?: DataTableSelection<Row>;
  /** Replaces the toolbar while any row is selected. */
  bulkBar?: ReactNode;
  /** The heading of each row's group; rows come in group order and each group opens with a heading that hides or shows it. */
  groupOf?: (row: Row) => string;
}

/**
 * The shared table for content lists: a framed card with a toolbar, a header row and
 * the first column that stay pinned while the rows scroll, and a pager.
 */
export function DataTable<Row, SortKey extends string>({
  columns: allColumns,
  tableId,
  rows,
  getRowId,
  sort,
  onSortChange,
  emptyState,
  notice,
  isLoading = false,
  toolbar,
  toolbarEnd,
  menu,
  pager,
  summary,
  density = "compact",
  onRowClick,
  selection,
  bulkBar,
  groupOf,
}: DataTableProps<Row, SortKey>) {
  const listed = allColumns.filter(({ header }) => header !== "");
  const { arranged, save } = useSavedColumns(
    tableId,
    listed.map(({ id }) => id),
  );
  const byId = new Map(allColumns.map((column) => [column.id, column]));
  const shown = arranged.filter(({ visible }) => visible).map(({ id }) => byId.get(id)!);
  const columns = tableId
    ? [...shown, ...allColumns.filter(({ header }) => header === "")]
    : allColumns;
  // A table with one column to choose from has nothing to configure.
  const chosen =
    tableId && arranged.length > 2
      ? arranged.slice(1).map(({ id, visible }) => ({ id, visible, header: byId.get(id)!.header }))
      : undefined;
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const placeholder = notice ?? (rows?.length === 0 ? emptyState : undefined);
  const comfortable = density === "comfortable";
  // The pager shows only when there is another page to move to.
  const showPager = pager && !notice && (pager.hasNextPage || !pager.isFirstPage);
  // The bar stays while the rows reload, its actions disabled, so the toolbar does not flash back.
  const selecting = selection && selection.selectedIds.size > 0;
  const isShown = (group: string | undefined) => group === undefined || !collapsedGroups.has(group);
  // "Select this page" takes only the rows shown, not those in collapsed groups.
  const pageRows =
    selection && rows && !placeholder ? rows.filter((row) => isShown(groupOf?.(row))) : [];
  const pageSelected =
    pageRows.length > 0 && pageRows.every((row) => selection!.selectedIds.has(getRowId(row)));
  const groupSizes = groupOf && rows ? countGroups(rows, groupOf) : undefined;
  const toggleGroup = (group: string) => {
    const next = new Set(collapsedGroups);
    if (!next.delete(group)) next.add(group);
    setCollapsedGroups(next);
  };
  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selection!.selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    selection!.onChange(next);
  };

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <DataTableBar
        bulkBar={selecting && bulkBar}
        toolbar={toolbar}
        toolbarEnd={toolbarEnd}
        menu={menu}
        columns={chosen}
        onColumnsChange={save}
      />
      <div className="subtle-scrollbar max-h-[70vh] overflow-auto">
        <table
          aria-busy={isLoading}
          className={cn("w-full", comfortable ? "text-sm" : "text-[12.5px]")}
        >
          <TableHeader className="sticky top-0 z-20 bg-card [&_tr]:border-border/60">
            <TableRow className="hover:bg-transparent">
              {columns.map((column, index) => (
                <SortableHeader
                  key={column.id}
                  leading={
                    index === 0 &&
                    selection && (
                      <Checkbox
                        aria-label={t("table.selectPage")}
                        checked={pageSelected}
                        indeterminate={
                          !pageSelected &&
                          pageRows.some((row) => selection.selectedIds.has(getRowId(row)))
                        }
                        disabled={selection.disabled || pageRows.length === 0}
                        onCheckedChange={(checked) => toggle(pageRows.map(getRowId), checked)}
                      />
                    )
                  }
                  label={column.header}
                  sortKey={column.sortKey}
                  sort={sort}
                  onSortChange={onSortChange}
                  className={cn(
                    index === 0 && PINNED_COLUMN,
                    index === 0 && !comfortable && PINNED_EDGE,
                    column.className,
                  )}
                />
              ))}
            </TableRow>
          </TableHeader>
          {rows && !placeholder && (
            <TableBody className={cn("transition-opacity", isLoading && "opacity-60")}>
              {rows.flatMap((row, rowIndex) => {
                const group = groupOf?.(row);
                const opensGroup =
                  group !== undefined &&
                  (rowIndex === 0 || groupOf!(rows[rowIndex - 1]!) !== group);
                // Siblings, not one fragment per row, so a heading keeps its focus when its group's first row changes.
                return [
                  opensGroup && (
                    <GroupHeading
                      key={`group:${group}`}
                      label={group}
                      rowCount={groupSizes!.get(group)!}
                      columnCount={columns.length}
                      isCollapsed={collapsedGroups.has(group)}
                      onToggle={() => toggleGroup(group)}
                    />
                  ),
                  isShown(group) && (
                    <BodyRow
                      key={getRowId(row)}
                      row={row}
                      columns={columns}
                      comfortable={comfortable}
                      onRowClick={onRowClick}
                      leading={
                        selection && (
                          <Checkbox
                            aria-label={t("table.selectRow", { name: selection.rowLabel(row) })}
                            checked={selection.selectedIds.has(getRowId(row))}
                            disabled={selection.disabled}
                            onCheckedChange={(checked) => toggle([getRowId(row)], checked)}
                          />
                        )
                      }
                    />
                  ),
                ];
              })}
            </TableBody>
          )}
        </table>
        {!rows && !notice && <TableSkeleton columns={columns.length} />}
        {placeholder}
      </div>
      {(summary || showPager) && (
        <div className="flex min-h-11 items-center gap-3 border-t border-border/60 px-4 py-1.5 text-[13px] text-muted-foreground tabular-nums">
          {summary}
          {showPager && <TablePager {...pager} />}
        </div>
      )}
    </section>
  );
}

/** The bulk bar while rows are selected, else the toolbar with Columns and the "…" menu. */
function DataTableBar({
  bulkBar,
  toolbar,
  toolbarEnd,
  menu,
  columns,
  onColumnsChange,
}: {
  bulkBar: ReactNode;
  toolbar: ReactNode;
  toolbarEnd: ReactNode;
  menu: ReactNode;
  /** The columns a person may choose, when the table offers Columns. */
  columns: ComponentProps<typeof ColumnsMenu>["columns"] | undefined;
  onColumnsChange: (state: ColumnsState | undefined) => void;
}) {
  if (bulkBar) {
    return (
      <div className="flex min-h-[53px] flex-wrap items-center gap-3 border-b border-border/60 bg-row-selected px-3 py-2.5">
        {bulkBar}
      </div>
    );
  }
  const menuItems = (columns || menu) && (
    <>
      {columns && (
        <DropdownMenuItem onClick={() => onColumnsChange(undefined)}>
          {t("table.resetColumns")}
        </DropdownMenuItem>
      )}
      {menu}
    </>
  );
  if (!toolbar && !toolbarEnd && !menuItems) return null;
  return (
    <TableToolbar
      className="min-h-[53px] border-b border-border/60 px-3 py-2.5"
      start={toolbar}
      end={
        (toolbarEnd || columns) && (
          <>
            {toolbarEnd}
            {columns && <ColumnsMenu columns={columns} onChange={onColumnsChange} />}
          </>
        )
      }
      menu={menuItems}
    />
  );
}

/** How many rows each group holds. */
function countGroups<Row>(rows: Row[], groupOf: (row: Row) => string): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const row of rows) sizes.set(groupOf(row), (sizes.get(groupOf(row)) ?? 0) + 1);
  return sizes;
}
