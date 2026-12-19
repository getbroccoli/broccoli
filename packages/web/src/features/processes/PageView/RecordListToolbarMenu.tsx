import { DownloadSimple, UploadSimple } from "@phosphor-icons/react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";
import { useRecordListExport } from "./useRecordListExport";

type Props = { list: RecordListToolbarList; recordType?: string; onImport?: () => void };

/** A record list's "…" menu items: Export CSV, Import, view actions, Move left/right, Reset columns and Reset view. */
export function RecordListToolbarMenu({ list, recordType, onImport }: Props) {
  const { query, changeSearch, personal } = list;
  const { busy: exporting, exportList } = useRecordListExport({ recordType, list });
  const moveState = personal.moveState;
  const showMoves = personal.enabled && moveState.position > 0 && moveState.ownCount > 1;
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
      {personal.enabled && (
        <>
          <DropdownMenuItem className={MENU_ITEM_TOUCH_TARGET} onClick={personal.openRenameView}>
            {t("processes.list.renameView")}
          </DropdownMenuItem>
          {personal.canDelete && (
            <DropdownMenuItem className={MENU_ITEM_TOUCH_TARGET} onClick={personal.askDelete}>
              {t("processes.list.deleteView")}
            </DropdownMenuItem>
          )}
          {showMoves && (
            <>
              <DropdownMenuItem
                className={MENU_ITEM_TOUCH_TARGET}
                disabled={!moveState.canMoveLeft}
                onClick={() => personal.moveOwnView(query.view ?? null, -1)}
              >
                {t("processes.list.moveViewLeft")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={MENU_ITEM_TOUCH_TARGET}
                disabled={!moveState.canMoveRight}
                onClick={() => personal.moveOwnView(query.view ?? null, 1)}
              >
                {t("processes.list.moveViewRight")}
              </DropdownMenuItem>
            </>
          )}
          {personal.canRestore && (
            <DropdownMenuItem
              className={MENU_ITEM_TOUCH_TARGET}
              onClick={() => void personal.restore()}
            >
              {t("processes.list.restoreBuiltIns")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
        </>
      )}
      {query.hasColumnMenu && (
        <DropdownMenuItem
          className={MENU_ITEM_TOUCH_TARGET}
          onClick={() => changeSearch({ columns: undefined })}
        >
          {t("processes.list.resetColumns")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        className={MENU_ITEM_TOUCH_TARGET}
        onClick={() => void personal.resetView()}
      >
        {t("processes.list.resetView")}
      </DropdownMenuItem>
    </>
  );
}

const MENU_ITEM_TOUCH_TARGET = "min-h-11 md:min-h-0";
