import { GroupMenu, SortMenu } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { ColumnsPicker } from "./ColumnsPicker";
import { RecordListExport } from "./RecordListExport";
import type { RecordListToolbarProps } from "./recordListToolbar";

type Props = RecordListToolbarProps & { sorts: boolean };

/** The right of a record list's toolbar: its actions, Export CSV, Group, Sort and Columns. */
export function RecordListToolbarEnd({ list, actions, sorts, recordType }: Props) {
  const { query, changeSearch } = list;
  return (
    <>
      {actions && <div className="mr-1 flex flex-wrap gap-2 empty:hidden">{actions}</div>}
      {recordType && <RecordListExport recordType={recordType} list={list} />}
      {query.groupFields.length > 0 && (
        <GroupMenu
          fields={query.groupFields.map(({ name, label }) => ({
            name,
            label,
            unavailable: list.tooManyGroups.has(name)
              ? t("processes.list.tooManyGroups")
              : undefined,
          }))}
          value={query.group?.name}
          onChange={(group) => changeSearch({ group, folded: undefined })}
        />
      )}
      {sorts && (
        <SortMenu
          // Every field the list may sort by, so a hidden sorted column still names the sort.
          columns={query.allowedFields.flatMap(({ name, label, sortable }) =>
            sortable ? [{ sortKey: name, header: label }] : [],
          )}
          sort={query.sort ?? { key: "", direction: "asc" }}
          onSortChange={({ key, direction }) =>
            changeSearch({ sort: direction === "asc" ? key : `-${key}` })
          }
        />
      )}
      {query.hasColumnMenu && <ColumnsPicker list={list} />}
    </>
  );
}
