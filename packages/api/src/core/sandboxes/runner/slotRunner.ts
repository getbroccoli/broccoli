import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "@getbroccoli/sdk";

import type { ClaimedRun } from "../app";
import {
  SandboxMigrationProofFailed,
  type ReportedMigrations,
  type SandboxRunFailure,
  type SandboxSlot,
} from "../domain";
import { type ControlTransport, SEND_TIMEOUT_MS } from "../http";
import { type ChildLauncher, childEnvironment, withDatabaseHost } from "./childLauncher";
import { connectRunBrowser } from "./connectRunBrowser";
import { clearEndedLogs as clearEndedRunLogs, readPackageCheckLogs } from "./endedRunLogs";
import { bufferChildOutput, createLogBuffer, type LogBuffer } from "./logBuffer";
import { MANAGED_RUNS_FOLDER } from "./managedResidue";
import { runPackageCheck } from "./packageCheck";
import { fetchRunPackages, lacksOwnSite } from "./runPackages";
import {
  closeRun,
  releaseStepWithWarnings,
  reportRunFailure,
  type Send,
  sleep,
  superviseChild,
  watchRunEnd,
} from "./runSupervision";
import { startSlotEndpoints } from "./slotEndpoints";
import { createRunFolder, managedRunnerBirth, readSlotCredential, writeStatus } from "./slotFiles";
import { type ProveMigrations, witnessLaunch } from "./witnessLaunch";

/** How often an idle runner asks live for a run: a started sandbox opens within seconds. */
const CLAIM_INTERVAL_MS = 2_000;
export type SlotRunnerOptions = {
  slot: SandboxSlot;
  /** The trusted runner's own packaged image identity. */
  releaseIdentity?: string;
  /** The web shell's import map hash, which every page's policy allows. */
  importMapHash: string;
  /** Holds `slot-credential` (created 0640 if missing), `ingress.sock` and `readout.sock` (0660). */
  slotFolder: string;
  /** The runner's own health, root-only. */
  statusFile: string;
  launcher: ChildLauncher;
  /** Verifies declared package journals before an eligible child can start. */
  proveMigrations?: ProveMigrations;
  /** The child's loopback port. */
  childPort: number;
  /** Passed to the child as they are: `WEB_DIR`, `NODE_ENV`, `LOG_LEVEL`. */
  childCommandEnv?: Record<string, string>;
  /** The group live runs as, which the slot credential and the ingress socket get; unset keeps the creator's. */
  socketGroup?: number;
  logger: Logger;
} & (
  | { control: ControlTransport; managed?: never; runsFolder: string }
  | {
      control?: never;
      runsFolder?: never;
      managed: { databaseHost: string; cleanupCommand: readonly [string, ...string[]] };
    }
);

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
  const { slotFolder, statusFile, launcher, childPort, logger } = options;
  if (abandon?.aborted) return { stop: () => Promise.resolve(), retired: Promise.resolve() };
  const runsFolder = options.managed ? MANAGED_RUNS_FOLDER : options.runsFolder;
  const runnerBirth = options.managed ? await managedRunnerBirth() : undefined;
  const endpoints = await startSlotEndpoints(options);
  const { control, ingress, readout } = endpoints;
  const halt = new AbortController();
  const stopping = abandon ? AbortSignal.any([halt.signal, abandon]) : halt.signal;
  const halted = new Promise<"halted">((resolve) =>
    halt.signal.addEventListener("abort", () => resolve("halted"), { once: true }),
  );
  const isAbandoned = () => abandon?.aborted === true;
  let unreachable = false;

  /** Live's answer, or null while live is unreachable; logs an outage once. */
  const send: Send = async (request) => {
    const bounds = [halt.signal, AbortSignal.timeout(SEND_TIMEOUT_MS)];
    if (request.signal) bounds.push(request.signal);
    const response = await control
      .send({ ...request, signal: AbortSignal.any(bounds) })
      .catch(() => null);
    if (!response) {
      if (!unreachable && !halt.signal.aborted && !request.signal?.aborted) {
        logger.warn({ route: request.path }, "Live unreachable from the runner");
      }
      unreachable = true;
      return null;
    }
    unreachable = false;
    if (halt.signal.aborted) return response;
    if (response.status === 200) {
      // A status that fails to write goes stale, which the health check reports.
      await writeStatus(statusFile, new Date(), runnerBirth).catch(() => {});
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
    { databaseUrl: liveDatabaseUrl, sandboxKey }: RunSecrets,
    readoutToken: string,
    logs: LogBuffer,
  ) => {
    // A managed slot has no DNS, so the proof and the child reach the database by IP.
    const databaseUrl = options.managed
      ? withDatabaseHost(liveDatabaseUrl, options.managed.databaseHost)
      : liveDatabaseUrl;
    const { folder, requireCurrent } = await witnessLaunch({
      run,
      fetchPackages: (signal) => fetchRunPackages(control, run, logger, signal),
      stagePackages: async (packages, { requireCurrent, waitForHeartbeat }) => {
        requireCurrent();
        const folder = await createRunFolder(runsFolder, run.id, { sandboxKey, packages });
        if (waitForHeartbeat) await waitForHeartbeat();
        requireCurrent();
        await launcher.handOver(folder);
        return folder;
      },
      databaseUrl,
      stopping,
      proveMigrations: options.proveMigrations,
      send,
    }).catch((error: unknown) => {
      if (run.migrationWitness)
        logger.warn({ runId: run.id }, "Sandbox witnessed startup did not complete");
      throw error;
    });
    const env = childEnvironment(run, {
      slot: options.slot,
      databaseUrl,
      folder,
      childPort,
      readoutToken,
      extra: options.childCommandEnv,
    });
    requireCurrent();
    const child = launcher.start(env, folder);
    // Before readiness: a start that never answers still leaves its first lines to read.
    bufferChildOutput(logs, child);
    return child;
  };

  const reportFailure = (
    run: ClaimedRun,
    failure: SandboxRunFailure,
    migrations?: ReportedMigrations,
  ) => reportRunFailure(send, run, failure, migrations);

  const failedLaunch = async (run: ClaimedRun, error: unknown) => {
    const failure = error instanceof SandboxMigrationProofFailed ? error.failure : "START_FAILED";
    logger.warn({ runId: run.id, failure }, "Sandbox child did not start");
    await reportFailure(run, failure);
    await removeRunFolder(run.id);
    return null;
  };

  const runSecrets = async (run: ClaimedRun): Promise<RunSecrets | null> => {
    const response = await send({
      method: "GET",
      path: "/v1/run/secrets",
      credential: run.credential,
    });
    return response?.status === 200 ? (response.body as RunSecrets) : null;
  };

  /** Starts the run's child and serves it until the run is revoked, the child exits or the runner halts. */
  const serveRun = async (run: ClaimedRun): Promise<void> => {
    const secrets = await runSecrets(run);
    if (!secrets || halt.signal.aborted) return;
    // In memory only: the child's environment is the one other place it exists.
    const readoutToken = randomBytes(32).toString("base64url");
    const preflight = await readPackageCheckLogs(endpoints.endedLogsFolder, run.id);
    const logs = createLogBuffer(undefined, preflight);
    const child = await launch(run, secrets, readoutToken, logs).catch((error: unknown) =>
      halt.signal.aborted ? null : failedLaunch(run, error),
    );
    if (!child) return;
    logger.info({ runId: run.id, pid: child.pid }, "Sandbox child started");
    const serving = { ready: false };
    const releaseStep = releaseStepWithWarnings(join(runsFolder, run.id), logs);
    const revoke = new AbortController();
    const watched = watchRunEnd(child.exited, halted, revoke.signal);
    const { openIngress } = connectRunBrowser(run, {
      ...options,
      control,
      readout,
      ingress,
      readoutToken,
      logs,
      serving: watched.signal,
      isReady: () => serving.ready,
      revoke,
    });
    const end = await superviseChild({
      run,
      releaseIdentity: options.releaseIdentity,
      serving,
      openIngress,
      releaseStep,
      endOf: () => watched.end,
      ended: watched.signal,
      send,
      childPort,
      logger,
    });
    await closeRun(run, {
      end,
      child,
      logs,
      exit: watched.exit,
      ready: serving.ready,
      archiveFolder: endpoints.endedLogsFolder,
      releaseStep,
      send,
      logger,
      abandoned: isAbandoned,
      stopServing: () => {
        readout.unserve();
        ingress.close();
      },
    });
  };

  /** A new start takes the slot, so the previous run's page is no longer the one live may read. */
  const clearEndedLogs = (runId: string): Promise<void> =>
    clearEndedRunLogs(endpoints.endedLogsFolder, runId, logger);

  const checkPackages = (run: ClaimedRun): Promise<void> =>
    runPackageCheck(run, options, {
      control,
      runsFolder,
      signal: halt.signal,
      halted,
      send,
      archiveFolder: endpoints.endedLogsFolder,
      abandoned: isAbandoned,
      logger,
    });

  const abandonRun = () => {
    halt.abort();
    void endpoints.stop().catch(() => {});
  };
  abandon?.addEventListener("abort", abandonRun, { once: true });
  if (isAbandoned()) abandonRun();

  const runSlot = async () => {
    while (!halt.signal.aborted) {
      const credential = await readSlotCredential(slotFolder);
      if (halt.signal.aborted) return;
      const claimed = await send({
        method: "POST",
        path: "/v1/claim",
        credential,
        body: options.releaseIdentity ? { releaseIdentity: options.releaseIdentity } : undefined,
      });
      if (halt.signal.aborted) return;
      const run = claimed?.status === 200 ? (claimed.body as { run: ClaimedRun | null }).run : null;
      if (run) {
        logger.info({ runId: run.id, sandboxId: run.sandboxId }, "Sandbox run claimed");
        if (run.slot !== options.slot) {
          logger.warn({ runId: run.id, slot: run.slot }, "Sandbox run of another slot refused");
          await reportFailure(run, "START_FAILED");
        } else if (
          run.build.releaseIdentity &&
          run.build.releaseIdentity !== options.releaseIdentity
        ) {
          logger.warn({ runId: run.id }, "Sandbox run requires another image");
          await reportFailure(run, "START_FAILED");
        } else if (lacksOwnSite(run)) {
          logger.warn({ runId: run.id }, "Sandbox package build has no site of its own");
          await reportFailure(run, "START_FAILED");
        } else {
          await clearEndedLogs(run.id);
          if (run.purpose === "CHECK_PACKAGES") await checkPackages(run);
          else await serveRun(run);
        }
        break;
      }
      await sleep(CLAIM_INTERVAL_MS, halt.signal);
    }
  };
  const retired = runSlot()
    .then(
      async () => {
        await endpoints.stop();
        if (!isAbandoned()) logger.info("Sandbox runner retired");
      },
      async (error: unknown) => {
        await endpoints.stop().catch(() => {
          logger.warn(
            { slot: options.slot, outcome: "STOP_FAILED" },
            "Sandbox runner endpoints failed to stop",
          );
        });
        throw error;
      },
    )
    .finally(() => abandon?.removeEventListener("abort", abandonRun));

  return {
    stop: () => {
      halt.abort();
      return retired;
    },
    retired,
  };
}

type RunSecrets = { databaseUrl: string; sandboxKey: string };
