import {
  RecordListToolbarEnd,
  RecordListToolbarMenu,
  type RecordListToolbarProps,
  RecordListToolbarStart,
} from "./RecordListToolbar";

/**
 * A record list's toolbar parts, its changes reopening a folded list first, for `DataTable` or `TableToolbar`: views and filters on the left;
 * the list's actions, Sort and Columns on the right; resets in the "…" menu.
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
  const sorts = main && props.columns.some(({ sortKey }) => sortKey);
  return {
    start: <RecordListToolbarStart {...parts} />,
    end: (props.actions || sorts || hasColumnMenu) && (
      <RecordListToolbarEnd {...parts} sorts={sorts} />
    ),
    menu: main && <RecordListToolbarMenu list={parts.list} />,
  };
}
