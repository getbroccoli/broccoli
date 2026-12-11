import { addAbortListener } from "node:events";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { z } from "zod";

import { sandboxRepository, type StoredSandbox, type StoredSandboxRun } from "../db";
import {
  type CapturedMail,
  type GraphqlDeadline,
  type GraphqlOperation,
  type GraphqlRelayReply,
  graphqlRelayReply,
  inertText,
  LOG_LEVELS,
  type LogEntry,
  type LogPage,
  type LogQuery,
  logQueryParams,
  MAX_GRAPHQL_RELAY_REQUEST_BYTES,
  type MailPage,
  mailPageAfter,
  agentMayRead,
  type MailQuery,
  mailQueryParams,
  MAX_LOG_ENTRIES_PER_READ,
  MAX_MAILS_PER_READ,
  READOUT_TIMEOUT_MS,
  readMailCursor,
  requireRelayTime,
  requireSandboxCaller,
  type ReviewAppMenuPage,
  reviewAppMenuPage,
  runnerLogPageSchema,
  sandboxApiUnavailable,
  sandboxLogModule,
  SANDBOX_PERSON_REFUSED_STATUS,
} from "../domain";
import type { ReadoutTransport, SlotReadouts } from "../ports";
import { RUN_NOT_FOUND } from "./sandboxAccess";
import type { SandboxService } from "./sandboxService";

/**
 * A ready run's logs, captured mail, app menu and sample-person API through its trusted runner.
 * Readout text has control characters removed and stays untrusted.
 */
export interface SandboxReadoutService {
  /** The run's newest log entries matching the query, oldest first. */
  readLogs(
    ctx: SecurityContext,
    input: { runId: string } & LogQuery,
    signal?: AbortSignal,
  ): Promise<LogPage>;
  /** The run's captured mail, newest first. */
  readMail(
    ctx: SecurityContext,
    input: { runId: string } & MailQuery,
    signal?: AbortSignal,
  ): Promise<MailPage>;
  /** The run's app menu, whose entries name what its build adds to live's. */
  readAppMenu(
    ctx: SecurityContext,
    input: { runId: string },
    signal?: AbortSignal,
  ): Promise<ReviewAppMenuPage>;
  /** One operation as a sample person, while the caller's exact agent run is ready. */
  callGraphql(
    ctx: SecurityContext,
    input: SampleGraphqlCall,
    issueTicket: SandboxService["sampleTicket"],
    callerSignal?: AbortSignal,
  ): Promise<GraphqlRelayReply>;
}

type SampleGraphqlCall = { runId: string; personName: string } & GraphqlOperation;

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
    { path, schema, signal }: { path: string; schema: z.ZodType<Page>; signal?: AbortSignal },
  ): Promise<Page> => {
    signal?.throwIfAborted();
    const { run, transport } = await readableRun(ctx, runId, { orm, readouts });
    if (ctx.agentConnection) await sandboxRepository(orm).touch(run.sandboxId, new Date());
    const reply = await transport.get(`/v1/runs/${run.id}/${path}`, signal).catch(() => null);
    signal?.throwIfAborted();
    // Rechecked once the runner answered: a run whose end has committed by now releases no page,
    // and a failed read says the run ended rather than blaming the slot.
    await checkReadoutRun(orm, run.id);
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
    async readLogs(ctx, { runId, ...query }, signal) {
      requireReader(ctx);
      requireLimit(query.limit, MAX_LOG_ENTRIES_PER_READ);
      if (query.before !== null && !(Number.isInteger(query.before) && query.before > 0)) {
        throw invalidInput([{ field: "before", code: "invalid" }]);
      }
      if (query.minLevel !== null && !Object.hasOwn(LOG_LEVELS, query.minLevel)) {
        throw invalidInput([{ field: "minLevel", code: "invalid" }]);
      }
      if (query.module !== undefined && !sandboxLogModule.safeParse(query.module).success) {
        throw invalidInput([{ field: "module", code: "invalid" }]);
      }
      const page = await readPage(ctx, runId, {
        path: `logs?${logQueryParams(query).toString()}`,
        schema: runnerLogPageSchema,
        signal,
      });
      return { ...page, entries: page.entries.map(inertEntry) };
    },

    async readMail(ctx, { runId, ...query }, signal) {
      requireReader(ctx);
      requireLimit(query.limit, MAX_MAILS_PER_READ);
      if (query.before !== null && !readMailCursor(query.before)) {
        throw invalidInput([{ field: "before", code: "invalid" }]);
      }
      const page = await readPage(ctx, runId, {
        path: `mail?${mailQueryParams(query).toString()}`,
        schema: mailPageAfter(query.before),
        signal,
      });
      return { ...page, mail: page.mail.map(inertMail) };
    },

    async readAppMenu(ctx, { runId }, signal) {
      requireReader(ctx);
      return readPage(ctx, runId, { path: "app-menu", schema: reviewAppMenuPage, signal });
    },

    async callGraphql(ctx, input, issueTicket, callerSignal) {
      requireSandboxCaller(ctx);
      if (!ctx.agentConnection) throw new ApplicationError("FORBIDDEN", "Connect an agent first.");
      const deadlineAt = Date.now() + READOUT_TIMEOUT_MS;
      const timeout = AbortSignal.timeout(Math.max(0, deadlineAt - Date.now()));
      const signal = callerSignal ? AbortSignal.any([timeout, callerSignal]) : timeout;
      const deadline = { deadlineAt, signal };
      const expired = Promise.withResolvers<never>();
      const onExpiry = addAbortListener(signal, () => expired.reject(sandboxApiUnavailable()));
      try {
        return await Promise.race([
          relayOperation(ctx, input, { orm, readouts, issueTicket, deadline }),
          expired.promise,
        ]);
      } catch (error) {
        if (error instanceof ApplicationError) {
          logger.warn(
            { runId: input.runId, reason: error.code },
            "Sandbox API call did not return a result",
          );
        }
        throw error;
      } finally {
        onExpiry[Symbol.dispose]();
      }
    },
  };
}

/** A run known to the caller but no longer ready has a specific readout refusal. */
export function requireReadyReadoutRun(run: StoredSandboxRun): void {
  if (run.endedAt) throw new SandboxReadoutRefused("RUN_ENDED");
  if (run.state !== "READY") throw new SandboxReadoutRefused("RUN_NOT_READY");
}

/** Recheck the exact run after an awaited read or exchange. */
export async function checkReadoutRun(
  orm: Orm,
  runId: string,
  checkDeadline?: () => void,
): Promise<void> {
  checkDeadline?.();
  const now = await sandboxRepository(orm).findRun(runId);
  checkDeadline?.();
  if (!now || now.endedAt || now.state !== "READY") throw new SandboxReadoutRefused("RUN_ENDED");
}

async function relayOperation(
  ctx: SecurityContext,
  { runId, personName, ...operation }: SampleGraphqlCall,
  {
    orm,
    readouts,
    issueTicket,
    deadline,
  }: {
    orm: Orm;
    readouts: SlotReadouts;
    issueTicket: SandboxService["sampleTicket"];
    deadline: GraphqlDeadline;
  },
): Promise<GraphqlRelayReply> {
  const checkDeadline = () => requireRelayTime(deadline);
  checkDeadline();
  const issued = await issueTicket(ctx, { runId, personName }, checkDeadline);
  checkDeadline();
  const transport = readouts.transportFor("AGENT");
  if (!transport?.postGraphql) throw sandboxApiUnavailable();
  const payload = JSON.stringify({
    ...operation,
    ticket: issued.ticket,
    deadlineAt: deadline.deadlineAt,
  });
  checkDeadline();
  if (Buffer.byteLength(payload) > MAX_GRAPHQL_RELAY_REQUEST_BYTES) {
    throw new ApplicationError(
      "INVALID_INPUT",
      "Sandbox API request is too large. Reduce the query or variables.",
    );
  }
  const reply = await transport.postGraphql(issued.runId, payload, deadline).catch(() => null);
  await checkReadoutRun(orm, issued.runId, checkDeadline).catch((error: unknown) => {
    throw error instanceof ApplicationError ? error : sandboxApiUnavailable();
  });
  if (reply?.status === 404) throw new SandboxReadoutRefused("RUN_NOT_SERVED");
  if (reply?.status === SANDBOX_PERSON_REFUSED_STATUS) {
    throw new ApplicationError("NOT_FOUND", "Sandbox person is unavailable.");
  }
  const parsed = reply?.status === 200 ? graphqlRelayReply.safeParse(reply.body) : null;
  checkDeadline();
  if (!parsed?.success) throw sandboxApiUnavailable();
  return parsed.data;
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
  if (!UUID.test(runId)) throw new ApplicationError("NOT_FOUND", RUN_NOT_FOUND);
  const repository = sandboxRepository(orm);
  const run = await repository.findRun(runId);
  const sandbox = run && (await repository.find(run.sandboxId));
  const transport = run ? readouts.transportFor(run.slot) : null;
  if (!run || !sandbox || !transport || !isBoundTo(ctx, run, sandbox)) {
    throw new ApplicationError("NOT_FOUND", RUN_NOT_FOUND);
  }
  requireReadyReadoutRun(run);
  return { run, transport };
}

/**
 * An agent reads only the demo-data and live-copy runs of its person's preview; a person, the runs
 * they started or, as owner, any.
 */
function isBoundTo(ctx: SecurityContext, run: StoredSandboxRun, sandbox: StoredSandbox): boolean {
  if (ctx.agentConnection) {
    return (
      run.slot === "AGENT" &&
      agentMayRead(sandbox.startingData) &&
      ctx.user !== null &&
      sandbox.createdBy === ctx.user.userId
    );
  }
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
