import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";
import type { z } from "zod";

import { sandboxRepository, type StoredSandboxRun } from "../db";
import {
  type CapturedMail,
  inertText,
  LOG_LEVELS,
  type LogEntry,
  type LogPage,
  logPageSchema,
  type LogQuery,
  logQueryParams,
  type MailPage,
  mailPageAfter,
  type MailQuery,
  mailQueryParams,
  MAX_LOG_ENTRIES_PER_READ,
  MAX_MAILS_PER_READ,
  readMailCursor,
} from "../domain";
import type { ReadoutTransport, SlotReadouts } from "../ports";

/**
 * Live's reads of a ready run's logs and captured mail, through its slot's runner, for a caller
 * who may develop modules: an agent only through the connection that started the run, a person
 * acting as themselves only as its starter or the owner. Control characters are removed, but the
 * text stays untrusted sandbox output that callers show literally, never render as HTML or Markdown.
 */
export interface SandboxReadoutService {
  /** The run's newest log entries matching the query, oldest first. */
  readLogs(ctx: SecurityContext, input: { runId: string } & LogQuery): Promise<LogPage>;
  /** The run's captured mail, newest first. */
  readMail(ctx: SecurityContext, input: { runId: string } & MailQuery): Promise<MailPage>;
}

/** Why a readout refused a run the caller may read. */
export const SANDBOX_READOUT_REFUSALS = [
  "RUN_ENDED",
  "RUN_NOT_READY",
  "RUN_NOT_SERVED",
  "SLOT_UNREACHABLE",
] as const;
export type SandboxReadoutRefusal = (typeof SANDBOX_READOUT_REFUSALS)[number];

/** A readout refused for a reason the caller can act on, such as waiting for the run. */
export class SandboxReadoutRefused extends ApplicationError {
  readonly reason: SandboxReadoutRefusal;

  constructor(reason: SandboxReadoutRefusal) {
    const [code, message] = REFUSALS[reason];
    super(code, message);
    this.name = "SandboxReadoutRefused";
    this.reason = reason;
  }
}

export function createSandboxReadoutService({
  orm,
  logger,
  readouts,
}: {
  orm: Orm;
  logger: Logger;
  readouts: SlotReadouts;
}): SandboxReadoutService {
  /** The page from the run's runner, once the caller may read the run and it is ready. */
  const readPage = async <Page>(
    ctx: SecurityContext,
    runId: string,
    path: string,
    schema: z.ZodType<Page>,
  ): Promise<Page> => {
    const { run, transport } = await readableRun(ctx, runId, { orm, readouts });
    const reply = await transport.get(`/v1/runs/${run.id}/${path}`).catch(() => null);
    // Rechecked once the runner answered: a run whose end has committed by now releases no page,
    // and a failed read says the run ended rather than blaming the slot.
    const now = await sandboxRepository(orm).findRun(run.id);
    if (!now || now.endedAt || now.state !== "READY") throw new SandboxReadoutRefused("RUN_ENDED");
    const page = reply?.status === 200 ? schema.safeParse(reply.body) : null;
    if (!page?.success) {
      const refusal = reply?.status === 404 ? "RUN_NOT_SERVED" : "SLOT_UNREACHABLE";
      logger.warn(
        { runId: run.id, reason: refusal, status: reply?.status ?? null },
        "Sandbox readout unavailable",
      );
      throw new SandboxReadoutRefused(refusal);
    }
    return page.data;
  };

  return {
    async readLogs(ctx, { runId, ...query }) {
      requireReader(ctx);
      requireLimit(query.limit, MAX_LOG_ENTRIES_PER_READ);
      if (query.before !== null && !(Number.isInteger(query.before) && query.before > 0)) {
        throw invalidInput([{ field: "before", code: "invalid" }]);
      }
      if (query.minLevel !== null && !Object.hasOwn(LOG_LEVELS, query.minLevel)) {
        throw invalidInput([{ field: "minLevel", code: "invalid" }]);
      }
      const page = await readPage(
        ctx,
        runId,
        `logs?${logQueryParams(query).toString()}`,
        logPageSchema,
      );
      return { ...page, entries: page.entries.map(inertEntry) };
    },

    async readMail(ctx, { runId, ...query }) {
      requireReader(ctx);
      requireLimit(query.limit, MAX_MAILS_PER_READ);
      if (query.before !== null && !readMailCursor(query.before)) {
        throw invalidInput([{ field: "before", code: "invalid" }]);
      }
      const page = await readPage(
        ctx,
        runId,
        `mail?${mailQueryParams(query).toString()}`,
        mailPageAfter(query.before),
      );
      return { ...page, mail: page.mail.map(inertMail) };
    },
  };
}

const REFUSALS: Record<SandboxReadoutRefusal, [ApplicationError["code"], string]> = {
  RUN_ENDED: ["CONFLICT", "This sandbox run has ended."],
  RUN_NOT_READY: ["CONFLICT", "This sandbox run isn't ready yet."],
  RUN_NOT_SERVED: ["CONFLICT", "The sandbox slot isn't serving this run."],
  SLOT_UNREACHABLE: ["UNAVAILABLE", "The sandbox slot can't serve this read; try again shortly."],
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireReader(ctx: SecurityContext): void {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
}

function requireLimit(limit: number, max: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > max) {
    throw invalidInput([{ field: "limit", code: "out_of_range" }]);
  }
}

/**
 * The run and its slot's transport, when the caller may read it and it is ready. A run the caller
 * may not read looks like one that doesn't exist.
 */
async function readableRun(
  ctx: SecurityContext,
  runId: string,
  { orm, readouts }: { orm: Orm; readouts: SlotReadouts },
): Promise<{ run: StoredSandboxRun; transport: ReadoutTransport }> {
  // A malformed id would fail Postgres's uuid cast; it names no run either.
  const run = UUID.test(runId) ? await sandboxRepository(orm).findRun(runId) : null;
  const transport = run ? readouts.transportFor(run.slot) : null;
  if (!run || !transport || !isBoundTo(ctx, run)) {
    throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
  }
  if (run.endedAt) throw new SandboxReadoutRefused("RUN_ENDED");
  if (run.state !== "READY") throw new SandboxReadoutRefused("RUN_NOT_READY");
  return { run, transport };
}

/** An agent reads only the runs its own connection started; a person, theirs or, as owner, any. */
function isBoundTo(ctx: SecurityContext, run: StoredSandboxRun): boolean {
  if (ctx.agentConnection) return run.viaAgentConnection === ctx.agentConnection.id;
  return ctx.user !== null && (ctx.user.userId === run.startedBy || ctx.user.isOwner);
}

function inertEntry(entry: LogEntry): LogEntry {
  return { ...entry, text: inertText(entry.text) };
}

function inertMail(mail: CapturedMail): CapturedMail {
  return {
    ...mail,
    template: inertText(mail.template),
    to: inertText(mail.to),
    fromName: inertText(mail.fromName),
    subject: inertText(mail.subject),
    text: inertText(mail.text),
  };
}
