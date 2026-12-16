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
  /** The searched fields' labels shown under the filter field's search entry. */
  searchHint: string | undefined;
  /** The filter input's placeholder naming the records and fields it searches. */
  searchPlaceholder: string | undefined;
  actions?: ReactNode;
};

export type RecordListToolbarList = Pick<
  ReturnType<typeof useRecordList>,
  "query" | "changeSearch" | "setAfter" | "viewer" | "tooManyGroups" | "personal"
>;

/**
 * A record list's toolbar parts, its changes reopening a folded list first, for `DataTable` or
 * `TableToolbar`: views and filters on the left, their chips beside the actions' row; resets in
 * the "…" menu.
 */
export function recordListToolbar({
  list,
  reopen,
  inCard,
  ...props
}: RecordListToolbarProps & { reopen?: () => void; inCard: boolean }) {
  const personal = {
    ...list.personal,
    changeView: (slug: string) => {
      reopen?.();
      list.personal.changeView(slug);
    },
    resetView: () => {
      reopen?.();
      return list.personal.resetView();
    },
  };
  const parts: RecordListToolbarProps = {
    ...props,
    list: {
      ...list,
      personal,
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
  const main = hasToolbar || views.length > 0 || list.personal.canRestore;
  // Every field the list may sort by, so hiding the sorted column never hides its sort.
  const sorts = main && list.query.allowedFields.some(({ sortable }) => sortable);
  return {
    start: (actions: ReactNode) => (
      <RecordListToolbarStart
        {...parts}
        visibility={inCard ? "mobile" : "always"}
        trailing={actions}
      />
    ),
    desktopStart: (actions: ReactNode) => (
      <RecordListToolbarStart {...parts} visibility="desktop" trailing={actions} />
    ),
    end: (props.actions || sorts || hasColumnMenu || list.query.groupFields.length > 0) && (
      <RecordListToolbarEnd {...parts} sorts={sorts} />
    ),
    menu: main && <RecordListToolbarMenu list={parts.list} />,
  };
}

/** Builds a list's toolbar when it shows its own controls; `reopen` reopens a folded list first. */
export function recordListToolbarFor(
  list: RecordListToolbarList,
  columns: RecordListToolbarProps["columns"],
  filterBar: boolean,
  searchHint: string | undefined,
  searchPlaceholder: string | undefined,
  reopenFolded: boolean,
  inCard: boolean,
  actions: ReactNode,
  reopen: () => void,
) {
  return recordListToolbar({
    list,
    columns,
    filterBar,
    searchHint,
    searchPlaceholder,
    reopen: reopenFolded ? reopen : undefined,
    inCard,
    actions,
  });
}
