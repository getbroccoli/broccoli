import { z } from "zod";
import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { JobQueue, Jobs } from "@getbroccoli/sdk/jobs";
import type { PageNotice, NotifyOutcome } from "@getbroccoli/sdk/notifications";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { readableAmong } from "../../records";
import type { NotificationPeoplePort } from "../ports";
import { MAX_NOTIFY_RECIPIENTS, personFieldRegistered, readRecordPeople } from "./recipientFields";

/** What page mail reads. A structural mismatch is email-only: there is no other channel. */
const pageNoticeSchema = z
  .object({
    recipient: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("employee"), employeeId: z.string() }).strict(),
      z.object({ kind: z.literal("record_employee"), field: z.string() }).strict(),
      z.object({ kind: z.literal("record_employees"), field: z.string() }).strict(),
    ]),
    emailTemplateKey: z.string().min(1).max(200),
    record: z.object({ recordType: z.string(), recordId: z.string() }).strict(),
    key: z.string().min(1).max(200),
  })
  .strict();

const EMAIL_ONLY = "Email is the only way to tell someone.";

/** The registrations a page action may name, by template key. */
type PageTemplates = Readonly<Record<string, { recordType?: string } | undefined>>;

export interface PageMailDependencies {
  jobs: JobQueue;
  logger: Logger;
  recordTypes: RecordTypeRegistry;
  emailTemplates: PageTemplates;
  people: NotificationPeoplePort;
}

/** Emails as the signed-in person, in `tx`, before any job. A refusal queues nothing. */
export async function sendPageMail(
  dependencies: PageMailDependencies,
  ctx: SecurityContext,
  tx: Tx,
  given: PageNotice,
): Promise<NotifyOutcome> {
  try {
    return await decidePageMail(dependencies, ctx, tx, given);
  } catch (error) {
    if (error instanceof ApplicationError) {
      dependencies.logger.warn(
        { ...pageLogIds(given), code: error.code },
        "Page action email refused",
      );
    }
    throw error;
  }
}

async function decidePageMail(
  dependencies: PageMailDependencies,
  ctx: SecurityContext,
  tx: Tx,
  given: PageNotice,
): Promise<NotifyOutcome> {
  if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to do this.");
  const notice = parsePageNotice(given);
  requirePageTemplate(dependencies.emailTemplates, notice);
  requirePagePersonField(dependencies.recordTypes, notice);
  await requireReadableRecord(ctx, dependencies.recordTypes, notice);
  const ids = await pageRecipientIds(dependencies.recordTypes, tx, notice);
  return queuePageRecipients(dependencies, tx, ctx.user.employeeId, notice, ids);
}

function parsePageNotice(given: PageNotice): PageNotice {
  const parsed = pageNoticeSchema.safeParse(given);
  if (!parsed.success) throw new ApplicationError("INVALID_INPUT", EMAIL_ONLY);
  return parsed.data;
}

function requirePageTemplate(emailTemplates: PageTemplates, notice: PageNotice): void {
  const registration = emailTemplates[notice.emailTemplateKey];
  if (!registration || registration.recordType !== notice.record.recordType) {
    throw new ApplicationError("INVALID_INPUT", "This email isn't one this module sends.");
  }
}

function requirePagePersonField(recordTypes: RecordTypeRegistry, notice: PageNotice): void {
  if (notice.recipient.kind === "employee") return;
  const capabilities = recordTypes[notice.record.recordType as keyof RecordTypeRegistry]?.processes;
  if (!personFieldRegistered(capabilities, notice.recipient)) {
    throw new ApplicationError("INVALID_INPUT", "This record has no such person field.");
  }
}

async function requireReadableRecord(
  ctx: SecurityContext,
  recordTypes: RecordTypeRegistry,
  notice: PageNotice,
): Promise<void> {
  const registration = recordTypes[notice.record.recordType as keyof RecordTypeRegistry];
  const readable = await readableAmong(ctx, registration, [notice.record.recordId]);
  if (!readable(notice.record.recordId)) {
    throw new ApplicationError("NOT_FOUND", "There is no such record.");
  }
}

async function pageRecipientIds(
  recordTypes: RecordTypeRegistry,
  tx: Tx,
  notice: PageNotice,
): Promise<(string | null)[]> {
  if (notice.recipient.kind === "employee") return [notice.recipient.employeeId];
  const capabilities = recordTypes[notice.record.recordType as keyof RecordTypeRegistry]?.processes;
  return readRecordPeople(tx, notice.record.recordId, notice.recipient, capabilities);
}

async function queuePageRecipients(
  { jobs, people, logger }: PageMailDependencies,
  tx: Tx,
  callerId: string | null,
  notice: PageNotice,
  ids: readonly (string | null)[],
): Promise<NotifyOutcome> {
  const remaining = ids.filter((id): id is string => id != null && id !== callerId);
  if (ids.every((id) => id == null)) return decided(logger, notice, null, "no_recipient_for_step");
  if (remaining.length === 0) {
    return decided(logger, notice, callerId, "recipient_made_the_change");
  }
  if (remaining.length > MAX_NOTIFY_RECIPIENTS) {
    throw new ApplicationError(
      "CONFLICT",
      `An email may go to at most ${MAX_NOTIFY_RECIPIENTS} people.`,
    );
  }
  await requireJoinedRecipients(people, remaining);
  for (const employeeId of remaining) {
    await jobs.send(tx, "notifications.send", pagePayload(notice, employeeId));
    decided(logger, notice, employeeId, "queued");
  }
  return "queued";
}

async function requireJoinedRecipients(
  people: NotificationPeoplePort,
  employeeIds: readonly string[],
): Promise<void> {
  for (const employeeId of employeeIds) {
    if (!parseUuid(employeeId)) throw new ApplicationError("NOT_FOUND", "There is no such person.");
    const person = await people.readRecipient(employeeId);
    if (!person) throw new ApplicationError("NOT_FOUND", "There is no such person.");
    if (!person.joined) throw new ApplicationError("CONFLICT", "This person has not joined.");
  }
}

function pagePayload(notice: PageNotice, employeeId: string): Jobs["notifications.send"] {
  const key =
    notice.recipient.kind === "record_employees" ? `${notice.key}:${employeeId}` : notice.key;
  return {
    recipient: { employeeId },
    emailTemplateKey: notice.emailTemplateKey,
    record: notice.record,
    key,
  };
}

function decided(
  logger: Logger,
  notice: PageNotice,
  recipientEmployeeId: string | null,
  outcome: NotifyOutcome,
): NotifyOutcome {
  logger.info(
    {
      emailTemplateKey: notice.emailTemplateKey,
      recordType: notice.record.recordType,
      recordId: notice.record.recordId,
      recipientEmployeeId,
      outcome,
    },
    "Page action email decided",
  );
  return outcome;
}

/** Ids only: never an address, subject or body. */
function pageLogIds(given: unknown): Record<string, string> {
  if (!given || typeof given !== "object") return {};
  const notice = given as {
    emailTemplateKey?: unknown;
    record?: { recordType?: unknown; recordId?: unknown };
  };
  const ids: Record<string, string> = {};
  if (typeof notice.emailTemplateKey === "string") ids.emailTemplateKey = notice.emailTemplateKey;
  const record = notice.record;
  if (typeof record?.recordType === "string") ids.recordType = record.recordType;
  if (typeof record?.recordId === "string") ids.recordId = record.recordId;
  return ids;
}
