import type { Tx } from "@broccoli/sdk/db";
import type { FieldChange, RecordOperation } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";

const recordHistory = createRecordHistoryService();

/** Appends one line on a profile's stable key in the write's transaction; a save of nothing appends none. */
export async function appendProfileChange(
  ctx: SecurityContext,
  tx: Tx,
  {
    operation,
    profileKey,
    changes,
  }: { operation: RecordOperation; profileKey: string; changes: readonly FieldChange[] },
): Promise<void> {
  if (changes.length === 0) return;
  await recordHistory.append(ctx, tx, {
    recordType: "permission_profile",
    operation,
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: profileKey, changes: [...changes] }],
  });
}
