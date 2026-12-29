import type { ReactNode } from "react";

import { Button } from "../button";
import { t } from "../../copy";

/** The offer to select every row the list matches, beyond those on screen. */
export type BulkSelectAll = {
  /** How many rows the click selects. */
  count: number;
  /** True when the list matches more rows than one click selects, so it takes the first `count`. */
  capped: boolean;
  /** True once those rows are the selection. */
  isSelected: boolean;
  onSelect: () => void;
};

type Props = {
  count: number;
  /** The actions on the selected rows, such as an Invite button. */
  actions: ReactNode;
  onClear: () => void;
  selectAll?: BulkSelectAll;
};

/**
 * Replaces a table's toolbar while rows are selected: how many, what to do with them, and Clear at
 * the right. With `selectAll`, a page fully selected offers "Select all N", then reads "All N selected".
 */
export function BulkBar({ count, actions, onClear, selectAll }: Props) {
  const allSelected = selectAll?.isSelected && !selectAll.capped;
  return (
    <>
      <span className="order-1 text-[12.5px] text-foreground" aria-live="polite">
        <span className="font-semibold">
          {allSelected
            ? t("table.allSelected", { count: String(selectAll.count) })
            : t("table.selected", { count: String(count) })}
        </span>
        {selectAll && !selectAll.isSelected && (
          <button
            type="button"
            onClick={selectAll.onSelect}
            className="ml-2 rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {t(selectAll.capped ? "table.selectFirst" : "table.selectAll", {
              count: String(selectAll.count),
            })}
          </button>
        )}
      </span>
      {/* On a phone the actions take a line of their own, so Clear stays beside the count. */}
      <div className="order-3 flex basis-full flex-wrap items-center gap-1.5 empty:hidden sm:order-2 sm:basis-auto">
        {actions}
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={onClear}
        className="order-2 ml-auto text-muted-foreground hover:text-foreground sm:order-3"
      >
        {t("table.clearSelection")}
      </Button>
    </>
  );
}
