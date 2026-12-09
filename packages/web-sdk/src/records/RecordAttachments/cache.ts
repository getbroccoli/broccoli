import { type ApolloCache, evictRecord } from "../../data";

/** Drops a deleted attachment from the cache, so every cached list reads without it. */
export function forgetRecordAttachment(cache: ApolloCache, attachmentId: string): void {
  evictRecord(cache, "RecordAttachment", attachmentId);
}
