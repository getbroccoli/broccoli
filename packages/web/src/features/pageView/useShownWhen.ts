import { isFieldShown } from "@getbroccoli/sdk/customFields";

import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

/** Where an element shows: while this record's field holds one of `values`. */
export type ShownWhen = { recordType: string; recordId: unknown; field: string; values: string[] };

/** Whether the record holds a value the element shows for, as the viewer reads it; false until read. */
export function useShownWhen(shownWhen: ShownWhen): boolean {
  const { recordType, recordId, field } = shownWhen;
  const record = usePageRecord(recordType, idOf(recordId), [field]);
  return record.status === "ready" && isFieldShown({ shownWhen }, record.values);
}
