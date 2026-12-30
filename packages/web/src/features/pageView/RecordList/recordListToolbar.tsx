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
  count: ReactNode;
  /** The searched fields' labels shown under the filter field's search entry. */
  searchHint: string | undefined;
  /** The filter input's placeholder naming the records and fields it searches. */
  searchPlaceholder: string | undefined;
  /** The record type an export downloads, when the viewer may read its list. */
  recordType?: string;
  /** The fields that download holds. */
  exportFields: readonly string[];
  /** The "…" menu's items for the record type's other export formats. */
  exportItems?: ReactNode;
  /** Opens the spreadsheet import, when the viewer may import the list's records. */
  onImport?: () => void;
  /** The "…" menu's items of the list's own, the Buttons of its `menu` slot. */
  menuItems?: ReactNode;
  /** The list's own buttons, when they have no row above the table. */
  actions?: ReactNode;
};

export type RecordListToolbarList = Pick<
  ReturnType<typeof useRecordList>,
  "query" | "changeSearch" | "viewer" | "tooManyGroups" | "personal"
>;

/**
 * A record list's toolbar parts for `DataTable` or `TableToolbar`: filters on the left, Group,
 * Sort and Columns on the right, the table's own actions in the "…" menu.
 */
export function recordListToolbar(props: RecordListToolbarProps) {
  const { list, recordType, exportFields, exportItems, onImport, menuItems, actions } = props;
  const { hasToolbar, views, hasColumnMenu, allowedFields, groupFields } = list.query;
  const { canRestore } = list.personal;
  // Every field the list may sort by, so hiding the sorted column never hides its sort.
  const sorts =
    (hasToolbar || views.length > 0 || canRestore) &&
    allowedFields.some(({ sortable }) => sortable);
  return {
    start: (actions: ReactNode) => (
      <RecordListToolbarStart
        {...props}
        trailing={
          <>
            {props.count}
            {actions}
          </>
        }
      />
    ),
    end: (actions || sorts || hasColumnMenu || groupFields.length > 0) && (
      <>
        <RecordListToolbarEnd {...props} sorts={sorts} />
        {actions}
      </>
    ),
    menu: (recordType || onImport || hasColumnMenu || canRestore) && (
      <RecordListToolbarMenu
        list={list}
        recordType={recordType}
        exportFields={exportFields}
        exportItems={exportItems}
        onImport={onImport}
        menuItems={menuItems}
      />
    ),
  };
}

/** The list whose changes open it first, for a folded list that is empty. */
export function reopeningList<List extends RecordListToolbarList>(
  list: List,
  reopen: (() => void) | undefined,
): List {
  if (!reopen) return list;
  const { personal, viewer, changeSearch } = list;
  return {
    ...list,
    personal: {
      ...personal,
      changeView: (slug: string) => {
        reopen();
        personal.changeView(slug);
      },
    },
    changeSearch: (patch: Parameters<List["changeSearch"]>[0]) => {
      reopen();
      changeSearch(patch);
    },
    viewer: {
      ...viewer,
      setChips: (next: Parameters<List["viewer"]["setChips"]>[0]) => {
        reopen();
        viewer.setChips(next);
      },
    },
  };
}
