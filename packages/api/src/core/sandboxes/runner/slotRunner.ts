import { randomBytes } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@broccoli/sdk";

import type { ClaimedRun } from "../app";
import type { ReportedMigrations, SandboxRunFailure, SandboxSlot } from "../domain";
import type { ControlRequest, ControlTransport } from "../http";
import { startChildIngress } from "./childIngress";
import {
  type ChildExit,
  type ChildLauncher,
  childEnvironment,
  isChildReady,
} from "./childLauncher";
import { failureOf, readReleaseStep } from "./releaseStepFile";
import { fetchRunPackages, lacksOwnSite } from "./runPackages";
import { readoutRunOf, startRunReadout } from "./runReadout";
import {
  createRunFolder,
  ensureSlotCredential,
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
  slot: SandboxSlot;
  /** The web shell's import map hash, which every page's policy allows. */
  importMapHash: string;
  /** Holds `slot-credential` (created 0640 if missing), `ingress.sock` and `readout.sock` (0660). */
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
 * The trusted parent of a slot: removes leftover run folders, claims one run from live, starts its
 * child and is its only way in. After that run it retires without signalling the child or touching
 * its folder: the process exits, so the container's init ends the child and everything it started,
 * and the restart brings a fresh tmpfs. `stop()` is SIGTERM: end the run in progress, then retire. Aborting
 * `abandon` stops at once with no cleanup, as a crash would.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- one run's life, step by step, around shared state.
export async function startSlotRunner(
  options: SlotRunnerOptions,
  abandon?: AbortSignal,
): Promise<{ stop(): Promise<void>; retired: Promise<void> }> {
  const { slotFolder, runsFolder, statusFile, control, launcher, childPort, logger } = options;
  const halt = new AbortController();
  const halted = new Promise<"halted">((resolve) =>
    halt.signal.addEventListener("abort", () => resolve("halted"), { once: true }),
  );
  const isAbandoned = () => abandon?.aborted === true;
  let unreachable = false;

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
      // A status that fails to write goes stale, which the health check reports.
      await writeStatus(statusFile, new Date()).catch(() => {});
    } else {
      logger.warn({ route: request.path, status: response.status }, "Live refused the runner");
    }
    return response;
  };

  const removeRunFolder = (name: string) =>
    rm(join(runsFolder, name), { recursive: true, force: true });

  /** Fetches the build's packages, writes the run folder and starts the child in it. */
  const launch = async (
    run: ClaimedRun,
    { databaseUrl, sandboxKey }: RunSecrets,
    readoutToken: string,
  ) => {
    const packages = await fetchRunPackages(control, run, logger);
    const folder = await createRunFolder(runsFolder, run.id, { sandboxKey, packages }, launcher);
    return launcher.start(
      childEnvironment(run, {
        slot: options.slot,
        databaseUrl,
        folder,
        childPort,
        readoutToken,
        extra: options.childCommandEnv,
      }),
      folder,
    );
  };

  const reportFailure = async (run: ClaimedRun, failure: SandboxRunFailure) =>
    send({
      method: "POST",
      path: "/v1/run/state",
      credential: run.credential,
      body: { state: "FAILED", failure, ...(await readReleaseStep(join(runsFolder, run.id))) },
    });

  /** Starts the run's child and serves it until the run is revoked, the child exits or the runner halts. */
  const serveRun = async (run: ClaimedRun): Promise<void> => {
    const secrets = await send({
      method: "GET",
      path: "/v1/run/secrets",
      credential: run.credential,
    });
    if (secrets?.status !== 200) return;
    // In memory only: the child's environment is the one other place it exists.
    const readoutToken = randomBytes(32).toString("base64url");
    const child = await launch(run, secrets.body as RunSecrets, readoutToken).catch(() => null);
    if (!child) {
      logger.warn({ runId: run.id }, "Sandbox child did not start");
      await reportFailure(run, "START_FAILED");
      await removeRunFolder(run.id);
      return;
    }
    logger.info({ runId: run.id, pid: child.pid }, "Sandbox child started");
    const serving = { ready: false };
    const revoke = new AbortController();
    const watched = watchRunEnd(child.exited, halted, revoke.signal);
    readout.serve(
      readoutRunOf(run, child, {
        childPort,
        readoutToken,
        // Not through `send`: only claim and heartbeat write the health file, so reads never race it.
        askLive: (signal) =>
          control
            .send({ method: "GET", path: "/v1/run", credential: run.credential, signal })
            .catch(() => null),
        revoke: () => revoke.abort(),
        slot: options.slot,
        runSignal: watched.signal,
        isReady: () => serving.ready,
      }),
    );
    const end = await superviseChild({
      run,
      serving,
      openIngress: () =>
        ingress.open({
          slot: options.slot,
          runId: run.id,
          origin: run.origin,
          ownSite: run.ownSite,
          importMapHash: options.importMapHash,
        }),
      releaseStep: () => readReleaseStep(join(runsFolder, run.id)),
      endOf: () => watched.end,
      ended: watched.signal,
      send,
      childPort,
      logger,
    });
    if (isAbandoned()) return;
    readout.unserve();
    ingress.close();
    if (end === "exited") {
      logger.info(
        { runId: run.id, code: watched.exit?.code, signal: watched.exit?.signal },
        "Sandbox child exited",
      );
      if (!serving.ready) {
        await reportFailure(run, failureOf(watched.exit));
      }
    }
    // The child may still run, so its folder stays: both end with the container once the runner retires.
  };

  // An earlier parent's processes died with its container; only its run folders may remain.
  await mkdir(runsFolder, { recursive: true, mode: 0o711 });
  const leftovers = await readdir(runsFolder);
  for (const name of leftovers) await removeRunFolder(name);
  logger.info({ count: leftovers.length }, "Sandbox leftovers swept");
  await ensureSlotCredential(slotFolder, options.socketGroup);

  const ingress = await startChildIngress({
    socketPath: join(slotFolder, "ingress.sock"),
    childPort,
    socketGroup: options.socketGroup,
  });

  const readout = await startRunReadout({
    socketPath: join(slotFolder, "readout.sock"),
    readSlotCredential: () => readSlotCredential(slotFolder),
    socketGroup: options.socketGroup,
    logger,
  });

  abandon?.addEventListener(
    "abort",
    () => {
      halt.abort();
      void ingress.stop();
      void readout.stop();
    },
    { once: true },
  );

  const retired = (async () => {
    while (!halt.signal.aborted) {
      const claimed = await send({
        method: "POST",
        path: "/v1/claim",
        credential: await readSlotCredential(slotFolder),
      });
      const run = claimed?.status === 200 ? (claimed.body as { run: ClaimedRun | null }).run : null;
      if (run) {
        logger.info({ runId: run.id, sandboxId: run.sandboxId }, "Sandbox run claimed");
        if (run.slot !== options.slot) {
          logger.warn({ runId: run.id, slot: run.slot }, "Sandbox run of another slot refused");
          await reportFailure(run, "START_FAILED");
        } else if (lacksOwnSite(run)) {
          logger.warn({ runId: run.id }, "Sandbox package build has no site of its own");
          await reportFailure(run, "START_FAILED");
        } else {
          await serveRun(run);
        }
        break;
      }
      await sleep(CLAIM_INTERVAL_MS, halt.signal);
    }
    if (isAbandoned()) return;
    await ingress.stop();
    await readout.stop();
    logger.info("Sandbox runner retired");
  })();

  return {
    stop: () => {
      halt.abort();
      return retired;
    },
    retired,
  };
}

type RunSecrets = { databaseUrl: string; sandboxKey: string };

type Send = (request: ControlRequest) => Promise<{ status: number; body: unknown } | null>;

/**
 * Reports the child ready once it answers, and sends the heartbeat, until the run is revoked, the
 * child exits or the runner halts.
 */
async function superviseChild({
  run,
  serving,
  openIngress,
  releaseStep,
  endOf,
  ended,
  send,
  childPort,
  logger,
}: {
  run: ClaimedRun;
  serving: { ready: boolean };
  /** Lets browsers in, once live has the run as ready. */
  openIngress: () => void;
  /** What the child wrote of its release step, sent with the ready report. */
  releaseStep: () => Promise<ReportedMigrations>;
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
    if (!serving.ready && (await isChildReady(childPort))) {
      const response = await send({
        method: "POST",
        path: "/v1/run/state",
        credential,
        body: { state: "READY", ...(await releaseStep()) },
      });
      if (response?.status === 401) return "revoked";
      if (response?.status === 200) {
        serving.ready = true;
        openIngress();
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

/** How the run ends, its child's exit, the runner's halt or a revoke; `signal` aborts when it does. */
function watchRunEnd(
  exited: Promise<ChildExit>,
  halted: Promise<"halted">,
  revoked: AbortSignal,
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
    new Promise<"revoked">((resolve) =>
      revoked.addEventListener("abort", () => resolve("revoked"), { once: true }),
    ),
  ]).then((end) => {
    watched.end = end;
    ended.abort();
  });
  return watched;
}

/** Waits `ms`, or less once `signal` aborts; an abortable timer leaves nothing behind. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return delay(ms, undefined, { ref: false, signal }).catch(() => {});
}
