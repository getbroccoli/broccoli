import { SortMenu } from "@getbroccoli/web-sdk/ui";

import { ColumnsPicker } from "./ColumnsPicker";
import type { RecordListToolbarProps } from "./recordListToolbar";

type Props = RecordListToolbarProps & { sorts: boolean };

/** The right of a record list's toolbar: its actions, Sort and Columns. */
export function RecordListToolbarEnd({ list, columns, actions, sorts }: Props) {
  const { query, changeSearch } = list;
  return (
    <>
      {actions && <div className="mr-1 flex flex-wrap gap-2 empty:hidden">{actions}</div>}
      {sorts && (
        <SortMenu
          columns={columns.flatMap(({ sortKey, header }) => (sortKey ? [{ sortKey, header }] : []))}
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
