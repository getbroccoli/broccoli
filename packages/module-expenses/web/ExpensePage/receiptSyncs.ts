export interface ReceiptSyncCall {
  attachmentId: string;
  removed: boolean;
}

/** Syncs added and removed attachments. The first list is only remembered, so opening a page does not queue. */
export function attachmentSyncs(
  seen: readonly string[] | null,
  next: readonly string[],
): { seen: readonly string[]; calls: ReceiptSyncCall[] } {
  if (seen === null) return { seen: next, calls: [] };
  const staying = new Set(next);
  const known = new Set(seen);
  const calls = [
    ...seen
      .filter((id) => !staying.has(id))
      .map((attachmentId) => ({ attachmentId, removed: true })),
    ...next
      .filter((id) => !known.has(id))
      .map((attachmentId) => ({ attachmentId, removed: false })),
  ];
  return { seen: next, calls };
}

/** Runs each sync to completion before the next. A replacement removes the old file before it queues the new one. */
export async function runReceiptSyncs(
  calls: readonly ReceiptSyncCall[],
  sync: (call: ReceiptSyncCall) => Promise<unknown>,
): Promise<void> {
  for (const call of calls) await sync(call);
}
