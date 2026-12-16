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
          <DropdownMenuItem onClick={personal.openRenameView}>
            {t("processes.list.renameView")}
          </DropdownMenuItem>
          {personal.canDelete && (
            <DropdownMenuItem onClick={personal.askDelete}>
              {t("processes.list.deleteView")}
            </DropdownMenuItem>
          )}
          {showMoves && (
            <>
              <DropdownMenuItem
                disabled={!moveState.canMoveLeft}
                onClick={() => personal.moveOwnView(query.view ?? null, -1)}
              >
                {t("processes.list.moveViewLeft")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!moveState.canMoveRight}
                onClick={() => personal.moveOwnView(query.view ?? null, 1)}
              >
                {t("processes.list.moveViewRight")}
              </DropdownMenuItem>
            </>
          )}
          {personal.canRestore && (
            <DropdownMenuItem onClick={() => void personal.restore()}>
              {t("processes.list.restoreBuiltIns")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
        </>
      )}
      {query.hasColumnMenu && (
        <DropdownMenuItem onClick={() => changeSearch({ columns: undefined })}>
          {t("processes.list.resetColumns")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => void personal.resetView()}>
        {t("processes.list.resetView")}
      </DropdownMenuItem>
    </>
  );
}
