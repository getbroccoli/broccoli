import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";

import { claimRepository } from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import { claimLabel } from "./paymentText";

/** What the undo email says. */
export interface UndoEmailValues {
  claimId: string;
  title: string;
  reason: string;
}

/** Emails an employee when Finance undoes a payment of their claim. */
export function paymentUndoneEmail(
  orm: Orm,
  records: Records,
): NotificationEmailTemplate<UndoEmailValues> {
  return {
    recordType: CLAIM_RECORD_TYPE,
    readValues: async (recipient, recordId) => {
      const id = parseUuid(recordId);
      const [claim] = id ? await claimRepository(orm).findByIds([id]) : [];
      if (!claim || claim.status !== "to_pay") return null;
      const history = await records.readHistory(recipient, CLAIM_RECORD_TYPE, claim.id, {
        first: 20,
      });
      const reason = history.edges.find(({ node }) => node.cause.kind === "expenses.payment_undone")
        ?.node.reason;
      if (!reason) return null;
      return {
        values: { claimId: claim.id, title: claimLabel(claim.title), reason },
        senderName: null,
      };
    },
    render: renderPaymentUndone,
  };
}

/** The undo email, from values already read. */
export function renderPaymentUndone({
  claimId,
  title,
  reason,
}: UndoEmailValues): NotificationEmailContent {
  return {
    subject: "A payment was undone",
    blocks: [{ type: "paragraph", text: `${title} is back in To pay. ${reason}` }],
    action: {
      label: "Open the claim",
      path: `/expenses/claims/${claimId}`,
      hint: "See the claim.",
    },
    reason: "Finance undid a payment of your expense claim",
  };
}
