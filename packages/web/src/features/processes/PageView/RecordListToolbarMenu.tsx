import { DropdownMenuItem, DropdownMenuSeparator } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { list: RecordListToolbarList };

/** A record list's "…" menu items: view actions, Move left/right, Reset columns and Reset view. */
export function RecordListToolbarMenu({ list: { query, changeSearch, personal } }: Props) {
  const moveState = personal.moveState;
  const showMoves = personal.enabled && moveState.position > 0 && moveState.ownCount > 1;
  return (
    <>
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
