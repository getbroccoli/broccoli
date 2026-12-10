import type { Tx } from "@getbroccoli/sdk/db";
import type { FieldChange, RecordOperation } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";
import type { ProfileGrantsChange } from "../../../core/security";
import { describeGrants } from "../domain";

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

/** Appends one grants line to each profile whose grants lost a deleted field's name, in the delete's transaction. */
export async function appendFieldNamesRemoved(
  ctx: SecurityContext,
  tx: Tx,
  changes: readonly ProfileGrantsChange[],
): Promise<void> {
  for (const { key, before, after } of changes) {
    await appendProfileChange(ctx, tx, {
      operation: "UPDATED",
      profileKey: key,
      changes: [
        { field: "grants", oldValue: describeGrants(before), newValue: describeGrants(after) },
      ],
    });
  }
}
