import { z } from "zod";
import type { Logger } from "@broccoli/sdk";
import type { JobHandlers, JobQueue, Jobs } from "@broccoli/sdk/jobs";
import type { Notifications, NotifyOutcome } from "@broccoli/sdk/notifications";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import type { InstanceMailer } from "../../instance";
import type { ProcessActionRegistration, ProcessActionRegistrations } from "../../processes";
import { type EmailTemplate, MailRefusedError, senderName } from "../../../integrations/mail";
import type { NotificationPeoplePort } from "../ports";
import type { NotifyParams } from "./registrations";

/** What every notification email gets besides its own values. */
export interface NotificationEmailContext {
  recipientEmail: string;
  linkOrigin: string;
  companyName: string;
}

/** An email a module registers for its records, by key, such as "tasks.task_assigned". */
export interface NotificationEmailTemplateRegistration<Values> {
  template: EmailTemplate<Values & NotificationEmailContext>;
  /**
   * The record as it is now for this recipient, and who the email comes from; null drops it, when
   * the record is gone or the recipient may no longer see it.
   */
  readValues(
    recordId: string,
    recipientEmployeeId: string,
  ): Promise<{ values: Values; senderName: string | null } | null>;
}

export type NotificationEmailTemplateRegistrations = Readonly<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each key has its own values.
  Record<string, NotificationEmailTemplateRegistration<any>>
>;

export interface NotificationsDependencies {
  jobs: JobQueue;
  logger: Logger;
  /** The registered record types; a notify step reads its recipient from the run's record. */
  recordTypes: RecordTypeRegistry;
  emailTemplates: NotificationEmailTemplateRegistrations;
  people: NotificationPeoplePort;
  readMailer: () => Promise<InstanceMailer | null>;
  readCompanyName: () => Promise<string>;
}

/** Notifications: the handle, the `notifications.notify` action process steps run, and the job that emails. */
export interface NotificationService extends Notifications {
  actions: ProcessActionRegistrations;
  jobs: JobHandlers;
}

/**
 * A notify step says who to tell and with which email; the send job is the only place that knows
 * about email, so another channel later changes no process.
 */
export function createNotifications(dependencies: NotificationsDependencies): NotificationService {
  const notifications = notificationsHandle(dependencies);
  return {
    ...notifications,
    actions: { "notifications.notify": notifyAction(dependencies, notifications) },
    jobs: { "notifications.send": sendJob(dependencies) },
  };
}

function notificationsHandle({ jobs }: NotificationsDependencies): Notifications {
  return {
    trusted: (tx) => ({
      async notify({ recipientEmployeeId, byEmployeeId, emailTemplateKey, record, key }) {
        const outcome = notifyOutcome(recipientEmployeeId, byEmployeeId);
        if (outcome === "queued") {
          await jobs.send(tx, "notifications.send", {
            recipient: { employeeId: recipientEmployeeId! },
            emailTemplateKey,
            record,
            key,
          });
        }
        return outcome;
      },
    }),
  };
}

function notifyAction(
  { recordTypes, emailTemplates }: NotificationsDependencies,
  notifications: Notifications,
): ProcessActionRegistration<NotifyParams> {
  // Read on each check: custom person fields join once they are loaded.
  const employeeFields = () =>
    Object.values(recordTypes).flatMap(
      (registration) => registration?.processes?.employeeFields ?? [],
    );
  // Read on each check: custom person-list fields join once they are loaded.
  const employeeListFields = () =>
    Object.values(recordTypes).flatMap(
      (registration) => registration?.processes?.employeeListFields ?? [],
    );
  return {
    params: z.object({
      recipient: z.discriminatedUnion("kind", [
        z
          .object({
            kind: z.literal("record_employee"),
            field: z.string().refine((field) => employeeFields().includes(field), {
              message: "Not registered",
            }),
          })
          .strict(),
        z
          .object({
            kind: z.literal("record_employees"),
            field: z.string().refine((field) => employeeListFields().includes(field), {
              message: "Not registered",
            }),
          })
          .strict(),
      ]),
      emailTemplateKey: oneOf(Object.keys(emailTemplates)),
    }),
    employeeFieldsOf: (params) => {
      const recipient = (params as { recipient?: { kind?: unknown; field?: unknown } } | null)
        ?.recipient;
      return recipient?.kind === "record_employee" && typeof recipient.field === "string"
        ? [recipient.field]
        : [];
    },
    async run(_ctx, tx, { run, step, params }) {
      const capabilities = recordTypes[run.recordType as keyof RecordTypeRegistry]?.processes;
      if (
        !capabilities?.readEmployees ||
        !capabilities.employeeFields?.includes(params.recipient.field)
      ) {
        throw new Error(`A ${run.recordType} has no employee field ${params.recipient.field}`);
      }
      const employees = await capabilities.readEmployees(tx, run.recordId, [
        params.recipient.field,
      ]);
      const byEmployeeId = (
        run.triggerEvent?.payload as { byEmployeeId?: string | null } | undefined
      )?.byEmployeeId;
      const outcome = await notifications.trusted(tx).notify({
        recipientEmployeeId: employees?.[params.recipient.field] ?? null,
        byEmployeeId: byEmployeeId ?? null,
        emailTemplateKey: params.emailTemplateKey,
        record: { recordType: run.recordType, recordId: run.recordId },
        key: `${run.id}:${step.key}`,
      });
      tx.publish("notifications.notify_decided", {
        runId: run.id,
        stepKey: step.key,
        emailTemplateKey: params.emailTemplateKey,
        outcome,
      });
    },
  };
}

function sendJob({
  logger,
  emailTemplates,
  people,
  readMailer,
  readCompanyName,
}: NotificationsDependencies): NonNullable<JobHandlers["notifications.send"]> {
  return {
    async run(payload) {
      const { key, emailTemplateKey, recipient, record } = payload;
      const log = { key, emailTemplateKey, recordId: record.recordId };
      // Each key has its own values; the template and its reader agree on them.
      const registration: NotificationEmailTemplateRegistration<object> | undefined =
        emailTemplates[emailTemplateKey];
      if (!registration) throw new Error(`No email template ${emailTemplateKey}`);
      const person = await people.readRecipient(recipient.employeeId);
      if (!person?.joined) {
        logger.info(
          { ...log, why: person ? "not_joined" : "recipient_gone" },
          "Notification dropped",
        );
        return;
      }
      const read = await registration.readValues(record.recordId, recipient.employeeId);
      if (!read) {
        logger.info({ ...log, why: "record_gone_or_hidden" }, "Notification dropped");
        return;
      }
      const saved = await readMailer();
      if (!saved) {
        logger.warn({ ...log, why: "no_email_chosen" }, "Notification dropped");
        return;
      }
      const companyName = await readCompanyName();
      try {
        const { messageId } = await saved.mailer.send({
          template: registration.template,
          values: {
            ...read.values,
            recipientEmail: person.email,
            linkOrigin: saved.linkOrigin,
            companyName,
          },
          to: person.email,
          fromName: senderName(read.senderName, companyName, saved.sendsThroughBroccoli),
          idempotencyKey: key,
        });
        logger.info({ ...log, messageId }, "Notification sent");
      } catch (error) {
        if (!(error instanceof MailRefusedError) || error.retryable) throw error;
        logger.warn({ ...log, kind: error.message }, "Notification refused");
      }
    },
    onFailed: ({ key, emailTemplateKey, record }: Jobs["notifications.send"]) =>
      Promise.resolve(
        logger.error(
          { key, emailTemplateKey, recordId: record.recordId },
          "Notification failed after retries",
        ),
      ),
  };
}

/** Nobody is told about their own change; a record with nobody in the field tells nobody. */
function notifyOutcome(recipientId: string | null, byEmployeeId: string | null): NotifyOutcome {
  if (!recipientId) return "no_recipient_for_step";
  return recipientId === byEmployeeId ? "recipient_made_the_change" : "queued";
}

/** A string among `values`; none registered refuses every value. */
function oneOf(values: readonly string[]) {
  return z.string().refine((value) => values.includes(value), { message: "Not registered" });
}
