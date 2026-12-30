import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";

import type { InstanceMailer } from "../../../../core/instance";
import { MailRefusedError, senderName } from "../../../../integrations/mail";
import { employeeRepository } from "../../db";
import {
  BANK_DETAILS_CHANGED_TEMPLATE,
  type BankDetailsChangedValues,
} from "./bankDetailsChanged.email";

/** One bank details email; it holds no details, so the job queue never stores them. */
export interface EmailBankDetailsChangedJob {
  employeeId: string;
  /** The change's history line, which keys the email so a retry sends it once. */
  historyId: string;
  /** Null when the changer had no employee. */
  changedByEmployeeId: string | null;
  /** ISO time of the change. */
  changedAt: string;
  removed: boolean;
}

/**
 * Emails the person that their bank details changed, with the mail choice saved when the job runs.
 * No email chosen, a removed person or one who has not joined sends nothing.
 */
export function emailBankDetailsChangedJob({
  orm,
  logger,
  readMailer,
  readCompanyName,
}: {
  orm: Orm;
  logger: Logger;
  readMailer: () => Promise<InstanceMailer | null>;
  readCompanyName: () => Promise<string>;
}): JobHandlers {
  return {
    "employees.emailBankDetailsChanged": {
      run: async (job) => {
        const { employeeId, historyId } = job;
        const dropped = (why: string) =>
          logger.info({ employeeId, historyId, why }, "Bank details email dropped");
        const saved = await readMailer();
        if (!saved) return dropped("no_email_chosen");
        const [person, changer, companyName] = await Promise.all([
          employeeRepository(orm).findById(employeeId),
          job.changedByEmployeeId && job.changedByEmployeeId !== employeeId
            ? employeeRepository(orm).findById(job.changedByEmployeeId)
            : null,
          readCompanyName(),
        ]);
        if (!person) return dropped("employee_gone");
        if (!person.userId || !person.email) return dropped("not_joined");
        const link = `${saved.linkOrigin}/people/${employeeId}`;
        try {
          const { messageId } = await saved.mailer.send({
            template: BANK_DETAILS_CHANGED_TEMPLATE,
            values: {
              recipient: person.email,
              companyName,
              changer: changerOf(job, changer),
              removed: job.removed,
              changedAt: new Date(job.changedAt),
              link,
            },
            to: person.email,
            fromName: senderName(null, companyName, saved.sendsThroughBroccoli),
            idempotencyKey: historyId,
          });
          logger.info({ employeeId, historyId, messageId }, "Bank details email sent");
        } catch (error) {
          if (!(error instanceof MailRefusedError) || error.retryable) throw error;
          logger.warn({ employeeId, historyId }, "Bank details email refused");
        }
      },
      onFailed: ({ employeeId, historyId }) => {
        logger.error({ employeeId, historyId }, "Bank details email failed after retries");
        return Promise.resolve();
      },
    },
  };
}

/** A changer deleted since reads as an admin, as one with no employee does. */
function changerOf(
  { employeeId, changedByEmployeeId }: EmailBankDetailsChangedJob,
  changer: Employee | null,
): BankDetailsChangedValues["changer"] {
  if (changedByEmployeeId === employeeId) return { kind: "SELF" };
  return changer
    ? { kind: "PERSON", name: `${changer.firstName} ${changer.lastName}` }
    : { kind: "ADMIN" };
}
