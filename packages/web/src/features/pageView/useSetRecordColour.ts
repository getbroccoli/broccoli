import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { RecordHistoryDocument, SetRecordColourDocument } from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";

/** Saves a record's colour; its answer updates every cached link to the record. */
export function useSetRecordColour() {
  return usePayloadMutation(SetRecordColourDocument, {
    // Lists keep their rows out of the cache, so they read again.
    update: (_cache, { data }) => {
      if (data && !data.records.setColour.error) recordListsRevision(recordListsRevision() + 1);
    },
    refetch: [RecordHistoryDocument],
    awaitRefetch: false,
  });
}
