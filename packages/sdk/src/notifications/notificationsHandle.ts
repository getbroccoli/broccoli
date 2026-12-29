import type { Tx } from "../db";
import type { SecurityContext } from "../security";

/** Why a notification told nobody, or that it queued the email. */
export type NotifyOutcome = "queued" | "no_recipient_for_step" | "recipient_made_the_change";

/** Telling people about their records. A process step uses `trusted`. A page action uses `forPageAction` and only its own template. */
export interface Notifications {
  /** Runs as the system in `tx`: never from GraphQL resolvers, MCP tools or agent tools. */
  trusted(tx: Tx): TrustedNotifications;
  /** Emails as the signed-in person in `tx`. Email only, and only a template this module owns. */
  forPageAction(ctx: SecurityContext, tx: Tx): PageActionMail;
}

/** What `Notifications.forPageAction(ctx, tx)` offers, in the caller's transaction. */
export interface PageActionMail {
  /**
   * Queues the email `emailTemplateKey` about `record` to `recipient` in `tx`. Email only. The
   * email reads the record as it is when it is sent. Reuse `key` for the same email: the send
   * passes it to the mail provider as its idempotency key, where the provider supports one, and
   * queueing itself does not deduplicate.
   */
  notify(notice: PageNotice): Promise<NotifyOutcome>;
}

/** Whom a page action emails, with which of this module's templates, about which record. */
export interface PageNotice {
  recipient:
    | { kind: "employee"; employeeId: string }
    | { kind: "record_employee"; field: string }
    | { kind: "record_employees"; field: string };
  emailTemplateKey: string;
  record: { recordType: string; recordId: string };
  /** 1 to 200 characters. A list's jobs are keyed `${key}:${employeeId}`. */
  key: string;
}

/** What `Notifications.trusted(tx)` offers, in the caller's transaction. */
export interface TrustedNotifications {
  /**
   * Queues the email `emailTemplateKey` about `record` to the recipient in `tx`, unless nobody is
   * named or the recipient made the change. The email reads the record as it is when it is sent,
   * and is dropped for a recipient who has not joined or may no longer see the record. Reuse `key`
   * for the same email: the send passes it to the mail provider as its idempotency key, where the
   * provider supports one, and queueing itself does not deduplicate.
   */
  notify(notice: Notice): Promise<NotifyOutcome>;
}

/** Whom to tell about which record, with which email, and who made the change. */
export interface Notice {
  recipientEmployeeId: string | null;
  /** Who made the change; nobody is told about their own change. */
  byEmployeeId: string | null;
  /** A template a module registered, such as "tasks.task_assigned". */
  emailTemplateKey: string;
  record: { recordType: string; recordId: string };
  key: string;
}
