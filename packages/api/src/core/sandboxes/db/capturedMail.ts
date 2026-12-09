import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ormOf, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { Logger } from "@getbroccoli/sdk";

import {
  type CapturedMail,
  MAX_CAPTURED_NAME_CHARS,
  MAX_CAPTURED_SUBJECT_BYTES,
  MAX_CAPTURED_TEXT_BYTES,
  mailCursor,
  type MailPage,
  type MailQuery,
  readMailCursor,
  utf8Prefix,
} from "../domain";

/**
 * Mail a sandbox's jobs sent, kept in the sandbox's own database through the sandbox journal and
 * never in live's. Its file name keeps it out of core's drizzle-kit schema.
 */
export const sandboxCapturedMail = pgTable(
  "sandbox_captured_mail",
  {
    id: uuid("id").primaryKey(),
    runId: uuid("run_id").notNull(),
    /** The SHA-256 of the mail's idempotency key, which the contract leaves unbounded. */
    idempotencyKey: text("idempotency_key").notNull().unique(),
    template: text("template").notNull(),
    to: text("to").notNull(),
    fromName: text("from_name").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    truncated: boolean("truncated").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sandbox_captured_mail_run_newest").on(
      table.runId,
      table.capturedAt.desc(),
      table.id.desc(),
    ),
  ],
);

/** A sandbox database keeps this many captured mails, the newest; older ones go on each capture. */
const MAX_CAPTURED_MAILS = 200;

/** One rendered email before it is bounded and stored. */
export interface MailToCapture {
  idempotencyKey: string;
  template: string;
  to: string;
  fromName: string;
  subject: string;
  text: string;
}

/** A sandbox's captured mail, in its own database. */
export interface CapturedMailRepository {
  /**
   * Stores the email cut to its bounds and returns its id; a key already kept returns that row's
   * id. Captures run one at a time, so the retained count and dedup are exact.
   */
  capture(runId: string, mail: MailToCapture): Promise<string>;
  /** The run's mail, newest first, up to `limit` older than the `before` cursor. */
  listForRun(runId: string, query: MailQuery): Promise<MailPage>;
}

/** A sandbox's capture for the mail its jobs send, tagged with its run. */
export function captureMailFor(
  { transact, logger }: { transact: Transact; logger: Logger },
  { runId }: { runId: string },
): (mail: MailToCapture) => Promise<string> {
  const store = capturedMailRepository(transact);
  return async (mail) => {
    const mailId = await store.capture(runId, mail);
    logger.info({ mailId, template: mail.template }, "Mail captured");
    return mailId;
  };
}

const newestCaptureTime = sql`greatest(clock_timestamp(), (select max(captured_at) + interval '1 microsecond' from ${sandboxCapturedMail}))`;

/** Serializes captures in one sandbox database; any fixed key works, as only captures take it. */
const CAPTURE_LOCK_KEY = "broccoli.sandbox.captured_mail";

export function capturedMailRepository(transact: Transact): CapturedMailRepository {
  return {
    capture: (runId, mail) =>
      transact(async (tx) => {
        const db = ormOf(tx);
        const row = bounded(mail);
        await db.execute(sql`select pg_advisory_xact_lock(hashtext(${CAPTURE_LOCK_KEY}))`);
        const [inserted] = await db
          .insert(sandboxCapturedMail)
          // The clock after the lock, and never behind the newest mail even if the clock steps
          // back, so a capture is always the newest and survives the trim below.
          .values({ id: randomUUID(), runId, ...row, capturedAt: newestCaptureTime })
          .onConflictDoNothing({ target: sandboxCapturedMail.idempotencyKey })
          .returning({ id: sandboxCapturedMail.id });
        const id = inserted?.id ?? (await keptId(tx, row.idempotencyKey));
        const newest = db
          .select({ id: sandboxCapturedMail.id })
          .from(sandboxCapturedMail)
          .orderBy(desc(sandboxCapturedMail.capturedAt), desc(sandboxCapturedMail.id))
          .limit(MAX_CAPTURED_MAILS);
        await db.delete(sandboxCapturedMail).where(notInArray(sandboxCapturedMail.id, newest));
        return id;
      }),

    listForRun: (runId, { before, limit }) =>
      transact(async (tx) => {
        const cursor = before === null ? null : readMailCursor(before);
        const rows = await ormOf(tx)
          .select({
            id: sandboxCapturedMail.id,
            // Microseconds, so a cursor names its row exactly.
            capturedAt: sql<string>`to_char(${sandboxCapturedMail.capturedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
            template: sandboxCapturedMail.template,
            to: sandboxCapturedMail.to,
            fromName: sandboxCapturedMail.fromName,
            subject: sandboxCapturedMail.subject,
            text: sandboxCapturedMail.text,
            truncated: sandboxCapturedMail.truncated,
          })
          .from(sandboxCapturedMail)
          .where(
            and(
              eq(sandboxCapturedMail.runId, runId),
              cursor
                ? sql`(${sandboxCapturedMail.capturedAt}, ${sandboxCapturedMail.id}) < (${cursor.capturedAt}::timestamptz, ${cursor.id}::uuid)`
                : undefined,
            ),
          )
          .orderBy(desc(sandboxCapturedMail.capturedAt), desc(sandboxCapturedMail.id))
          .limit(limit + 1);
        const mail: CapturedMail[] = rows.slice(0, limit);
        return { mail, nextBefore: rows.length > limit ? mailCursor(mail.at(-1)!) : null };
      }),
  };
}

async function keptId(tx: Tx, idempotencyKey: string): Promise<string> {
  const [kept] = await ormOf(tx)
    .select({ id: sandboxCapturedMail.id })
    .from(sandboxCapturedMail)
    .where(eq(sandboxCapturedMail.idempotencyKey, idempotencyKey));
  return kept!.id;
}

/** A fixed-size identity for a key of any length, so it always fits the unique index. */
function keyDigest(idempotencyKey: string): string {
  return createHash("sha256").update(idempotencyKey).digest("hex");
}

/** The mail cut to its bounds at character boundaries, and whether anything was cut. */
function bounded(mail: MailToCapture): MailToCapture & { truncated: boolean } {
  const fields = {
    template: cutChars(mail.template, MAX_CAPTURED_NAME_CHARS),
    to: cutChars(mail.to, MAX_CAPTURED_NAME_CHARS),
    fromName: cutChars(mail.fromName, MAX_CAPTURED_NAME_CHARS),
    subject: cutBytes(mail.subject, MAX_CAPTURED_SUBJECT_BYTES),
    text: cutBytes(mail.text, MAX_CAPTURED_TEXT_BYTES),
  };
  return {
    idempotencyKey: keyDigest(mail.idempotencyKey),
    template: fields.template.value,
    to: fields.to.value,
    fromName: fields.fromName.value,
    subject: fields.subject.value,
    text: fields.text.value,
    truncated: Object.values(fields).some(({ cut }) => cut),
  };
}

function cutChars(value: string, max: number): { value: string; cut: boolean } {
  const characters = [...value];
  return characters.length <= max
    ? { value, cut: false }
    : { value: characters.slice(0, max).join(""), cut: true };
}

function cutBytes(value: string, max: number): { value: string; cut: boolean } {
  return Buffer.byteLength(value, "utf8") <= max
    ? { value, cut: false }
    : { value: utf8Prefix(value, max), cut: true };
}
