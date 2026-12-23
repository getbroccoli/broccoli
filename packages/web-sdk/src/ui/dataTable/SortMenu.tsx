import { ArrowsDownUp } from "@phosphor-icons/react";

import { t } from "../../copy";
import { cn } from "../class-names";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../dropdown-menu";

import type { DataTableSort } from "./SortableHeader";
import { TOUCH_ROWS } from "./touchRows";
import { TableToolbarButton } from "./TableToolbarButton";

type Props<SortKey extends string> = {
  columns: readonly { sortKey: SortKey; header: string }[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
};

/** "Sort · Name ↑": the sortable columns, and which way the table sorts by the chosen one. */
export function SortMenu<SortKey extends string>({ columns, sort, onSortChange }: Props<SortKey>) {
  const column = columns.find(({ sortKey }) => sortKey === sort.key);
  const sorted = column !== undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<TableToolbarButton icon={<ArrowsDownUp aria-hidden />} label={t("table.sort")} />}
      >
        {t("table.sort")}
        {column && (
          <span className="text-muted-foreground">
            {` · ${column.header} ${sort.direction === "asc" ? "↑" : "↓"}`}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn("w-56", TOUCH_ROWS)}>
        <DropdownMenuRadioGroup
          value={sorted ? sort.key : ""}
          onValueChange={(key: SortKey) =>
            onSortChange({ key, direction: sort.key === key ? sort.direction : "asc" })
          }
        >
          {columns.map(({ sortKey, header }) => (
            <DropdownMenuRadioItem key={sortKey} value={sortKey}>
              {header}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={sorted ? sort.direction : ""}
          onValueChange={(direction: DataTableSort["direction"]) =>
            onSortChange({ key: sort.key, direction })
          }
        >
          {(["asc", "desc"] as const).map((direction) => (
            <DropdownMenuRadioItem key={direction} value={direction} disabled={!sorted}>
              {t(direction === "asc" ? "table.ascending" : "table.descending")}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
