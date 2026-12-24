import type { ChangedRecord } from "@/apollo";

import { type LiveRead, queueLiveRead } from "./queueLiveRead";

/** Above this many changed records, they are read again by type, as the server's own messages do. */
const NAMED_RECORDS_CAP = 100;

/**
 * Gathers the records a burst of live messages names and hands them to `read` together, so an
 * import that saves thousands of records one by one refreshes the page a few times, not once each.
 */
export function queueRecordChanges(
  read: (records: readonly ChangedRecord[]) => Promise<void>,
  delayMs: number,
): { add: (records: readonly ChangedRecord[]) => void; dispose: LiveRead["dispose"] } {
  let gathered: ChangedRecord[] = [];
  const queue = queueLiveRead(() => {
    const records = gathered;
    gathered = [];
    return read(records.length > NAMED_RECORDS_CAP ? typesOf(records) : records);
  }, delayMs);
  return {
    add: (records) => {
      gathered.push(...records);
      queue.request();
    },
    dispose: queue.dispose,
  };
}

function typesOf(records: readonly ChangedRecord[]): ChangedRecord[] {
  return [...new Set(records.map(({ type }) => type))].map((type) => ({ type }));
}
