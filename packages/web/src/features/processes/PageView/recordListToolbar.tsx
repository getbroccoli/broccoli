import type { ReactNode } from "react";

import { RecordListToolbarEnd } from "./RecordListToolbarEnd";
import { RecordListToolbarMenu } from "./RecordListToolbarMenu";
import { RecordListToolbarStart } from "./RecordListToolbarStart";
import type { useRecordList } from "./useRecordList";

export type RecordListToolbarProps = {
  list: RecordListToolbarList;
  /** The table's columns; those with a sort key fill the Sort menu. */
  columns: readonly { sortKey?: string; header: string }[];
  filterBar: boolean;
  /** The record type's title field, which the filter field offers to find typed text in. */
  titleField: string | undefined;
  actions?: ReactNode;
};

export type RecordListToolbarList = Pick<
  ReturnType<typeof useRecordList>,
  "query" | "changeSearch" | "viewer" | "tooManyGroups" | "personal"
>;

/**
 * A record list's toolbar parts, its changes reopening a folded list first, for `DataTable` or
 * `TableToolbar`: views and filters on the left, their chips beside the actions' row; resets in
 * the "…" menu.
 */
export function recordListToolbar({
  list,
  reopen,
  ...props
}: RecordListToolbarProps & { reopen?: () => void }) {
  const parts: RecordListToolbarProps = {
    ...props,
    list: {
      ...list,
      changeSearch: (patch) => {
        reopen?.();
        list.changeSearch(patch);
      },
      viewer: {
        ...list.viewer,
        setChips: (next) => {
          reopen?.();
          list.viewer.setChips(next);
        },
      },
    },
  };
  const { hasToolbar, views, hasColumnMenu } = list.query;
  const main = hasToolbar || views.length > 0;
  // Every field the list may sort by, so hiding the sorted column never hides its sort.
  const sorts = main && list.query.allowedFields.some(({ sortable }) => sortable);
  return {
    start: (actions: ReactNode) => <RecordListToolbarStart {...parts} trailing={actions} />,
    end: (props.actions || sorts || hasColumnMenu || list.query.groupFields.length > 0) && (
      <RecordListToolbarEnd {...parts} sorts={sorts} />
    ),
    menu: main && <RecordListToolbarMenu list={parts.list} />,
  };
}
