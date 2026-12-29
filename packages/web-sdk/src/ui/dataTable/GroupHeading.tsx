import { CaretDown, CaretRight } from "@phosphor-icons/react";

import { TableHead, TableRow } from "../table";

type Props = {
  label: string;
  rowCount: number;
  columnCount: number;
  isCollapsed: boolean;
  onToggle: () => void;
};

/** The heading row that opens a group of rows; a button that hides or shows them, held under the header while they scroll. */
export function GroupHeading({ label, rowCount, columnCount, isCollapsed, onToggle }: Props) {
  const Caret = isCollapsed ? CaretRight : CaretDown;
  return (
    // Its toggle's aria-expanded would otherwise give it the darker shade of a row with an open menu.
    <TableRow className="bg-muted/30 hover:bg-muted/30 has-aria-expanded:bg-muted/30">
      {/* Opaque, so the rows scrolling under it do not show through. */}
      <TableHead
        scope="colgroup"
        colSpan={columnCount}
        className="sticky top-10 z-[15] h-8 bg-[color-mix(in_oklab,var(--color-muted)_30%,var(--color-card))] px-3"
      >
        <button
          type="button"
          aria-expanded={!isCollapsed}
          onClick={onToggle}
          className="-mx-1 inline-flex items-center gap-1.5 rounded-sm px-1 text-xs font-medium outline-hidden focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Caret size={11} weight="bold" aria-hidden />
          {label}
          <span className="text-muted-foreground">· {rowCount}</span>
        </button>
      </TableHead>
    </TableRow>
  );
}
