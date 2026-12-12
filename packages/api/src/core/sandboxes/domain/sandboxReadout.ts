import { z } from "zod";

/** Pino's level numbers by label; a log line with another level has none. */
export const LOG_LEVELS = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
} as const;
export type LogLevelLabel = keyof typeof LOG_LEVELS;
export const sandboxLogLevel = z.enum(Object.keys(LOG_LEVELS) as LogLevelLabel[]);

/** Pino writes one line per entry; a longer line is runaway output, cut so one entry stays small. */
export const MAX_LOG_LINE_BYTES = 16 * 1024;
/** Far beyond any real subject. */
export const MAX_CAPTURED_SUBJECT_BYTES = 1024;
/** The longest email address mail servers accept; also bounds a sender's and a template's name. */
export const MAX_CAPTURED_NAME_CHARS = 320;
/** Far beyond any of Broccoli's emails, so only runaway text is cut. */
export const MAX_CAPTURED_TEXT_BYTES = 64 * 1024;

/** Log entries one read returns at most, and by default. */
export const MAX_LOG_ENTRIES_PER_READ = 200;
export const DEFAULT_LOG_ENTRIES_PER_READ = 100;
/** Captured mails one read returns at most, and by default. */
export const MAX_MAILS_PER_READ = 50;

/**
 * A readout page's encoded JSON stays within this; the largest entry escaped (about 96 KiB) and
 * the largest mail escaped (about 394 KiB) both fit, so every page carries at least one.
 */
export const MAX_READOUT_PAGE_BYTES = 1024 * 1024;
/** A readout page with room for its envelope on the runner socket. */
export const MAX_READOUT_RESPONSE_BYTES = 2 * 1024 * 1024;

/** One line the child wrote, as its runner keeps it. */
export interface LogEntry {
  seq: number;
  at: string;
  stream: "stdout" | "stderr";
  /** Pino's label when the line is a JSON object with a known numeric `level`, else null. */
  level: LogLevelLabel | null;
  text: string;
  truncated: boolean;
  /** Present only on entries the trusted runner added. */
  source?: "runner";
}

export interface LogPage {
  /** Oldest first. */
  entries: LogEntry[];
  /** How many entries the buffer dropped to stay within its bounds. */
  evicted: number;
  /** The `before` that reads the next older page; null when no older match remains. */
  nextBefore: number | null;
}

export interface LogQuery {
  /** Keeps entries at this level or above, and every entry without a level. */
  minLevel: LogLevelLabel | null;
  since: Date | null;
  /** Keeps entries with a lower `seq`. */
  before: number | null;
  /** Keeps only entries with this exact structured module id. */
  module?: string;
  limit: number;
}

/** An email a sandbox's job sent, as its database keeps it. */
export interface CapturedMail {
  id: string;
  capturedAt: string;
  /** The email template's own name, such as `task_assigned`. */
  template: string;
  to: string;
  fromName: string;
  subject: string;
  text: string;
  truncated: boolean;
}

export interface MailPage {
  /** Newest first. */
  mail: CapturedMail[];
  /** The `before` that reads the next older page; null when none remains. */
  nextBefore: string | null;
}

export interface MailQuery {
  before: string | null;
  limit: number;
}

/** A page cursor: the last mail's capture time and id, which order mail newest first. */
export function mailCursor({ capturedAt, id }: Pick<CapturedMail, "capturedAt" | "id">): string {
  return `${capturedAt}_${id}`;
}

export function readMailCursor(cursor: string): { capturedAt: string; id: string } | null {
  const match = MAIL_CURSOR.exec(cursor);
  return match && isRealInstant(match[1]!) ? { capturedAt: match[1]!, id: match[2]! } : null;
}

const MAIL_CURSOR =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Whether a UTC timestamp names a real instant: `Date` rolls February 30 or 24:00 over, so its seconds must read back unchanged. */
function isRealInstant(timestamp: string): boolean {
  const date = new Date(timestamp);
  // Year 0 parses in JavaScript but not in Postgres.
  return (
    !timestamp.startsWith("0000") &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 19) === timestamp.slice(0, 19)
  );
}

const boundedBytes = (max: number) =>
  z.string().refine((value) => Buffer.byteLength(value, "utf8") <= max);
const boundedChars = (max: number) => z.string().refine((value) => [...value].length <= max);

const logEntrySchema = z.strictObject({
  seq: z.number().int().positive(),
  at: z.iso.datetime(),
  stream: z.enum(["stdout", "stderr"]),
  level: sandboxLogLevel.nullable(),
  text: boundedBytes(MAX_LOG_LINE_BYTES),
  truncated: z.boolean(),
});

/** The agent tool's log page, with exact keys and bounded entries and strings. */
export const logPageSchema = z.strictObject({
  entries: z.array(logEntrySchema).max(MAX_LOG_ENTRIES_PER_READ),
  evicted: z.number().int().nonnegative(),
  nextBefore: z.number().int().positive().nullable(),
});

/** A page entry with the optional provenance the trusted runner adds. */
export const runnerLogEntrySchema = logEntrySchema.extend({
  source: z.literal("runner").optional(),
});

/** The same page with optional provenance added by the runner. */
export const runnerLogPageSchema: z.ZodType<LogPage> = logPageSchema.extend({
  entries: z.array(runnerLogEntrySchema).max(MAX_LOG_ENTRIES_PER_READ),
});

export const sandboxMailCursor = z.string().refine((cursor) => readMailCursor(cursor) !== null);

const capturedMailSchema = z.strictObject({
  id: z.uuid(),
  capturedAt: z.iso.datetime(),
  template: boundedChars(MAX_CAPTURED_NAME_CHARS),
  to: boundedChars(MAX_CAPTURED_NAME_CHARS),
  fromName: boundedChars(MAX_CAPTURED_NAME_CHARS),
  subject: boundedBytes(MAX_CAPTURED_SUBJECT_BYTES),
  text: boundedBytes(MAX_CAPTURED_TEXT_BYTES),
  truncated: z.boolean(),
});

/** A mail page as a child or runner may send it: exact keys, bounded mail and strings. */
export const mailPageSchema: z.ZodType<MailPage> = z.strictObject({
  mail: z.array(capturedMailSchema).max(MAX_MAILS_PER_READ),
  nextBefore: sandboxMailCursor.nullable(),
});

/**
 * A mail page that continues from `before`: rows newest first, all older than `before`, and a
 * continuation only from its last row, so a caller following `nextBefore` always moves on.
 */
export function mailPageAfter(before: string | null): z.ZodType<MailPage> {
  return mailPageSchema.refine((page) => followsCursor(page, before));
}

/** Room for a page's `nextBefore`, whose size is known only once the page is cut. */
const NEXT_BEFORE_ALLOWANCE_BYTES = 256;

/**
 * How many of `items`, in order, fit in one page: their encoded JSON within
 * `MAX_READOUT_PAGE_BYTES` with the rest of the page, and at least one.
 */
export function itemsThatFit(items: readonly unknown[], emptyPage: unknown): number {
  let size = Buffer.byteLength(JSON.stringify(emptyPage)) + NEXT_BEFORE_ALLOWANCE_BYTES;
  for (const [index, item] of items.entries()) {
    // A comma joins every item after the first.
    size += Buffer.byteLength(JSON.stringify(item)) + (index > 0 ? 1 : 0);
    if (size > MAX_READOUT_PAGE_BYTES) return Math.max(index, 1);
  }
  return items.length;
}

/** `page` cut to the page bound, continuing after the last mail it keeps. */
export function fitMailPage(page: MailPage): MailPage {
  const count = itemsThatFit(page.mail, { mail: [], nextBefore: null });
  if (count === page.mail.length) return page;
  const mail = page.mail.slice(0, count);
  return { mail, nextBefore: mailCursor(mail.at(-1)!) };
}

/** The longest start of `text` within `max` bytes as UTF-8, cut at a character boundary. */
export function utf8Prefix(text: string, max: number): string {
  const bytes = Buffer.from(text, "utf8");
  let end = Math.min(max, bytes.length);
  // A continuation byte (10xxxxxx) at the cut means a character starts before it.
  while (end > 0 && end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString("utf8");
}

/** A registered module id as a log filter. */
export const sandboxLogModule = z.string().min(1).max(128);

const logQuerySchema = z.strictObject({
  minLevel: sandboxLogLevel.optional(),
  since: z.iso.datetime().optional(),
  before: z.coerce.number().int().positive().optional(),
  module: sandboxLogModule.optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_LOG_ENTRIES_PER_READ)
    .default(DEFAULT_LOG_ENTRIES_PER_READ),
});

const mailQuerySchema = z.strictObject({
  before: sandboxMailCursor.optional(),
  limit: z.coerce.number().int().min(1).max(MAX_MAILS_PER_READ).default(MAX_MAILS_PER_READ),
});

/** A log read's query from its URL, or null when it is outside its bounds. */
export function readLogQuery(params: URLSearchParams): LogQuery | null {
  const parsed = logQuerySchema.safeParse(Object.fromEntries(params));
  if (!parsed.success) return null;
  const { minLevel, since, before, limit, module } = parsed.data;
  return {
    minLevel: minLevel ?? null,
    since: since === undefined ? null : new Date(since),
    before: before ?? null,
    ...(module === undefined ? {} : { module }),
    limit,
  };
}

/** A mail read's query from its URL, or null when it is outside its bounds. */
export function readMailQuery(params: URLSearchParams): MailQuery | null {
  const parsed = mailQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? { before: parsed.data.before ?? null, limit: parsed.data.limit } : null;
}

/** The URL query of a log read, the inverse of `readLogQuery`. */
export function logQueryParams({
  minLevel,
  since,
  before,
  limit,
  module,
}: LogQuery): URLSearchParams {
  return new URLSearchParams({
    ...(minLevel === null ? {} : { minLevel }),
    ...(since === null ? {} : { since: since.toISOString() }),
    ...(before === null ? {} : { before: String(before) }),
    ...(module === undefined ? {} : { module }),
    limit: String(limit),
  });
}

/** The URL query of a mail read, the inverse of `readMailQuery`. */
export function mailQueryParams({ before, limit }: MailQuery): URLSearchParams {
  return new URLSearchParams({ ...(before === null ? {} : { before }), limit: String(limit) });
}

function followsCursor({ mail, nextBefore }: MailPage, before: string | null): boolean {
  const cursors = [...(before === null ? [] : [before]), ...mail.map(mailCursor)];
  const keys = cursors.map(orderKey);
  const descending = keys.every((key, i) => key !== null && (i === 0 || key < keys[i - 1]!));
  const last = mail.at(-1);
  return (
    descending && (nextBefore === null || (last !== undefined && nextBefore === mailCursor(last)))
  );
}

/** A cursor as text that sorts like its (capturedAt, id), with six fractional digits; null if invalid. */
function orderKey(cursor: string): string | null {
  const parsed = readMailCursor(cursor);
  if (!parsed) return null;
  const [seconds, fraction = ""] = parsed.capturedAt.slice(0, -1).split(".");
  return `${seconds}.${fraction.padEnd(6, "0")}_${parsed.id}`;
}
