import { mkdir, readdir, rm } from "node:fs/promises";
import { get } from "node:http";
import { connect, createServer, type Socket } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@broccoli/sdk";

import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE } from "../../db";
import type { ClaimedRun } from "../app";
import type { SandboxRunFailure } from "../domain";
import { type ControlRequest, type ControlTransport, pipeBothWays } from "../http";
import { type ChildExit, type ChildLauncher, childEnvironment } from "./childLauncher";
import {
  createRunFolder,
  ensureSlotCredential,
  groupReadable,
  readSlotCredential,
  writeStatus,
} from "./slotFiles";

/** How often an idle runner asks live for a run: a started sandbox opens within seconds. */
const CLAIM_INTERVAL_MS = 2_000;
/** Well inside live's 15-second health threshold, so one late beat never marks the slot down. */
const HEARTBEAT_INTERVAL_MS = 5_000;
/** How often a starting child is asked for `/readyz`, so the run turns ready soon after it is. */
const READY_POLL_MS = 500;

export interface SlotRunnerOptions {
  /** Holds `slot-credential` (created 0640 if missing) and `ingress.sock` (0660). */
  slotFolder: string;
  /** One folder per run, `<runsFolder>/<runId>`, with `secrets/encryption-key` 0600. */
  runsFolder: string;
  /** The runner's own health, root-only. */
  statusFile: string;
  control: ControlTransport;
  launcher: ChildLauncher;
  /** The child's loopback port. */
  childPort: number;
  /** Passed to the child as they are: `WEB_DIR`, `NODE_ENV`, `LOG_LEVEL`. */
  childCommandEnv?: Record<string, string>;
  /** The group live runs as, which the slot credential and the ingress socket get; unset keeps the creator's. */
  socketGroup?: number;
  logger: Logger;
}

/** Why a run ended on the runner. */
type RunEnd = "revoked" | "exited" | "halted";

/**
 * The trusted parent of a slot: sweeps leftovers, then claims runs from live one at a time, starts
 * each run's child and is its only way in. `stop()` is SIGTERM: kill, wait, remove the run folder.
 * Aborting `abandon` stops at once with no cleanup, as a crash would.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- one run's life, step by step, around shared state.
export async function startSlotRunner(
  options: SlotRunnerOptions,
  abandon?: AbortSignal,
): Promise<{ stop(): Promise<void> }> {
  const { slotFolder, runsFolder, statusFile, control, launcher, childPort, logger } = options;
  const halt = new AbortController();
  const halted = new Promise<"halted">((resolve) =>
    halt.signal.addEventListener("abort", () => resolve("halted"), { once: true }),
  );
  const isAbandoned = () => abandon?.aborted === true;
  let unreachable = false;
  let serving: { ready: boolean; connections: Set<Socket> } | null = null;

  /** Live's answer, or null while live is unreachable; logs an outage once. */
  const send: Send = async (request) => {
    const response = await control.send(request).catch(() => null);
    if (!response) {
      if (!unreachable) {
        logger.warn({ route: request.path }, "Live unreachable from the runner");
      }
      unreachable = true;
      return null;
    }
    unreachable = false;
    if (response.status === 200) {
      await writeStatus(statusFile, new Date());
    } else {
      logger.warn({ route: request.path, status: response.status }, "Live refused the runner");
    }
    return response;
  };

  const closeIngress = () => {
    if (serving) {
      serving.ready = false;
      for (const socket of serving.connections) socket.destroy();
    }
    serving = null;
  };

  const killAndRemove = async (runId?: string) => {
    await killUntilNoneRemain(launcher);
    const leftovers = runId ? [runId] : await readdir(runsFolder);
    for (const name of leftovers) {
      await rm(join(runsFolder, name), { recursive: true, force: true });
    }
    return leftovers.length;
  };

  /** Starts the run's child and serves it until the run is revoked, the child exits or the runner halts. */
  const serveRun = async (run: ClaimedRun): Promise<void> => {
    const credential = run.credential;
    const secrets = await send({ method: "GET", path: "/v1/run/secrets", credential });
    if (secrets?.status !== 200) {
      return;
    }
    const { databaseUrl, sandboxKey } = secrets.body as { databaseUrl: string; sandboxKey: string };
    const folder = await createRunFolder(runsFolder, run.id, sandboxKey, launcher);
    const child = launcher.start(
      childEnvironment(run, { databaseUrl, folder, childPort, extra: options.childCommandEnv }),
      folder,
    );
    logger.info({ runId: run.id, pid: child.pid }, "Sandbox child started");
    serving = { ready: false, connections: new Set() };
    const watched = watchRunEnd(child.exited, halted);
    const end = await superviseChild({
      run,
      serving,
      endOf: () => watched.end,
      ended: watched.signal,
      send,
      childPort,
      logger,
    });
    const exit = watched.exit;
    if (isAbandoned()) {
      return;
    }
    const wasReady = serving.ready;
    closeIngress();
    if (end === "exited") {
      logger.info(
        { runId: run.id, code: exit?.code, signal: exit?.signal },
        "Sandbox child exited",
      );
      if (!wasReady) {
        await send({
          method: "POST",
          path: "/v1/run/state",
          credential,
          body: { state: "FAILED", failure: failureOf(exit) },
        });
      }
    }
    await killAndRemove(run.id);
    logger.info({ runId: run.id }, "Sandbox run folder removed");
  };

  // The sweep comes first, so nothing of an earlier parent outlives a crash or restart.
  await mkdir(runsFolder, { recursive: true, mode: 0o711 });
  const swept = await killAndRemove();
  logger.info({ count: swept }, "Sandbox leftovers swept");
  await ensureSlotCredential(slotFolder, options.socketGroup);

  const ingress = createServer((browser) => {
    const current = serving;
    if (!current?.ready) {
      browser.destroy();
      return;
    }
    pipeBothWays(browser, connect(childPort, "127.0.0.1"));
    current.connections.add(browser);
    browser.on("close", () => current.connections.delete(browser));
  });
  const ingressPath = join(slotFolder, "ingress.sock");
  await rm(ingressPath, { force: true });
  await new Promise<void>((resolve, reject) => {
    ingress.once("error", reject).listen(ingressPath, () => {
      ingress.off("error", reject);
      resolve();
    });
  });
  await groupReadable(ingressPath, 0o660, options.socketGroup);

  const loop = (async () => {
    while (!halt.signal.aborted) {
      const claimed = await send({
        method: "POST",
        path: "/v1/claim",
        credential: await readSlotCredential(slotFolder),
      });
      const run = claimed?.status === 200 ? (claimed.body as { run: ClaimedRun | null }).run : null;
      if (run) {
        logger.info({ runId: run.id, sandboxId: run.sandboxId }, "Sandbox run claimed");
        await serveRun(run);
      } else {
        await sleep(CLAIM_INTERVAL_MS, halt.signal);
      }
    }
  })();

  const closeServer = () =>
    new Promise<void>((resolve) => {
      ingress.close(() => resolve());
      closeIngress();
    });
  abandon?.addEventListener(
    "abort",
    () => {
      halt.abort();
      void closeServer();
    },
    { once: true },
  );

  let stopping: Promise<void> | undefined;
  return {
    stop: () => {
      stopping ??= (async () => {
        halt.abort();
        await loop;
        await closeServer();
      })();
      return stopping;
    },
  };
}

type Send = (request: ControlRequest) => Promise<{ status: number; body: unknown } | null>;

/**
 * Reports the child ready once it answers, and sends the heartbeat, until the run is revoked, the
 * child exits or the runner halts.
 */
async function superviseChild({
  run,
  serving,
  endOf,
  ended,
  send,
  childPort,
  logger,
}: {
  run: ClaimedRun;
  serving: { ready: boolean };
  /** Why the run ended, once it has. */
  endOf: () => RunEnd | undefined;
  /** Aborted when the run ends, which wakes the loop. */
  ended: AbortSignal;
  send: Send;
  childPort: number;
  logger: Logger;
}): Promise<RunEnd> {
  const credential = run.credential;
  let lastHeartbeat = Date.now();
  for (;;) {
    if (!serving.ready && (await isReady(childPort))) {
      const response = await send({
        method: "POST",
        path: "/v1/run/state",
        credential,
        body: { state: "READY" },
      });
      if (response?.status === 401) return "revoked";
      if (response?.status === 200) {
        serving.ready = true;
        logger.info({ runId: run.id }, "Sandbox child ready");
      }
    }
    if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
      lastHeartbeat = Date.now();
      if ((await send({ method: "GET", path: "/v1/run", credential }))?.status === 401) {
        return "revoked";
      }
    }
    await sleep(serving.ready ? HEARTBEAT_INTERVAL_MS : READY_POLL_MS, ended);
    const end = endOf();
    if (end) return end;
  }
}

/** How the run ends, its child's exit or the runner's halt; `signal` aborts when it does. */
function watchRunEnd(
  exited: Promise<ChildExit>,
  halted: Promise<"halted">,
): { end?: RunEnd; exit?: ChildExit; signal: AbortSignal } {
  const ended = new AbortController();
  const watched: { end?: RunEnd; exit?: ChildExit; signal: AbortSignal } = {
    signal: ended.signal,
  };
  void Promise.race([
    exited.then((exit) => {
      watched.exit = exit;
      return "exited" as const;
    }),
    halted,
  ]).then((end) => {
    watched.end = end;
    ended.abort();
  });
  return watched;
}

/** Kills again on every pass, so a kill that failed to start is retried. */
async function killUntilNoneRemain(launcher: ChildLauncher): Promise<void> {
  await launcher.killAll();
  while ((await launcher.remaining()) > 0) {
    await delay(50);
    await launcher.killAll();
  }
}

/** Waits `ms`, or less once `signal` aborts; an abortable timer leaves nothing behind. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return delay(ms, undefined, { ref: false, signal }).catch(() => {});
}

function isReady(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const request = get(
      { host: "127.0.0.1", port, path: "/readyz", timeout: 2_000 },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

function failureOf(exit: ChildExit | undefined): SandboxRunFailure {
  return exit?.code === APPLIED_MIGRATION_DIFFERS_EXIT_CODE
    ? "APPLIED_MIGRATION_DIFFERS"
    : "START_FAILED";
}
