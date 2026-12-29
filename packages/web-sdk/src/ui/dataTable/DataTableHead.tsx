import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext } from "@dnd-kit/sortable";

import { Checkbox } from "../checkbox";
import { TableHeader, TableRow } from "../table";
import { t } from "../../copy";
import { cn } from "../class-names";

import { PINNED_COLUMN, PINNED_EDGE } from "./BodyRow";
import type { DataTableColumn, DataTableSelection } from "./DataTable";
import { type ColumnResizeControls, SortableHeader, type DataTableSort } from "./SortableHeader";
import { movedColumns } from "./tableColumns";

/** How far a pointer moves before a header drag starts, so a press that sorts is no drag. */
const DRAG_DISTANCE = 5;

type Props<Row, SortKey extends string> = {
  columns: DataTableColumn<Row, SortKey>[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  selection: DataTableSelection<Row> | undefined;
  getRowId: (row: Row) => string;
  /** The rows shown, whose checkboxes the header's selects. */
  pageRows: readonly Row[];
  pageSelected: boolean;
  onToggle: (ids: string[], checked: boolean) => void;
  widths: Readonly<Record<string, number>>;
  controlsOf: (id: string, isFirst: boolean, label: string) => ColumnResizeControls;
  /** The ids of the columns a drag may move, in their order. */
  labelledIds: string[];
  /** Moves a dragged column; without it, no column drags, as the order could not be kept. */
  onReorder?: (order: string[]) => void;
  comfortable: boolean;
  scrolled: boolean;
};

/** The table's header row: sortable columns, column drag and resize, and the page's checkbox. */
export function DataTableHead<Row, SortKey extends string>({
  columns,
  sort,
  onSortChange,
  selection,
  getRowId,
  pageRows,
  pageSelected,
  onToggle,
  widths,
  controlsOf,
  labelledIds,
  onReorder,
  comfortable,
  scrolled,
}: Props<Row, SortKey>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_DISTANCE } }),
  );
  const dragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onReorder?.(movedColumns(labelledIds, String(active.id), String(over.id)));
  };
  return (
    <TableHeader
      // Its cells draw the line under it, as a row's border does not stick with it.
      className="sticky top-0 z-20 bg-card [&_th]:after:absolute [&_th]:after:inset-x-0 [&_th]:after:bottom-0 [&_th]:after:h-px [&_th]:after:bg-border/60 [&_tr]:border-0"
    >
      <TableRow className="hover:bg-transparent">
        {/* Its screen-reader notes go to the body: inside the row they would add a column. */}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={dragEnd}
          accessibility={{ container: document.body }}
        >
          <SortableContext items={labelledIds} strategy={horizontalListSortingStrategy}>
            {columns.map((column, index) => (
              <SortableHeader
                key={column.id}
                id={column.id}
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
                      onCheckedChange={(checked) => onToggle(pageRows.map(getRowId), checked)}
                    />
                  )
                }
                label={column.header}
                sortKey={column.sortKey}
                sort={sort}
                onSortChange={onSortChange}
                draggable={!!onReorder && column.header !== ""}
                width={widths[column.id]}
                resize={
                  column.header === ""
                    ? undefined
                    : controlsOf(
                        column.id,
                        labelledIds[0] === column.id,
                        t("table.resizeColumn", { name: column.header }),
                      )
                }
                className={cn(
                  index === 0 && `${PINNED_COLUMN} bg-card`,
                  index === 0 && !comfortable && scrolled && PINNED_EDGE,
                  column.className,
                )}
              />
            ))}
          </SortableContext>
        </DndContext>
      </TableRow>
    </TableHeader>
  );
}
