import type { AppRecordListProps } from "@getbroccoli/web-sdk/records";

import { PageScopeContext } from "./pageScope";
import { RecordListView } from "./RecordList";

/** The app's record list on a module's own screen, outside an app page. */
export function AppRecordList({
  list,
  hrefOf,
  onOpen,
  actions,
  selection,
  bulkActions,
  cells,
  ownColumns,
  onRowsShown,
  ...settings
}: AppRecordListProps) {
  const canSelect = selection?.canSelect;
  return (
    <PageScopeContext value={list}>
      <RecordListView
        settings={settings}
        pick={{ open: ({ id }) => onOpen(id), addressOf: ({ id }) => hrefOf(id) }}
        selection={
          selection && {
            picked: selection.ids,
            onChange: selection.onChange,
            canSelect: canSelect && (({ id }) => canSelect(id)),
          }
        }
        slots={{ actions, bulkActions }}
        cells={cells}
        ownColumns={ownColumns}
        onRowsShown={onRowsShown}
      />
    </PageScopeContext>
  );
}
