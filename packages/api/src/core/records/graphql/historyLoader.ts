import DataLoader from "dataloader";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Connection } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import { perRequest } from "../../graphql";
import type { RecordHistoryReaderService } from "../app";
import type { RecordKey } from "./perTypeLoader";

/**
 * `RecordRow.history`: one read per record type and page arguments, however many rows a page
 * holds. One allowance per request: each distinct page counts its `first` lines once, and asking
 * for more than the allowance is refused before any history is read.
 */
export function historyLoader(reader: RecordHistoryReaderService) {
  return perRequest((context) => {
    let allowance = HISTORY_LINES_MAX;
    return new DataLoader<HistoryKey, Connection<HistoryLine>, string>(
      async (keys) => {
        const pages = [
          ...Map.groupBy(keys, (key) => historyKeyOf({ ...key, recordId: "" })).values(),
        ];
        // A page size out of range is refused as its own error, so it spends nothing.
        const asked = keys
          .filter(({ first }) => first >= 1 && first <= HISTORY_LINES_MAX)
          .reduce((sum, { first }) => sum + first, 0);
        if (asked > allowance) {
          return keys.map(() => invalidInput([{ field: "first", code: "out_of_range" }]));
        }
        allowance -= asked;
        const found = new Map<string, Connection<HistoryLine> | Error>();
        for (const page of pages) {
          const { recordType, first, after } = page[0]!;
          const ids = page.map(({ recordId }) => recordId);
          try {
            const read = await reader.readHistories(context.getActor(), recordType, ids, {
              first,
              after,
            });
            for (const [recordId, connection] of read) {
              found.set(historyKeyOf({ recordType, recordId, first, after }), connection);
            }
          } catch (error) {
            // An invalid page refuses only the selections that asked for it.
            for (const key of page) found.set(historyKeyOf(key), error as Error);
          }
        }
        // A row the caller may not read the history of is refused, as `recordHistory` refuses it.
        return keys.map(
          (key) =>
            found.get(historyKeyOf(key)) ??
            new ApplicationError("FORBIDDEN", "You cannot read this history."),
        );
      },
      { cacheKeyFn: historyKeyOf },
    );
  });
}

/** One record's history page, as `RecordRow.history` asks for it. */
type HistoryKey = RecordKey & { first: number; after: string | null | undefined };

function historyKeyOf({ recordType, recordId, first, after }: HistoryKey): string {
  return JSON.stringify([recordType, first, after ?? null, recordId]);
}

/** The most history lines one request's `RecordRow.history` selections may ask for, as one history page may. */
const HISTORY_LINES_MAX = 10_000;
