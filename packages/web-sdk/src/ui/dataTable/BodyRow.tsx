import type { MouseEvent, ReactNode } from "react";

import { TableCell, TableRow } from "../table";
import { cn } from "../class-names";

import type { DataTableColumn } from "./DataTable";

// The first column stays put while the rows scroll sideways; in a compact list the inset shadow marks its edge.
export const PINNED_COLUMN = "sticky left-0 z-10 bg-card";
export const PINNED_EDGE = "shadow-[inset_-1px_0_0_var(--color-border)]";
const INTERACTIVE = "a, button, input, select, textarea, [role=button], [role=checkbox]";

type Props<Row> = {
  row: Row;
  columns: DataTableColumn<Row, string>[];
  comfortable: boolean;
  onRowClick: ((row: Row) => void) | undefined;
  /** Shown before the first cell, such as the row's checkbox. */
  leading: ReactNode;
};

/** A row of the table, opening on a click when it has `onRowClick`. */
export function BodyRow<Row>({ row, columns, comfortable, onRowClick, leading }: Props<Row>) {
  return (
    <TableRow
      onClick={onRowClick && ((event) => openRow(event, () => onRowClick(row)))}
      className={cn(
        "group/row hover:bg-row-hover",
        // The hand covers the row's buttons too, as a button's own cursor would hide it.
        onRowClick && "cursor-pointer [&_button:not(:disabled)]:cursor-pointer",
        comfortable ? "h-[60px] border-border" : "border-border/40",
      )}
    >
      {columns.map((column, index) => (
        <TableCell
          key={column.id}
          className={cn(
            comfortable ? "px-4 py-2.5" : "px-3 py-2.5",
            // Fades with the row, so a pinned cell never lags behind the row's own transition.
            index === 0 && `${PINNED_COLUMN} transition-colors group-hover/row:bg-row-hover`,
            index === 0 && !comfortable && PINNED_EDGE,
            column.className,
          )}
        >
          {index === 0 && leading ? (
            <div className="flex items-center gap-3">
              {leading}
              <div className="min-w-0 flex-1">{column.cell(row)}</div>
            </div>
          ) : (
            column.cell(row)
          )}
        </TableCell>
      ))}
    </TableRow>
  );
}

/** Opens a clicked row, unless the click was on a link or control in it, or modified. */
function openRow(event: MouseEvent<HTMLTableRowElement>, open: () => void): void {
  const target = event.target as HTMLElement;
  if (target.closest(INTERACTIVE) || event.metaKey || event.ctrlKey || event.shiftKey) return;
  open();
}
