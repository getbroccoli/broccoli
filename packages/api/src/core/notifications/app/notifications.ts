import { z } from "zod";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { JobHandlers, JobQueue, Jobs } from "@broccoli/sdk/jobs";
import type { Notifications, NotifyOutcome } from "@broccoli/sdk/notifications";
import type { ProcessActionRun } from "@broccoli/sdk/processes";
import type { RecordProcessCapabilities, RecordTypeRegistry } from "@broccoli/sdk/records";

import type { InstanceMailer } from "../../instance";
import type { ProcessActionRegistration, ProcessActionRegistrations } from "../../processes";
import { type EmailTemplate, MailRefusedError, senderName } from "../../../integrations/mail";
import { ModuleEmailRefusedError } from "../domain";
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
    recordType: string,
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
 * One step queues every job in the run's transaction, so this bounds that transaction and its
 * mail burst.
 */
const MAX_NOTIFY_RECIPIENTS = 200;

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
  { recordTypes, emailTemplates, logger }: NotificationsDependencies,
  notifications: Notifications,
): ProcessActionRegistration<NotifyParams> {
  // Read on each check: custom person fields join once they are loaded.
  const employeeFields = () =>
    Object.values(recordTypes).flatMap(
      (registration) => registration?.processes?.employeeFields ?? [],
    );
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
    async run(_ctx, tx, { run, step, params, author }) {
      const capabilities = recordTypes[run.recordType as keyof RecordTypeRegistry]?.processes;
      const recipients = await resolveRecipients(tx, run, params.recipient, capabilities);
      const byEmployeeId =
        byEmployeeIdOf(run.triggerEvent?.payload) ?? author.user?.employeeId ?? null;
      const mailed = recipients.filter((id): id is string => !!id && id !== byEmployeeId);
      if (mailed.length > MAX_NOTIFY_RECIPIENTS) {
        logger.warn(
          { runId: run.id, stepKey: step.key, recipientCount: mailed.length },
          "Notify step refused: too many recipients",
        );
        throw new ApplicationError(
          "CONFLICT",
          `A notify step may tell at most ${MAX_NOTIFY_RECIPIENTS} people.`,
        );
      }
      const trusted = notifications.trusted(tx);
      for (const recipientEmployeeId of recipients.length > 0 ? recipients : [null]) {
        const outcome = await trusted.notify({
          recipientEmployeeId,
          byEmployeeId,
          emailTemplateKey: params.emailTemplateKey,
          record: { recordType: run.recordType, recordId: run.recordId },
          key: notifyKey(run.id, step.key, params.recipient.kind, recipientEmployeeId),
        });
        tx.publish("notifications.notify_decided", {
          runId: run.id,
          stepKey: step.key,
          emailTemplateKey: params.emailTemplateKey,
          recipientEmployeeId,
          outcome,
        });
      }
    },
  };
}

/** The distinct people a notify step names; an empty list still notifies once, with nobody. */
async function resolveRecipients(
  tx: Tx,
  run: ProcessActionRun,
  recipient: NotifyParams["recipient"],
  capabilities: RecordProcessCapabilities | undefined,
): Promise<(string | null)[]> {
  if (recipient.kind === "record_employee") {
    if (!capabilities?.readEmployees || !capabilities.employeeFields?.includes(recipient.field)) {
      throw new Error(`A ${run.recordType} has no employee field ${recipient.field}`);
    }
    const employees = await capabilities.readEmployees(tx, run.recordId, [recipient.field]);
    return [employees?.[recipient.field] ?? null];
  }
  if (
    !capabilities?.readEmployeeLists ||
    !capabilities.employeeListFields?.includes(recipient.field)
  ) {
    throw new Error(`A ${run.recordType} has no person-list field ${recipient.field}`);
  }
  const lists = await capabilities.readEmployeeLists(tx, run.recordId, [recipient.field]);
  return [...new Set(lists?.[recipient.field] ?? [])];
}

/** Who made the change the triggering event names, if anyone. */
function byEmployeeIdOf(payload: unknown): string | null {
  return (payload as { byEmployeeId?: string | null } | undefined)?.byEmployeeId ?? null;
}

/** The provider's idempotency key: the run and step, plus the person for a list. */
function notifyKey(
  runId: string,
  stepKey: string,
  kind: NotifyParams["recipient"]["kind"],
  recipientEmployeeId: string | null,
): string {
  return kind === "record_employees" && recipientEmployeeId
    ? `${runId}:${stepKey}:${recipientEmployeeId}`
    : `${runId}:${stepKey}`;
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
      const read = await registration.readValues(
        record.recordId,
        recipient.employeeId,
        record.recordType,
      );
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
      const values = {
        ...read.values,
        recipientEmail: person.email,
        linkOrigin: saved.linkOrigin,
        companyName,
      };
      await sendEmail({
        logger,
        log,
        registration,
        saved,
        values,
        to: person.email,
        fromName: senderName(read.senderName, companyName, saved.sendsThroughBroccoli),
        key,
      });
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

/** Builds the email and sends it; a link core refuses drops it, while a mailer's own refusal follows its retry. */
async function sendEmail({
  logger,
  log,
  registration,
  saved,
  values,
  to,
  fromName,
  key,
}: {
  logger: Logger;
  log: Record<string, unknown>;
  registration: NotificationEmailTemplateRegistration<object>;
  saved: InstanceMailer;
  values: NotificationEmailContext;
  to: string;
  fromName: string;
  key: string;
}): Promise<void> {
  try {
    // Built here, not by the mailer: core refuses a module's off-instance link before any send.
    const content = registration.template.render(values);
    const { messageId } = await saved.mailer.send({
      template: { name: registration.template.name, render: () => content },
      values,
      to,
      fromName,
      idempotencyKey: key,
    });
    logger.info({ ...log, messageId }, "Notification sent");
  } catch (error) {
    if (error instanceof ModuleEmailRefusedError) {
      logger.warn({ ...log, why: "link_off_instance" }, "Notification email dropped");
      return;
    }
    if (!(error instanceof MailRefusedError) || error.retryable) throw error;
    logger.warn({ ...log, kind: error.message }, "Notification refused");
  }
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
