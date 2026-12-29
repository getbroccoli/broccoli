import express from "express";
import { type Options, rateLimit } from "express-rate-limit";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";

import type { AgentActivityService, AgentSecurityResolver } from "../../../core/agentAccess";
import { type FileOperation, noStore, sendDownload } from "../../../core/files";
import { HTTP_STATUS_OF } from "../../../core/sendApplicationError";
import type { AgentFileLinkService } from "../app";
import { activityRecorder, refusalOutcomeOf, refusalText } from "./callOutcome";
import { CALLS_PER_ADDRESS_PER_MINUTE, CALLS_PER_PERSON_PER_MINUTE } from "./mcpAgentInstructions";
import { MCP_AGENT_TOOLS } from "./mcpAgentToolDefinitions";
import type { AgentCaller } from "./mcpAgentTools";
import { RATE_LIMIT_WINDOW_MS } from "./mcpRateLimit";
import { type AgentOperations, megabytesOf, parsedValues, TooManyFiles } from "./operations";

interface AgentFilesOptions {
  operations: Pick<AgentOperations, "catalogue" | "files">;
  activity: AgentActivityService;
  logger: Logger;
}

/**
 * `POST /api/agent-files`: a connected agent's shell sends or gets one file with the one-time link
 * `run_read` or `run_write` gave it. The link, its connection, the scope and the limits are checked
 * before any byte of the body is read; the connection and scope again once it is read.
 */
export function agentFilesRouter(
  resolveAgentSecurity: AgentSecurityResolver,
  { operations, activity, logger }: AgentFilesOptions,
): express.Router {
  const { links, countRun } = operations.files;
  const readUse = useReader(resolveAgentSecurity, operations.catalogue);
  const runLink = async (request: express.Request, response: express.Response) => {
    const { link, operation, caller } = useOf(response);
    const values = parsedValues(operation, link.values);
    if (operation.source === "file_download") {
      if (!(await links.useUp(link))) throw new LinkRefused();
      const file = await operation.run(caller.ctx, values);
      return () => sendDownload(file, response);
    }
    const name = link.fileName!;
    await countRun(operation, link.userId);
    await operation.authorize?.(caller.ctx, values, name);
    const bytes = await readBody(request, response, operation.maxBytes);
    // An upload can take minutes, in which the connection may have ended.
    const { caller: callerNow } = await readUse(link);
    if (!(await links.useUp(link))) throw new LinkRefused();
    const result = await operation.run(callerNow.ctx, values, { name, bytes });
    return () => response.json({ result });
  };

  return express
    .Router()
    .post(
      AGENT_FILES_ROUTE,
      noStore,
      perMinute({
        limit: CALLS_PER_ADDRESS_PER_MINUTE,
        // Without a trusted proxy the socket address counts; a forwarded header is ignored.
        validate: { xForwardedForHeader: false },
      }),
      async (request, response, next) => {
        const ticket = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
        const link = ticket ? await links.readLink(ticket) : null;
        (response.locals as LinkLocals).use = await readUse(link);
        next();
      },
      perMinute({
        limit: CALLS_PER_PERSON_PER_MINUTE,
        keyGenerator: (_request, response) => useOf(response).link.userId,
      }),
      async (request, response) => {
        const answer = await runLink(request, response);
        await recorderOf(activity, useOf(response))("answered_by_broccoli");
        answer();
      },
    )
    .use(linkErrorHandler(activity, logger));
}

/** The route under the `/api` the server mounts this router at; `AGENT_FILES_PATH` in full. */
const AGENT_FILES_ROUTE = "/agent-files";

type Link = NonNullable<Awaited<ReturnType<AgentFileLinkService["readLink"]>>>;

/** A genuine link's operation, and whom it runs as. */
interface LinkUse {
  link: Link;
  operation: FileOperation;
  caller: Pick<AgentCaller, "ctx" | "clientId">;
}

/** Reads the connection afresh each time, so an ended one or a lost scope is seen. */
function useReader(
  resolveAgentSecurity: AgentSecurityResolver,
  catalogue: AgentOperations["catalogue"],
) {
  return async (link: Link | null): Promise<LinkUse> => {
    const operation = link && catalogue.get(link.operation);
    if (!operation || !isFileOperation(operation)) throw new LinkRefused();
    const agent = await resolveAgentSecurity.ofConnection(link);
    if ("refusal" in agent || !agent.scopes.has(scopeOf(operation))) throw new LinkRefused();
    return { link, operation, caller: { ctx: agent.security, clientId: agent.clientId } };
  };
}

/** Set once the link, its connection and its scope passed. */
interface LinkLocals {
  use?: LinkUse;
}

function useOf(response: express.Response): LinkUse {
  return (response.locals as LinkLocals).use!;
}

function isFileOperation(operation: { source: string }): operation is FileOperation {
  return operation.source === "file_upload" || operation.source === "file_download";
}

function perMinute(options: Partial<Options>): express.RequestHandler {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    handler: () => {
      throw new TooManyFiles();
    },
    ...options,
  });
}

/** The scope of the tool that gives the operation's links. */
function scopeOf({ kind }: FileOperation): string {
  return MCP_AGENT_TOOLS[`run_${kind}`].scope;
}

/** The body exactly as sent; one that says it is too large is refused before it is read. */
async function readBody(
  request: express.Request,
  response: express.Response,
  maxBytes: number,
): Promise<Buffer> {
  if (Number(request.headers["content-length"]) > maxBytes) throw new FileTooLarge(maxBytes);
  const parse = express.raw({ type: () => true, limit: maxBytes, inflate: false });
  await new Promise<void>((resolve, reject) => {
    parse(request, response, (error?: Error) => {
      if (!error) resolve();
      else if (typeOf(error) === "entity.too.large") reject(new FileTooLarge(maxBytes));
      else reject(error);
    });
  });
  return Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
}

function recorderOf(activity: AgentActivityService, { caller, operation }: LinkUse) {
  return activityRecorder(activity, caller, operation.name, operation.kind === "read");
}

/** One answer for every link that doesn't work, so it reveals nothing. */
class LinkRefused extends Error {}

class FileTooLarge extends Error {
  constructor(readonly maxBytes: number) {
    super("The file is too large.");
  }
}

interface Refusal {
  status: number;
  error: string;
  code: string;
}

/**
 * Answers `{ error, code }` and records a call that passed its link's checks. Only names and codes
 * are logged: a message may quote what the agent sent.
 */
function linkErrorHandler(
  activity: AgentActivityService,
  logger: Logger,
): express.ErrorRequestHandler {
  return async (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const { use } = response.locals as LinkLocals;
    const log = { operation: use?.operation.name, userId: use?.link.userId };
    const refusal = refusalOf(error);
    if (refusal) logger.warn({ ...log, code: refusal.code }, "Agent file refused");
    else logger.error({ ...log, error: (error as Error).name }, "Agent file failed");
    if (use) {
      await recorderOf(
        activity,
        use,
      )(
        refusal
          ? refusalOutcomeOf(
              refusal.code,
              error instanceof ApplicationError ? error.fieldErrors : [],
            )
          : "failed_in_broccoli",
      );
    }
    const { status, ...body } = refusal ?? FAILED;
    // The limiters set their own; an operation's limit has a window of the same length.
    if (status === 429 && !response.get("Retry-After")) {
      response.set("Retry-After", String(RATE_LIMIT_WINDOW_MS / 1000));
    }
    response.status(status).json(body);
  };
}

const FAILED: Refusal = {
  status: 500,
  error: "Broccoli could not finish this. Read the record before trying again.",
  code: "FAILED",
};

/** How an expected failure answers; null for any other. */
function refusalOf(error: unknown): Refusal | null {
  if (error instanceof LinkRefused) {
    const sentence = "This link has expired or was already used.";
    return { status: 401, error: sentence, code: "LINK_REFUSED" };
  }
  if (error instanceof TooManyFiles) {
    return { status: 429, error: error.message, code: "RATE_LIMITED" };
  }
  if (error instanceof FileTooLarge) {
    const sentence = `This file is larger than ${megabytesOf(error.maxBytes)}.`;
    return { status: 413, error: sentence, code: "TOO_LARGE" };
  }
  if (error instanceof ApplicationError) {
    return { status: HTTP_STATUS_OF[error.code], error: refusalText(error), code: error.code };
  }
  if (typeOf(error) === "encoding.unsupported") {
    return { status: 415, error: "Upload the file without compression.", code: "ENCODED" };
  }
  if (typeOf(error) === "request.aborted") {
    return { status: 400, error: "The upload was cut off.", code: "ABORTED" };
  }
  return null;
}

function typeOf(error: unknown): unknown {
  return (error as { type?: unknown }).type;
}
