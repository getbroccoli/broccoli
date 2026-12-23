import { type ReactNode, useState } from "react";

import { Button } from "../button";
import { Checkbox } from "../checkbox";
import { TableBody, TableCell, TableRow } from "../table";
import { t } from "../../copy";
import { cn } from "../class-names";

import { type DataTableSort } from "./SortableHeader";
import { BodyRow } from "./BodyRow";
import { GroupHeading } from "./GroupHeading";
import { TablePager, type DataTablePager } from "./TablePager";
import { TableSkeleton } from "./TableStates";
import { useColumnResize } from "./useColumnResize";
import { useSavedColumns } from "./useSavedColumns";
import { useSavedWidths } from "./useSavedWidths";
import { DataTableBar } from "./DataTableBar";
import { DataTableHead } from "./DataTableHead";

const ROWS_FADE = "transition-opacity duration-200 motion-reduce:transition-none";

/** The footer under the rows; its padding, set by density, starts it where the cells' text does. */
const FOOTER =
  "flex min-h-11 items-center gap-3 border-t border-border/60 py-1.5 text-[13px] text-muted-foreground tabular-nums";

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

/** A group of rows under a heading that folds it, such as the records with one status. */
export interface DataTableGroup<Row> {
  id: string;
  label: string;
  /** How many rows the group holds, loaded or not. */
  count: number;
  /** The group's loaded rows; undefined while they load or while it is folded. */
  rows: Row[] | undefined;
  isCollapsed: boolean;
  onToggle: () => void;
  /** Under an open group whose rows are not all loaded: "Show 20 more", or a retry after a failed read. */
  more?: {
    /** How many rows the next read adds. */
    count: number;
    isLoading: boolean;
    failed: boolean;
    onShowMore: () => void;
  };
}

/** Rows people can pick with checkboxes, such as to act on several at once. */
export interface DataTableSelection<Row> {
  selectedIds: ReadonlySet<string>;
  onChange: (selectedIds: ReadonlySet<string>) => void;
  /** Names a row for its checkbox, such as a person's name. */
  rowLabel: (row: Row) => string;
  /** Whether the row can be picked; every row can when absent. */
  canSelect?: (row: Row) => boolean;
  /** True while the rows are not the query's own, so nobody can be picked or acted on. */
  disabled?: boolean;
}

interface DataTableProps<Row, SortKey extends string> {
  columns: DataTableColumn<Row, SortKey>[];
  /**
   * Names the table so a person can choose its columns and the browser remembers the choice.
   * Columns without a heading, such as row actions, stay where they are.
   */
  tableId?: string;
  /** Where a list without a table id keeps its column widths, such as the id of its saved view. */
  columnWidthsId?: string;
  /** Where a list reads widths when the column widths id has none of its own yet, such as its list-wide key. */
  columnWidthsFallbackId?: string;
  /** Writes a dragged column order, for a list that keeps its columns in its address. */
  onColumnsReorder?: (order: string[]) => void;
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
  /**
   * The left side of the toolbar, such as views and the filter field; it may wrap chips onto a
   * second line. A function takes the toolbar's right side, so its chips keep those actions beside
   * them.
   */
  toolbar?: ReactNode | ((actions: ReactNode) => ReactNode);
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
  /** Shows these groups, each under a heading that folds it, in place of `rows`. */
  groups?: DataTableGroup<Row>[];
}

/**
 * The shared table for content lists: a framed card with a toolbar, a header row that stays pinned
 * while the rows scroll, a pager, columns that move by dragging and resize from their right edge.
 */
export function DataTable<Row, SortKey extends string>({
  columns: allColumns,
  tableId,
  columnWidthsId,
  columnWidthsFallbackId,
  onColumnsReorder,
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
  groups,
}: DataTableProps<Row, SortKey>) {
  const listed = allColumns.filter(({ header }) => header !== "");
  const { arranged, save } = useSavedColumns(
    tableId,
    listed.map(({ id }) => id),
  );
  const saved = useSavedWidths(tableId ?? columnWidthsId, columnWidthsFallbackId);
  const { widths, controlsOf } = useColumnResize(saved.widths, saved.save);
  const { columns, chosen } = arrangedColumns(allColumns, arranged, tableId);
  // The pinned column's edge line marks it only while the rows are scrolled sideways.
  const [scrolled, setScrolled] = useState(false);
  const shownRows = groups
    ? groups.flatMap((group) => (group.isCollapsed ? [] : (group.rows ?? [])))
    : rows;
  const empty = groups ? groups.length === 0 : rows?.length === 0;
  const placeholder = notice ?? (empty ? emptyState : undefined);
  const comfortable = density === "comfortable";
  // The pager shows only when there is another page to move to.
  const showPager = pager && !notice && (pager.hasNextPage || !pager.isFirstPage);
  // The bar stays while the rows reload, its actions disabled, so the toolbar does not flash back.
  const selecting = selection && selection.selectedIds.size > 0;
  // "Select this page" takes only the rows shown, not those in folded groups.
  const pageRows = selection && shownRows && !placeholder ? shownRows : [];
  const selectablePageRows = selection?.canSelect
    ? pageRows.filter((row) => selection.canSelect!(row))
    : pageRows;
  // Without a row to pick, the checkboxes would only take up room.
  const picking = selection?.canSelect && selectablePageRows.length === 0 ? undefined : selection;
  const pageSelected =
    selectablePageRows.length > 0 &&
    selectablePageRows.every((row) => selection!.selectedIds.has(getRowId(row)));
  const labelledIds = columns.filter(({ header }) => header !== "").map(({ id }) => id);
  const fixed = Object.keys(widths).length > 0;
  const reorder = (order: string[]) => {
    if (onColumnsReorder) onColumnsReorder(order);
    else save(reorderedColumns(order, arranged));
  };
  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selection!.selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    selection!.onChange(next);
  };

  const bodyRow = (row: Row) => (
    <BodyRow
      key={getRowId(row)}
      row={row}
      columns={columns}
      comfortable={comfortable}
      pinnedEdge={scrolled}
      widths={widths}
      fixed={fixed}
      onRowClick={onRowClick}
      leading={
        picking && (
          <RowCheckbox selection={picking} row={row} id={getRowId(row)} onToggle={toggle} />
        )
      }
    />
  );

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <DataTableBar
        bulkBar={selecting && bulkBar}
        bulkDisabled={Boolean(selection?.disabled)}
        toolbar={toolbar}
        toolbarEnd={toolbarEnd}
        menu={menu}
        columns={chosen}
        onColumnsChange={save}
      />
      <div
        className="subtle-scrollbar max-h-[70vh] overflow-auto"
        onScroll={(event) => setScrolled(event.currentTarget.scrollLeft > 0)}
      >
        <table aria-busy={isLoading} className={tableClassName(fixed, comfortable)}>
          <DataTableHead
            columns={columns}
            sort={sort}
            onSortChange={onSortChange}
            selection={picking}
            getRowId={getRowId}
            pageRows={selectablePageRows}
            pageSelected={pageSelected}
            onToggle={toggle}
            widths={widths}
            controlsOf={controlsOf}
            labelledIds={labelledIds}
            onReorder={tableId || onColumnsReorder ? reorder : undefined}
            comfortable={comfortable}
            scrolled={scrolled}
          />
          {(groups || rows) && !placeholder && (
            <TableBody className={cn(ROWS_FADE, isLoading && "opacity-60")}>
              {groups
                ? groups.flatMap((group) => [
                    <GroupHeading
                      key={`group:${group.id}`}
                      label={group.label}
                      rowCount={group.count}
                      columnCount={columns.length}
                      isCollapsed={group.isCollapsed}
                      onToggle={group.onToggle}
                    />,
                    ...(group.isCollapsed
                      ? []
                      : group.rows
                        ? group.rows.map(bodyRow)
                        : [<GroupLoading key={`loading:${group.id}`} columns={columns.length} />]),
                    !group.isCollapsed && group.more && (
                      <TableRow key={`more:${group.id}`} className="hover:bg-transparent">
                        <TableCell colSpan={columns.length} className="px-3 py-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={group.more.isLoading}
                            onClick={group.more.onShowMore}
                            className="text-muted-foreground"
                          >
                            {group.more.failed
                              ? t("table.groupRetry")
                              : t("table.showMore", { count: String(group.more.count) })}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ),
                  ])
                : rows!.map(bodyRow)}
            </TableBody>
          )}
        </table>
        {!rows && !groups && !notice && <TableSkeleton columns={columns.length} />}
        {placeholder}
      </div>
      {(summary || showPager) && (
        <div className={cn(FOOTER, comfortable ? "px-4" : "px-3")}>
          {summary}
          {showPager && <TablePager {...pager} />}
        </div>
      )}
    </section>
  );
}

/**
 * The columns to draw: a table with a saved choice shows the chosen ones in their order, its
 * unlabelled columns after them; otherwise every column as given.
 */
function arrangedColumns<Row, SortKey extends string>(
  allColumns: DataTableColumn<Row, SortKey>[],
  arranged: { id: string; visible: boolean }[],
  tableId: string | undefined,
) {
  const byId = new Map(allColumns.map((column) => [column.id, column]));
  const shown = arranged.filter(({ visible }) => visible).map(({ id }) => byId.get(id)!);
  const columns = tableId
    ? [...shown, ...allColumns.filter(({ header }) => header === "")]
    : allColumns;
  // A table with one column to choose from has nothing to configure.
  const chosen =
    tableId && arranged.length > 2
      ? arranged.map(({ id, visible }) => ({ id, visible, header: byId.get(id)!.header }))
      : undefined;
  return { columns, chosen };
}

interface RowCheckboxProps<Row> {
  selection: DataTableSelection<Row>;
  row: Row;
  id: string;
  onToggle: (ids: string[], checked: boolean) => void;
}

/** A row's checkbox, or its empty place, which keeps a row nobody can pick in line. */
function RowCheckbox<Row>({ selection, row, id, onToggle }: RowCheckboxProps<Row>) {
  if (selection.canSelect && !selection.canSelect(row)) {
    return <span className="size-4 shrink-0" />;
  }
  return (
    <Checkbox
      aria-label={t("table.selectRow", { name: selection.rowLabel(row) })}
      checked={selection.selectedIds.has(id)}
      disabled={selection.disabled}
      onCheckedChange={(checked) => onToggle([id], checked)}
    />
  );
}

/** An open group's place while its rows load. */
function GroupLoading({ columns }: { columns: number }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columns} className="px-3 py-2">
        <div className="h-3 w-40 animate-pulse rounded bg-muted" />
      </TableCell>
    </TableRow>
  );
}

/** The column state a drag saves, which keeps the columns hidden beside it hidden. */
function reorderedColumns(order: string[], arranged: { id: string; visible: boolean }[]) {
  return {
    order,
    hidden: arranged
      .filter(({ id, visible }) => !visible && order.includes(id))
      .map(({ id }) => id),
  };
}

/** The table's own classes: fixed columns when a width is set, and the density's text size. */
function tableClassName(fixed: boolean, comfortable: boolean) {
  return cn("w-full", fixed && "table-fixed", comfortable ? "text-sm" : "text-[12.5px]");
}
