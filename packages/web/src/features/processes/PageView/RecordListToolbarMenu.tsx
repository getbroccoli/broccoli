import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  DownloadSimple,
  UploadSimple,
} from "@phosphor-icons/react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";
import { useRecordListExport } from "./useRecordListExport";

type Props = { list: RecordListToolbarList; recordType?: string; onImport?: () => void };

/** A record list's "…" menu: Export CSV, Import, Reset columns and Restore built-in views. */
export function RecordListToolbarMenu({ list, recordType, onImport }: Props) {
  const { query, changeSearch, personal } = list;
  const { busy: exporting, exportList } = useRecordListExport({ recordType, list });
  const resets = query.hasColumnMenu || personal.canRestore;
  return (
    <>
      {recordType && (
        <DropdownMenuItem
          className={MENU_ITEM_TOUCH_TARGET}
          disabled={exporting}
          closeOnClick={false}
          onClick={() => void exportList()}
        >
          <DownloadSimple aria-hidden />
          {t(exporting ? "processes.list.exportingCsv" : "processes.list.exportCsv")}
        </DropdownMenuItem>
      )}
      {onImport && (
        <DropdownMenuItem className={MENU_ITEM_TOUCH_TARGET} onClick={onImport}>
          <UploadSimple aria-hidden />
          {t("records.import.menu")}
        </DropdownMenuItem>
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
