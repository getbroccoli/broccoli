import type { ReactNode } from "react";

import { RecordListSearchNotice } from "./RecordListSearchNotice";
import type { useRecordList } from "./useRecordList";

/** The list's no-rows notice, or the error notice when the read failed. */
export function recordListSearchNoticeOf(
  notice: ReactNode,
  noRows: boolean,
  { type, query, viewer }: Pick<ReturnType<typeof useRecordList>, "type" | "query" | "viewer">,
  actions: { showAll: () => void; clear: () => void },
  viewEmpty: string | undefined,
): ReactNode {
  if (notice) return notice;
  if (!noRows) return undefined;
  return (
    <RecordListSearchNotice
      search={query.search}
      labelPlural={type?.labelPlural}
      viewName={query.viewName}
      filters={query.searchFilters}
      fields={viewer.chipFields}
      onSearchAll={actions.showAll}
      onClearSearch={actions.clear}
      canSearchAll={query.searchCanBroaden}
      viewEmpty={viewEmpty}
    />
  );
}
