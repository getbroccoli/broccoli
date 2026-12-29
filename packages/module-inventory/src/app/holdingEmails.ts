import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Holding } from "../db";
import { HOLDING_RECORD_TYPE } from "./names";

export const HANDED_OUT_EMAIL = "inventory.asset_handed_out";
export const TAKEN_BACK_EMAIL = "inventory.asset_taken_back";

/**
 * Sends the holder one email about these holdings of theirs, which one transaction opened or
 * closed. A refusal, such as a holder who hasn't joined, leaves the change made.
 */
export async function notifyHolder(
  { notifications, logger }: { notifications?: Notifications; logger?: Logger },
  ctx: SecurityContext,
  tx: Tx,
  holdings: readonly Holding[],
  emailTemplateKey: typeof HANDED_OUT_EMAIL | typeof TAKEN_BACK_EMAIL,
): Promise<void> {
  const [first] = holdings;
  if (!notifications || !first) return;
  try {
    await notifications.forPageAction(ctx, tx).notify({
      recipient: { kind: "employee", employeeId: first.employeeId },
      emailTemplateKey,
      record: { recordType: HOLDING_RECORD_TYPE, recordId: first.id },
      key: `${emailTemplateKey}:${first.id}`,
    });
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    logger?.info({ holdingId: first.id, code: error.code }, "Holder not emailed");
  }
}
