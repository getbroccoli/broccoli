import { randomBytes } from "node:crypto";
import { chmod, chown, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { connect, createServer, type Socket } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@broccoli/sdk";

import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE } from "../../db";
import type { ClaimedRun } from "../app";
import type { SandboxRunFailure } from "../domain";
import { type ControlRequest, type ControlTransport, pipeBothWays } from "../http";
import type { ChildExit, ChildLauncher } from "./childLauncher";

const CLAIM_INTERVAL_MS = 2_000;
const HEARTBEAT_INTERVAL_MS = 5_000;
const READY_POLL_MS = 500;
/** The runner is healthy while its last claim or heartbeat succeeded within this long. */
const HEALTHY_WITHIN_MS = 15_000;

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
  const send = async (request: ControlRequest) => {
    try {
      const response = await control.send(request);
      unreachable = false;
      if (response.status === 200) {
        await writeStatus(statusFile, new Date());
      } else {
        logger.warn({ route: request.path, status: response.status }, "Live refused the runner");
      }
      return response;
    } catch {
      if (!unreachable) {
        logger.warn({ route: request.path }, "Live unreachable from the runner");
      }
      unreachable = true;
      return null;
    }
  };

  const closeIngress = () => {
    if (serving) {
      serving.ready = false;
      for (const socket of serving.connections) socket.destroy();
    }
    serving = null;
  };

  const killAndRemove = async (runId?: string) => {
    await launcher.killAll();
    await waitUntilNoneRemain(launcher);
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
    const folder = join(runsFolder, run.id);
    await mkdir(join(folder, "secrets"), { recursive: true, mode: 0o700 });
    await writeFile(join(folder, "secrets", "encryption-key"), sandboxKey, { mode: 0o600 });
    await launcher.handOver(folder);
    const child = launcher.start(
      {
        BROCCOLI_MODE: "sandbox",
        SANDBOX_ID: run.sandboxId,
        SANDBOX_RUN_ID: run.id,
        SANDBOX_NAME: run.name,
        SANDBOX_RELEASE: run.build.release,
        DATABASE_URL: databaseUrl,
        DATA_DIR: folder,
        PORT: String(childPort),
        ...options.childCommandEnv,
      },
      folder,
    );
    logger.info({ runId: run.id, pid: child.pid }, "Sandbox child started");
    serving = { ready: false, connections: new Set() };
    let exit: ChildExit | undefined;
    const ended: Promise<RunEnd> = Promise.race([
      child.exited.then((value) => {
        exit = value;
        return "exited" as const;
      }),
      halted,
    ]);
    let end: RunEnd | null = null;
    let lastHeartbeat = Date.now();
    while (!end) {
      if (!serving.ready && (await isReady(childPort))) {
        const response = await send({
          method: "POST",
          path: "/v1/run/state",
          credential,
          body: { state: "READY" },
        });
        if (response?.status === 401) {
          end = "revoked";
          break;
        }
        if (response?.status === 200) {
          serving.ready = true;
          logger.info({ runId: run.id }, "Sandbox child ready");
        }
      }
      if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeat = Date.now();
        if ((await send({ method: "GET", path: "/v1/run", credential }))?.status === 401) {
          end = "revoked";
          break;
        }
      }
      end = await Promise.race([
        ended,
        delay(serving.ready ? HEARTBEAT_INTERVAL_MS : READY_POLL_MS, null, { ref: false }),
      ]);
    }
    if (isAbandoned()) {
      return;
    }
    const wasReady = serving.ready;
    closeIngress();
    if (end === "exited") {
      logger.info({ runId: run.id, code: exit?.code, signal: exit?.signal }, "Sandbox child exited");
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
      const claimed = await send({ method: "POST", path: "/v1/claim" , credential: await readSlotCredential(slotFolder) });
      const run = claimed?.status === 200 ? (claimed.body as { run: ClaimedRun | null }).run : null;
      if (run) {
        logger.info({ runId: run.id, sandboxId: run.sandboxId }, "Sandbox run claimed");
        await serveRun(run);
      } else {
        await Promise.race([halted, delay(CLAIM_INTERVAL_MS, null, { ref: false })]);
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

/** "HEALTHY" when the last claim or heartbeat succeeded within 15 s of `now`, else "STALE". */
export async function readRunnerHealth(statusFile: string, now: Date): Promise<"HEALTHY" | "STALE"> {
  const status = await readFile(statusFile, "utf8").catch(() => null);
  const last = status === null ? NaN : Date.parse((JSON.parse(status) as { at: string }).at);
  return now.getTime() - last <= HEALTHY_WITHIN_MS ? "HEALTHY" : "STALE";
}

async function writeStatus(statusFile: string, at: Date): Promise<void> {
  await writeFile(statusFile, JSON.stringify({ at: at.toISOString() }), { mode: 0o600 });
}

/** Creates the slot credential once, exclusively, so a restart keeps the one live reads. */
async function ensureSlotCredential(slotFolder: string, group?: number): Promise<void> {
  const path = join(slotFolder, "slot-credential");
  try {
    await writeFile(path, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return;
    throw error;
  }
  await groupReadable(path, 0o640, group);
}

async function readSlotCredential(slotFolder: string): Promise<string> {
  return (await readFile(join(slotFolder, "slot-credential"), "utf8")).trim();
}

/** Mode first, then the group: the runner holds no capability to change modes of files it gave away. */
async function groupReadable(path: string, mode: number, group?: number): Promise<void> {
  await chmod(path, mode);
  if (group !== undefined) {
    await chown(path, 0, group);
  }
}

async function waitUntilNoneRemain(launcher: ChildLauncher): Promise<void> {
  while ((await launcher.remaining()) > 0) {
    await delay(50);
  }
}

function isReady(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const request = get({ host: "127.0.0.1", port, path: "/readyz", timeout: 2_000 }, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

function failureOf(exit: ChildExit | undefined): SandboxRunFailure {
  return exit?.code === APPLIED_MIGRATION_DIFFERS_EXIT_CODE
    ? "APPLIED_MIGRATION_DIFFERS"
    : "START_FAILED";
}
