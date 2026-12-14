import { DropdownMenuItem } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { list: RecordListToolbarList };

/** A record list's "…" menu items: Reset columns and Reset view. */
export function RecordListToolbarMenu({ list: { query, changeSearch } }: Props) {
  return (
    <>
      {query.hasColumnMenu && (
        <DropdownMenuItem onClick={() => changeSearch({ columns: undefined })}>
          {t("processes.list.resetColumns")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() =>
          changeSearch({
            sort: undefined,
            filter: undefined,
            columns: undefined,
            chips: undefined,
            group: undefined,
            folded: undefined,
          })
        }
      >
        {t("processes.list.resetView")}
      </DropdownMenuItem>
    </>
  );
}
