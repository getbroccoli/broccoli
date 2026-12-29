import { portFilterOf } from "@getbroccoli/web-sdk/pages";
import { useRecordExports } from "@getbroccoli/web-sdk/records";

import type { ListRecordType } from "../listField";
import type { RecordListToolbarList } from "./recordListToolbar";

/**
 * What a list exports: its record type as CSV, and in the formats modules register, every record
 * its conditions match now. `type` is undefined while it loads or when the viewer may not read it.
 */
export function useRecordListExports(
  recordTypeId: string,
  type: ListRecordType | undefined,
  { query, viewer }: Pick<RecordListToolbarList, "query" | "viewer">,
) {
  const recordType = type && recordTypeId;
  const { menuItems, panel } = useRecordExports({
    recordType,
    words: {
      one: type?.label.toLowerCase() ?? "",
      other: type?.labelPlural.toLowerCase() ?? "",
    },
    readRecords: () => ({
      filter: [...query.filter.map(portFilterOf), ...viewer.chipFilters],
      search: query.search,
      order: query.order,
    }),
  });
  return { toolbar: { recordType, exportItems: menuItems }, panel };
}
