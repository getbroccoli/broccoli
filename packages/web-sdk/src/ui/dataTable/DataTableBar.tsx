import { ArrowCounterClockwise } from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";

import { t } from "../../copy";
import { DropdownMenuItem, DropdownMenuSeparator } from "../dropdown-menu";

import { ColumnsMenu } from "./ColumnsMenu";
import type { ColumnsState } from "./tableColumns";
import { TableToolbar } from "./TableToolbar";

type Props = {
  bulkBar: ReactNode;
  /** The rows reload, so the bulk bar's actions wait. */
  bulkDisabled: boolean;
  toolbar: ReactNode | ((actions: ReactNode) => ReactNode);
  toolbarEnd: ReactNode;
  menu: ReactNode;
  /** The columns a person may choose, when the table offers Columns. */
  columns: ComponentProps<typeof ColumnsMenu>["columns"] | undefined;
  onColumnsChange: (state: ColumnsState | undefined) => void;
};

/** The bulk bar while rows are selected, else the toolbar with Columns and the "…" menu. */
export function DataTableBar({
  bulkBar,
  bulkDisabled,
  toolbar,
  toolbarEnd,
  menu,
  columns,
  onColumnsChange,
}: Props) {
  if (bulkBar) {
    return (
      <div className="under-page-header flex min-h-[53px] shrink-0 flex-wrap items-center gap-3 border-b border-border/60 bg-row-selected px-3 py-2.5">
        <fieldset disabled={bulkDisabled} className="contents">
          {bulkBar}
        </fieldset>
      </div>
    );
  }
  const menuItems = (columns || menu) && (
    <>
      {menu}
      {menu && columns && <DropdownMenuSeparator />}
      {columns && (
        <DropdownMenuItem onClick={() => onColumnsChange(undefined)}>
          <ArrowCounterClockwise aria-hidden />
          {t("table.resetColumns")}
        </DropdownMenuItem>
      )}
    </>
  );
  if (!toolbar && !toolbarEnd && !menuItems) return null;
  return (
    <TableToolbar
      className="min-h-[53px] shrink-0 border-b border-border/60 px-3 py-2.5"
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
