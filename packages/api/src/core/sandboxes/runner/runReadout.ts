import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from "node:http";
import type { TLSSocket } from "node:tls";
import type { Logger } from "@getbroccoli/sdk";

import {
  type MailPage,
  type MailQuery,
  mailPageAfter,
  mailQueryParams,
  MAX_READOUT_PAGE_BYTES,
  readLogQuery,
  REVIEW_DEADLINE_MS,
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  type SandboxSlot,
} from "../domain";
import { getJson, responseDeadline } from "../helpers";
import { bearerOf, sameSecret, sessionHttpServer } from "../http";
import { readEndedRunLogs } from "./endedRunLogs";
import type { LogBuffer } from "./logBuffer";
import {
  checked,
  readAppMenuPage,
  readMailPage,
  readReviewPage,
  type ReadoutReply,
} from "./readoutPages";
import { relayGraphql, type GraphqlChild } from "./relayGraphql";
import { readChildAppMenu, readChildReviewPeople } from "./reviewChild";
import { listenOnSlotSocket } from "./slotFiles";

/** The run a runner serves, as its readouts see it. */
export interface ReadoutRun {
  runId: string;
  logs: LogBuffer;
  /** The child's own page of its run's mail; rejects when the child's answer is invalid or late. */
  readMail(query: MailQuery, signal: AbortSignal): Promise<MailPage>;
  readPeople(query: ReviewPeopleQuery, signal: AbortSignal): Promise<ReviewPeoplePage>;
  /** The child's app menu paths; live picks where a preview opens from them. */
  readAppMenu(signal: AbortSignal): Promise<ReviewAppMenuPage>;
  /** Live's answer for the run's credential now; on `RUN_REVOKED` the runner ends the run. */
  checkRun(signal?: AbortSignal): Promise<RunCheck>;
  graphql?: GraphqlChild;
}

export type RunCheck = "RUN_READY" | "RUN_NOT_READY" | "RUN_REVOKED" | "LIVE_UNREACHABLE";

/** The runner's readout socket, through which live reads the served run's logs and mail. */
export interface RunReadout {
  /** Serves `run` from now on. */
  serve(run: ReadoutRun): void;
  /** Serves no run; every read answers 404. */
  unserve(): void;
  accept: (socket: TLSSocket) => void;
  stop(): Promise<void>;
}

/**
 * Listens on `socketPath` (0660, live's group) for live's reads. The slot credential only shows
 * the caller is live; each read also needs live to accept the run's own credential, checked after
 * the page is gathered, and live rechecks the run once the page arrives.
 */
export async function startRunReadout({
  socketPath,
  archiveFolder,
  readSlotCredential,
  socketGroup,
  logger,
}: {
  socketPath?: string;
  /** Where the runner keeps each ended run's log page; unset serves no archived page. */
  archiveFolder?: string;
  readSlotCredential: (signal: AbortSignal) => Promise<string>;
  /** The group live runs as; unset keeps the creator's. */
  socketGroup?: number;
  logger: Logger;
}): Promise<RunReadout> {
  let served: ReadoutRun | null = null;
  const listener: RequestListener = (request, response) => {
    const closed = new AbortController();
    response.once("close", () => closed.abort());
    void answer(
      request,
      response,
      readSlotCredential,
      () => served,
      archiveFolder,
      logger,
      closed.signal,
    )
      .catch((error: unknown): ReadoutReply => {
        if (!closed.signal.aborted)
          logger.error({ err: (error as Error).name }, "Sandbox readout failed");
        return { status: 500, body: {} };
      })
      .then(({ status, body }) => {
        if (!closed.signal.aborted) reply(response, status, body);
      });
  };
  const session = socketPath === undefined ? sessionHttpServer(listener) : undefined;
  const server = session?.server ?? createServer(listener);
  if (socketPath !== undefined) await listenOnSlotSocket(server, socketPath, socketGroup);
  else server.maxRequestsPerSocket = 1;
  return {
    serve: (run) => {
      served = run;
    },
    unserve: () => {
      served = null;
    },
    accept: (socket) => {
      server.emit("connection", socket);
    },
    stop:
      session?.close ??
      (() =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        })),
  };
}

/**
 * The served run's readouts: its child's output kept in the runner's memory (read without ever
 * pausing the child), its mail read from the child, and live's answer for its credential, which
 * ends the run here at once when live refuses it.
 */
export function readoutRunOf(
  { id: runId, origin }: { id: string; origin: string | null },
  logs: LogBuffer,
  {
    childPort,
    readoutToken,
    askLive,
    revoke,
    slot,
    runSignal,
    isReady,
  }: {
    childPort: number;
    readoutToken: string;
    /** `GET /v1/run` with the run's credential; null while live is unreachable. */
    askLive: (signal?: AbortSignal) => Promise<{ status: number; body: unknown } | null>;
    revoke: () => void;
    slot: SandboxSlot;
    runSignal: AbortSignal;
    isReady: () => boolean;
  },
): ReadoutRun {
  return {
    runId,
    logs,
    graphql:
      slot === "AGENT"
        ? {
            port: childPort,
            origin: origin ?? `http://127.0.0.1:${childPort}`,
            signal: runSignal,
            isReady,
          }
        : undefined,
    readMail: (query, signal) => readChildMail({ childPort, token: readoutToken }, query, signal),
    readPeople: (query, signal) =>
      readChildReviewPeople({ port: childPort, token: readoutToken }, query, signal),
    readAppMenu: (signal) => readChildAppMenu({ port: childPort, token: readoutToken }, signal),
    async checkRun(signal) {
      const response = await askLive(signal);
      if (response?.status === 401) {
        revoke();
        return "RUN_REVOKED";
      }
      if (response?.status !== 200) return "LIVE_UNREACHABLE";
      const { state } = response.body as { state: string };
      return state === "READY" ? "RUN_READY" : "RUN_NOT_READY";
    },
  };
}

/** Reads the child's mail route on loopback with its readout token, within the page bound. */
async function readChildMail(
  { childPort, token }: { childPort: number; token: string },
  query: MailQuery,
  signal: AbortSignal,
): Promise<MailPage> {
  const { status, body } = await getJson({
    port: childPort,
    path: `${CHILD_MAIL_PATH}?${mailQueryParams(query).toString()}`,
    bearer: token,
    maxBytes: MAX_CHILD_REPLY_BYTES,
    signal: AbortSignal.any([signal, AbortSignal.timeout(CHILD_MAIL_TIMEOUT_MS)]),
  });
  if (status !== 200) throw new Error(`The child answered ${status}`);
  return mailPageAfter(query.before).parse(body);
}

/** The child's mail route, which its ingress refuses to browsers. */
const CHILD_MAIL_PATH = "/sandbox-readout/v1/mail";
/** A child that takes longer is treated as failed, well inside live's own wait. */
const CHILD_MAIL_TIMEOUT_MS = 5_000;
/** A full page plus room; the runner re-pages a valid reply larger than its own page. */
const MAX_CHILD_REPLY_BYTES = MAX_READOUT_PAGE_BYTES + 64 * 1024;

const ROUTES: Record<string, RegExp> = {
  GET: /^\/v1\/runs\/([^/?]+)\/(logs|mail|review-people|app-menu|ended-logs)(?:\?(.*))?$/,
  POST: /^\/v1\/runs\/([^/?]+)\/(graphql)$/,
};

/** The shape of a run id's route segment; anything else names no run the runner kept. */
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The last ended run's retained page, served while the slot has not started its next run. */
async function readEndedLogPage(
  runId: string,
  params: URLSearchParams,
  archiveFolder: string | undefined,
  logger: Logger,
  signal: AbortSignal,
): Promise<ReadoutReply> {
  const query = readLogQuery(params);
  if (!query) return { status: 400, body: {} };
  if (!RUN_ID.test(runId)) {
    logger.warn(
      { route: "ended-logs", outcome: "INVALID_RUN_ID" },
      "Sandbox ended-log readout unavailable",
    );
    return { status: 404, body: {} };
  }
  const page = archiveFolder ? await readEndedRunLogs(archiveFolder, runId, query) : null;
  if (!page || signal.aborted) {
    logger.warn({ runId, route: "ended-logs" }, "Sandbox ended-log readout unavailable");
    return { status: 404, body: {} };
  }
  logger.info({ runId, route: "ended-logs", count: page.entries.length }, "Sandbox readout served");
  return { status: 200, body: page };
}

async function answer(
  request: IncomingMessage,
  response: ServerResponse,
  readSlotCredential: (signal: AbortSignal) => Promise<string>,
  servedRun: () => ReadoutRun | null,
  archiveFolder: string | undefined,
  logger: Logger,
  signal: AbortSignal,
): Promise<ReadoutReply> {
  const method = request.method;
  const match = (method === "GET" || method === "POST") && ROUTES[method]?.exec(request.url ?? "");
  if (!match) return { status: 404, body: {} };
  const [, runId, route, query = ""] = match;
  if (!runId) return { status: 404, body: {} };
  const given = bearerOf(request);
  if (!given || !sameSecret(given, await readSlotCredential(signal))) {
    logger.warn({ route, status: 401 }, "Sandbox readout refused");
    return { status: 401, body: {} };
  }
  const params = new URLSearchParams(query);
  // The last ended run's page outlives its served run, so it needs no run to be served.
  if (route === "ended-logs") return readEndedLogPage(runId, params, archiveFolder, logger, signal);
  const run = servedRun();
  if (route === "graphql") {
    if (run?.runId !== runId || !run.graphql) return { status: 404, body: {} };
    const answer = await relayGraphql(request, {
      run,
      child: run.graphql,
      isServed: () => servedRun() === run,
      signal,
    });
    const outcome = { runId, status: answer.status };
    if (answer.status === 200) logger.info(outcome, "Sandbox API call completed");
    else logger.warn(outcome, "Sandbox API call did not return a result");
    return answer;
  }
  if (route === "review-people") {
    if (run?.runId !== runId) return { status: 404, body: {} };
    return readReviewPage(run, params, responseDeadline(response, REVIEW_DEADLINE_MS), logger);
  }
  if (route === "app-menu") {
    if (run?.runId !== runId) return { status: 404, body: {} };
    return readAppMenuPage(run, signal, logger);
  }
  if (route === "logs") {
    const logQuery = readLogQuery(params);
    if (!logQuery) return { status: 400, body: {} };
    if (run?.runId !== runId) return { status: 404, body: {} };
    return checked(run, route, run.logs.read(logQuery), logger, signal);
  }
  return readMailPage(run, runId, params, signal, logger);
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  if (response.destroyed) return;
  response
    .writeHead(status, { "content-type": "application/json" })
    .end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
