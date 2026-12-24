import { parseUuid } from "@getbroccoli/sdk";
import { formatDay, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import { moneyText } from "@getbroccoli/sdk/money";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { claimRepository, type StoredClaim } from "../db";
import type { PaymentMethod } from "../domain";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import { claimLabel, methodText } from "./paymentText";

/** What the paid email says about one Mark paid action. */
export interface PaidEmailValues {
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  claims: { title: string; total: string }[];
}

/** Emails an employee once when Finance marks their claims paid. */
export function claimPaidEmail(orm: Orm): NotificationEmailTemplate<PaidEmailValues> {
  return {
    recordType: CLAIM_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const claims = await paidClaimsInBatch(orm, recordId);
      const first = claims[0];
      if (!first?.paidOn || !first.paymentMethod) return null;
      const paidOn = parseCalendarDate(first.paidOn);
      if (!paidOn) return null;
      return {
        values: {
          paidOn: formatDay(paidOn, todayInLondon()),
          method: first.paymentMethod,
          reference: first.paymentReference,
          claims: claims.map((claim) => ({
            title: claimLabel(claim.title),
            total: moneyText({ minor: claim.totalMinor, currency: claim.totalCurrency }),
          })),
        },
        senderName: null,
      };
    },
    render: renderClaimPaid,
  };
}

/** The paid email, from values already read. */
export function renderClaimPaid({
  paidOn,
  method,
  reference,
  claims,
}: PaidEmailValues): NotificationEmailContent {
  const one = claims.length === 1;
  const referenceText = reference ? ` Reference ${reference}.` : "";
  return {
    subject: one ? "Your expense claim was paid" : "Your expense claims were paid",
    blocks: [
      {
        type: "paragraph",
        text: `Finance marked ${one ? "this claim" : "these claims"} paid on ${paidOn}${methodText(method)}.${referenceText}`,
      },
      ...claims.map((claim) => ({
        type: "paragraph" as const,
        text: `${claim.title} · ${claim.total}`,
      })),
    ],
    action: { label: "Open expenses", path: "/expenses", hint: "See your claims." },
    reason: "Finance paid your expense claim",
  };
}

/** The claims of this employee's batch that are still paid; none once the named claim is not. */
async function paidClaimsInBatch(orm: Orm, recordId: string): Promise<StoredClaim[]> {
  const id = parseUuid(recordId);
  const [claim] = id ? await claimRepository(orm).findByIds([id]) : [];
  if (!claim?.paymentBatchId || claim.status !== "paid") return [];
  const batch = await claimRepository(orm).findByBatch(claim.paymentBatchId);
  return batch.filter((item) => item.employeeId === claim.employeeId && item.status === "paid");
}
