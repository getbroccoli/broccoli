import { DropdownMenuItem, DropdownMenuSeparator } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { list: RecordListToolbarList };

/** A record list's "…" menu items: Reset columns and Reset view. */
export function RecordListToolbarMenu({ list: { query, changeSearch, personal } }: Props) {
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
