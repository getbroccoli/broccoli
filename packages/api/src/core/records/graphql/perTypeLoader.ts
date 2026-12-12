import DataLoader from "dataloader";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import { perRequest } from "../../graphql";
import type { RecordHistoryReaderService } from "../app";

/** One record of one type, as history lines and access reads name it. */
export type RecordKey = Pick<HistoryLine, "recordType" | "recordId">;

export function keyOf({ recordType, recordId }: RecordKey): string {
  return `${recordType}:${recordId}`;
}

/**
 * `AnyRecord.access` and `RecordRow.createdBy`: one read per record type and request, however many
 * records a list holds; a record the read leaves out loads as `missing`.
 */
export function perTypeLoader<Value>(
  read: (
    ...args: Parameters<RecordHistoryReaderService["readAccess"]>
  ) => Promise<Map<string, Value>>,
  missing: Value,
) {
  return perRequest(
    (context) =>
      new DataLoader<RecordKey, Value, string>(
        async (keys) => {
          const found = new Map<string, Value>();
          for (const [recordType, ofType] of Map.groupBy(keys, (key) => key.recordType)) {
            const ids = ofType.map((key) => key.recordId);
            const values = await read(context.getActor(), recordType, ids);
            for (const [id, value] of values) found.set(keyOf({ recordType, recordId: id }), value);
          }
          return keys.map((key) => found.get(keyOf(key)) ?? missing);
        },
        { cacheKeyFn: keyOf },
      ),
  );
}
