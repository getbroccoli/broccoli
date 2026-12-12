import type { ReactNode } from "react";

import { EmployeeFilterBar } from "@/features/employees";

import { RecordListToolbar } from "./RecordListToolbar";
import type { useRecordList } from "./useRecordList";

type Props = {
  list: Pick<ReturnType<typeof useRecordList>, "query" | "changeSearch" | "viewer">;
  hidden: boolean;
  filterBar: boolean;
  reopen?: () => void;
  actions?: ReactNode;
};

/** A record list's view and column controls, and its viewer filters when enabled. */
export function RecordListControls({ list, hidden, filterBar, reopen, actions }: Props) {
  const { query, changeSearch, viewer } = list;
  const toolbar = (
    <RecordListToolbar
      query={query}
      changeSearch={(patch) => {
        if (!filterBar) reopen?.();
        changeSearch(patch);
      }}
      actions={actions}
    />
  );
  return (
    <div hidden={hidden}>
      {filterBar ? (
        <EmployeeFilterBar
          fields={viewer.chipFields}
          chips={viewer.chips}
          onChange={(next) => {
            reopen?.();
            viewer.setChips(next);
          }}
          maxChips={query.filterSlots}
        >
          {toolbar}
        </EmployeeFilterBar>
      ) : (
        toolbar
      )}
    </div>
  );
}
