import { ArrowsDownUp, CaretDown, CaretUp } from "@phosphor-icons/react";
import { useSortable } from "@dnd-kit/sortable";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

import { TableHead } from "../table";
import { cn } from "../class-names";

import { HeadContent } from "./HeadContent";
import { ResizeHandle } from "./ResizeHandle";

export interface DataTableSort<SortKey extends string = string> {
  key: SortKey;
  direction: "asc" | "desc";
}

/** The controls a column's right edge takes. */
export type ColumnResizeControls = {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
  label: string;
};

interface SortableHeaderProps<SortKey extends string> {
  id: string;
  label: string;
  sortKey: SortKey | undefined;
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  className?: string;
  /** Shown before the label, such as a checkbox that selects the page. */
  leading?: ReactNode;
  /** Whether a drag moves this column; its resize handle stays outside the drag. */
  draggable: boolean;
  /** The column's set width; a table with one cuts long text with "…". */
  width?: number;
  resize?: ColumnResizeControls;
}

const HEAD_TEXT =
  "relative h-9 px-3 text-[10.5px] font-medium tracking-wider text-muted-foreground uppercase";

/** A column header; a button that sorts by the column when it has a `sortKey`. */
export function SortableHeader<SortKey extends string>({
  id,
  label,
  sortKey,
  sort,
  onSortChange,
  className,
  leading,
  draggable,
  width,
  resize,
}: SortableHeaderProps<SortKey>) {
  const { setNodeRef, listeners, transform, isDragging } = useSortable({
    id,
    disabled: !draggable,
  });
  const headClassName = cn(HEAD_TEXT, width !== undefined && "overflow-hidden", className);
  const headStyle = {
    width,
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    opacity: isDragging ? 0.6 : undefined,
  };
  const drag = draggable ? listeners : undefined;
  // A right-aligned column's label ends over its numbers, as text-align moves no flex row.
  const endAligned = className?.includes("text-right") ?? false;
  const content =
    sortKey === undefined ? (
      <span className="truncate">{label}</span>
    ) : (
      <SortButton
        label={label}
        direction={sort.key === sortKey ? sort.direction : undefined}
        onSortChange={onSortChange}
        sortKey={sortKey}
        endAligned={endAligned}
      />
    );
  return (
    <TableHead
      ref={setNodeRef}
      style={headStyle}
      className={headClassName}
      // Its name is the label alone, not the checkbox and the resize handle beside it.
      aria-label={label || undefined}
      aria-sort={
        sortKey === undefined
          ? undefined
          : sort.key === sortKey
            ? `${sort.direction}ending`
            : "none"
      }
    >
      <div
        {...drag}
        className={cn(
          "flex min-w-0 items-center gap-1",
          endAligned && "justify-end",
          draggable && "cursor-grab active:cursor-grabbing",
        )}
      >
        <HeadContent leading={leading}>{content}</HeadContent>
      </div>
      {resize && <ResizeHandle {...resize} width={width} />}
    </TableHead>
  );
}

type SortButtonProps<SortKey extends string> = {
  label: string;
  direction: DataTableSort["direction"] | undefined;
  sortKey: SortKey;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
  /** Puts the direction before the label, so the label's end stays over the column's numbers. */
  endAligned: boolean;
};

/** The label with its direction, which a press toggles. */
function SortButton<SortKey extends string>({
  label,
  direction,
  sortKey,
  onSortChange,
  endAligned,
}: SortButtonProps<SortKey>) {
  const nextDirection = direction === "asc" ? "desc" : "asc";
  return (
    <button
      type="button"
      onClick={() => onSortChange({ key: sortKey, direction: nextDirection })}
      className={cn(
        "group/head -mx-1 inline-flex min-w-0 items-center gap-1 rounded-sm px-1 [text-transform:inherit] outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        endAligned && "flex-row-reverse",
      )}
    >
      <span className="truncate">{label}</span>
      <SortIcon direction={direction} />
    </button>
  );
}

function SortIcon({ direction }: { direction: DataTableSort["direction"] | undefined }) {
  if (direction === "asc") return <CaretUp size={10} weight="bold" aria-hidden />;
  if (direction === "desc") return <CaretDown size={10} weight="bold" aria-hidden />;
  return (
    <ArrowsDownUp
      size={10}
      weight="bold"
      aria-hidden
      className="shrink-0 opacity-0 transition-opacity group-hover/head:opacity-40 group-focus-visible/head:opacity-40"
    />
  );
}
