import { ArrowCounterClockwise, ClockCounterClockwise, UploadSimple } from "@phosphor-icons/react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { ExportCsvItem } from "@/features/records";
import { t } from "@/i18n";

import { InMenu } from "../inMenu";
import { recordExportRequestOf } from "./recordListExportRequest";
import type { RecordListToolbarList } from "./recordListToolbar";

type Props = {
  list: RecordListToolbarList;
  recordType?: string;
  /** The fields Export CSV writes. */
  exportFields: readonly string[];
  /** The items after Export CSV, for the other formats of the record type. */
  exportItems?: ReactNode;
  onImport?: () => void;
  /** The list's own items after Import, its `menu` slot's Buttons. */
  menuItems?: ReactNode;
};

/** A record list's "…" menu: the exports, Import, the list's own items, Reset columns and Restore built-in views. */
export function RecordListToolbarMenu({
  list,
  recordType,
  exportFields,
  exportItems,
  onImport,
  menuItems,
}: Props) {
  const { query, viewer, changeSearch, personal } = list;
  const resets = query.hasColumnMenu || personal.canRestore;
  return (
    <>
      {recordType && (
        <ExportCsvItem
          readRequest={() =>
            recordExportRequestOf({
              ...query,
              recordType,
              chips: viewer.chipFilters,
              columns: exportFields,
            })
          }
        />
      )}
      {exportItems}
      {onImport && (
        <DropdownMenuItem className={MENU_ITEM_TOUCH_TARGET} onClick={onImport}>
          <UploadSimple aria-hidden />
          {t("records.import.menu")}
        </DropdownMenuItem>
      )}
      {menuItems && (
        <div role="presentation" className="*:min-h-11 md:*:min-h-0">
          <InMenu value={NO_COUNT}>{menuItems}</InMenu>
        </div>
      )}
      {(recordType || onImport) && resets && <DropdownMenuSeparator />}
      {query.hasColumnMenu && (
        <DropdownMenuItem
          className={MENU_ITEM_TOUCH_TARGET}
          onClick={() => changeSearch({ columns: undefined })}
        >
          <ArrowCounterClockwise aria-hidden />
          {t("processes.list.resetColumns")}
        </DropdownMenuItem>
      )}
      {personal.canRestore && (
        <DropdownMenuItem
          className={MENU_ITEM_TOUCH_TARGET}
          onClick={() => void personal.restore()}
        >
          <ClockCounterClockwise aria-hidden />
          {t("processes.list.restoreBuiltIns")}
        </DropdownMenuItem>
      )}
    </>
  );
}

const MENU_ITEM_TOUCH_TARGET = "min-h-11 md:min-h-0";

/** This menu has items of its own, so it need not know whether a Button shows. */
const NO_COUNT = () => undefined;
