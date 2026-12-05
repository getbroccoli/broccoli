import { rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Logger } from "@broccoli/sdk";

import {
  fitMailPage,
  type LogPage,
  type MailPage,
  mailPageAfter,
  type MailQuery,
  mailQueryParams,
  MAX_READOUT_PAGE_BYTES,
  readLogQuery,
  readMailQuery,
} from "../domain";
import { getJson } from "../helpers";
import { bearerOf, sameSecret } from "../http";
import type { StartedChild } from "./childLauncher";
import { createLogBuffer, type LogBuffer } from "./logBuffer";
import { groupReadable } from "./slotFiles";

/** The run a runner serves, as its readouts see it. */
export interface ReadoutRun {
  runId: string;
  logs: LogBuffer;
  /** The child's own page of its run's mail; rejects when the child's answer is invalid or late. */
  readMail(query: MailQuery): Promise<MailPage>;
  /** Live's answer for the run's credential now; on `RUN_REVOKED` the runner ends the run. */
  checkRun(): Promise<RunCheck>;
}

export type RunCheck = "RUN_READY" | "RUN_NOT_READY" | "RUN_REVOKED" | "LIVE_UNREACHABLE";

/** The runner's readout socket, through which live reads the served run's logs and mail. */
export interface RunReadout {
  /** Serves `run` from now on. */
  serve(run: ReadoutRun): void;
  /** Serves no run; every read answers 404. */
  unserve(): void;
  stop(): Promise<void>;
}

/**
 * Listens on `socketPath` (0660, live's group) for live's reads. The slot credential only shows
 * the caller is live; each read also needs live to accept the run's own credential, checked after
 * the page is gathered, and live rechecks the run once the page arrives.
 */
export async function startRunReadout({
  socketPath,
  readSlotCredential,
  socketGroup,
  logger,
}: {
  socketPath: string;
  readSlotCredential: () => Promise<string>;
  /** The group live runs as; unset keeps the creator's. */
  socketGroup?: number;
  logger: Logger;
}): Promise<RunReadout> {
  let served: ReadoutRun | null = null;
  const server = createServer((request, response) => {
    void answer(request, readSlotCredential, () => served, logger)
      .catch((error: unknown): Reply => {
        logger.error({ err: (error as Error).name }, "Sandbox readout failed");
        return { status: 500, body: {} };
      })
      .then(({ status, body }) => reply(response, status, body));
  });
  await rm(socketPath, { force: true });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(socketPath, () => {
      server.off("error", reject);
      resolve();
    });
  });
  await groupReadable(socketPath, 0o660, socketGroup);
  return {
    serve: (run) => {
      served = run;
    },
    unserve: () => {
      served = null;
    },
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/**
 * The served run's readouts: its child's output kept in the runner's memory (read without ever
 * pausing the child), its mail read from the child, and live's answer for its credential, which
 * ends the run here at once when live refuses it.
 */
export function readoutRunOf(
  runId: string,
  child: StartedChild,
  {
    childPort,
    readoutToken,
    askLive,
    revoke,
  }: {
    childPort: number;
    readoutToken: string;
    /** `GET /v1/run` with the run's credential; null while live is unreachable. */
    askLive: () => Promise<{ status: number; body: unknown } | null>;
    revoke: () => void;
  },
): ReadoutRun {
  const logs = createLogBuffer();
  child.stdout.on("data", (chunk: Buffer) => logs.write("stdout", chunk));
  child.stderr.on("data", (chunk: Buffer) => logs.write("stderr", chunk));
  return {
    runId,
    logs,
    readMail: (query) => readChildMail({ childPort, token: readoutToken }, query),
    async checkRun() {
      const response = await askLive();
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
): Promise<MailPage> {
  const { status, body } = await getJson({
    port: childPort,
    path: `${CHILD_MAIL_PATH}?${mailQueryParams(query).toString()}`,
    bearer: token,
    timeoutMs: CHILD_MAIL_TIMEOUT_MS,
    maxBytes: MAX_CHILD_REPLY_BYTES,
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

const ROUTE = /^\/v1\/runs\/([^/?]+)\/(logs|mail)(?:\?(.*))?$/;

type Reply = { status: number; body: unknown };

async function answer(
  request: IncomingMessage,
  readSlotCredential: () => Promise<string>,
  servedRun: () => ReadoutRun | null,
  logger: Logger,
): Promise<Reply> {
  const match = request.method === "GET" ? ROUTE.exec(request.url ?? "") : null;
  if (!match) return { status: 404, body: {} };
  const [, runId, route, query = ""] = match as unknown as [
    string,
    string,
    "logs" | "mail",
    string?,
  ];
  const given = bearerOf(request);
  if (!given || !sameSecret(given, await readSlotCredential())) {
    logger.warn({ route, status: 401 }, "Sandbox readout refused");
    return { status: 401, body: {} };
  }
  const params = new URLSearchParams(query);
  const run = servedRun();
  if (route === "logs") {
    const logQuery = readLogQuery(params);
    if (!logQuery) return { status: 400, body: {} };
    if (run?.runId !== runId) return { status: 404, body: {} };
    return checked(run, route, run.logs.read(logQuery), logger);
  }
  const mailQuery = readMailQuery(params);
  if (!mailQuery) return { status: 400, body: {} };
  if (run?.runId !== runId) return { status: 404, body: {} };
  const page = await run.readMail(mailQuery).then(fitMailPage, () => null);
  if (!page) {
    logger.warn({ runId }, "Sandbox mail readout failed");
    return { status: 502, body: {} };
  }
  return checked(run, route, page, logger);
}

/** Sends `page` only if live still has the run, under its own credential, as ready. */
async function checked(
  run: ReadoutRun,
  route: "logs" | "mail",
  page: LogPage | MailPage,
  logger: Logger,
): Promise<Reply> {
  const check = await run.checkRun();
  switch (check) {
    case "RUN_READY": {
      const count = "entries" in page ? page.entries.length : page.mail.length;
      logger.info({ runId: run.runId, route, count }, "Sandbox readout served");
      return { status: 200, body: page };
    }
    case "RUN_REVOKED":
      logger.warn({ route, status: 404 }, "Sandbox readout refused");
      return { status: 404, body: {} };
    case "RUN_NOT_READY":
      return { status: 404, body: {} };
    case "LIVE_UNREACHABLE":
      return { status: 503, body: {} };
  }
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
