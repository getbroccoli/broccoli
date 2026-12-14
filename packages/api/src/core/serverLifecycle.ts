import type { Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Router } from "express";

import { CustomFieldDefinitionsRefused } from "./customFields";
import { type Database, transactor } from "./db";
import type { Deployment } from "./env";
import type { GraphqlApi } from "./graphql";
import { type JobOwner, type ModuleJobs } from "./jobs";
import type { Readiness } from "./readiness";
import {
  activateRequestedRelease,
  type BackupIdentity,
  buildManifestInstalled,
  type JobAdmissionRelease,
  type LiveSandboxReviewContext,
  prepareSupervisedBuild,
  readReleaseBackupRows,
  recordReleaseFailure,
  type ReleaseCapability,
  releaseFailureOf,
  retainReleaseBackups,
  type SandboxBuild,
  managedRemoteBackups,
  stockReleaseBackup,
} from "./sandboxes";

type SupervisedLiveRelease = {
  owner: JobOwner;
  image: { release: string; releaseIdentity: string };
};

/** What a composition adds beside the modules; tests and live's slots use it. */
export interface StartOptions {
  clock?: () => Date;
  slots?: (dependencies: ModuleDependencies) => SlotServers;
  afterStop?: () => Promise<void>;
  /** Called when the start fails, before its database connection closes. */
  recordFailedStart?: (orm: Orm, error: unknown) => Promise<unknown>;
  supervisedJobs?:
    | { release?: JobAdmissionRelease; liveRelease?: never }
    | { liveRelease: () => Promise<SupervisedLiveRelease | undefined>; release?: never };
}

export type SupervisedReleaseStartup = {
  capability: ReleaseCapability;
  build?: SandboxBuild;
  release?: JobAdmissionRelease;
  retainBackups?(stopped: AbortSignal): Promise<void>;
  /** Records why this start's activation failed, before the writer closes; never throws. */
  recordFailure?(error: unknown): Promise<void>;
};

/** Prepares a release on the writer session before handing it to the job runner. */
export async function prepareSupervisedRelease(
  live: SupervisedLiveRelease,
  options: {
    databaseUrl: string;
    dataDir: string;
    deployment: Deployment;
    encryptionKey: string;
    logger: Logger;
    eventBus: Parameters<typeof transactor>[1];
    beforeCommit: Parameters<typeof transactor>[2];
  },
): Promise<SupervisedReleaseStartup> {
  const { owner, image } = live;
  const { deployment, dataDir, encryptionKey, logger } = options;
  const remote =
    deployment.mode === "managed" && deployment.releaseBackups
      ? managedRemoteBackups({
          config: deployment.releaseBackups,
          instanceId: deployment.instanceId,
          dataDir,
          encryptionKey,
          logger,
        })
      : undefined;
  const backup = stockReleaseBackup({ ...options, owner, remote });
  const database = { transaction: owner.ormTransaction.bind(owner) };
  const transact = transactor(database, options.eventBus, options.beforeCommit);
  const capability = {
    refusal: async () => (await backup.refusal())?.message ?? null,
    readBackup: (identity: BackupIdentity) => backup.read(identity),
    transact,
  };
  if (!(await buildManifestInstalled(database))) return { capability };
  const startup = await prepareSupervisedBuild({
    transact,
    backup,
    image,
    logger: options.logger,
    lost: owner.lost,
    activate: (selection, completed) => activateRequestedRelease(owner, selection, completed),
  });
  return {
    capability,
    ...startup,
    recordFailure: (error) => recordFailedStart(owner, startup.release, error, options.logger),
    async retainBackups(stopped) {
      const signal = AbortSignal.any([owner.lost, stopped]);
      const { logger } = options;
      try {
        signal.throwIfAborted();
        const files = await backup.backupsForRetention();
        if (!files) return;
        const rows = await transact(readReleaseBackupRows);
        await retainReleaseBackups({
          rows,
          backup: files,
          signal,
          requireWriter: async () => {
            await owner.db.executeSql("select 1");
          },
          logger,
        });
      } catch {
        if (!signal.aborted) {
          logger.warn(
            { releaseId: startup.release?.releaseId },
            "Release backup retention could not finish",
          );
        }
      }
    },
  };
}

async function recordFailedStart(
  owner: JobOwner,
  release: JobAdmissionRelease | undefined,
  error: unknown,
  logger: Logger,
) {
  if (!release) return;
  const { failure, failedMigration } = releaseFailureOf(error);
  const identifiers = { releaseId: release.releaseId, buildId: release.approvedBuildId };
  try {
    if (!(await recordReleaseFailure(owner, release, { failure, failedMigration }))) return;
    const { moduleId, journal } = failedMigration ?? {};
    logger.error(
      { ...identifiers, failure, moduleId, journal },
      "Release failed; the next start puts live back",
    );
  } catch {
    logger.warn(identifiers, "Release failure could not be recorded");
  }
}

/** Each module's jobs beside the slots' own, as the start hands them to the runner. */
export function jobHandlersOf(
  modules: readonly { name: string; jobs?: JobHandlers }[],
  slots: SlotServers | undefined,
): (JobHandlers | ModuleJobs)[] {
  return [
    ...modules.flatMap(({ name, jobs }) => (jobs ? [[name, jobs] satisfies ModuleJobs] : [])),
    ...(slots ? [slots.jobs] : []),
  ];
}

/** Mounts live's trusted review surface, when the composition serves sandbox slots. */
export function mountReviewRouter(
  app: { use(router: Router): unknown },
  slots: SlotServers | undefined,
  context: LiveSandboxReviewContext,
) {
  const router = slots?.reviewRouter?.(context);
  if (router) app.use(router);
}

export interface SlotServers {
  jobs: JobHandlers;
  /** Delivered after commit, like the modules' events. */
  events: EventHandlers;
  listen(signal?: AbortSignal): Promise<{ close(): Promise<void> }>;
  /** Live's trusted review surface, served beside the app when live serves sandbox slots. */
  reviewRouter?(context: LiveSandboxReviewContext): Router;
}

export interface RunningServer {
  url: string;
  /** Stops accepting requests, the jobs and the database; safe to call more than once. */
  stop(): Promise<void>;
}

export function stopOnWriterLoss(
  lost: AbortSignal,
  stopped: AbortSignal,
  stop: RunningServer["stop"],
  readiness: Readiness,
  logger: Logger,
) {
  lost.addEventListener(
    "abort",
    () => {
      if (stopped.aborted) return;
      readiness.markFailed();
      void stop().catch(() => logger.error("Shutdown failed after writer session failure"));
    },
    { once: true },
  );
}

const RETRY_MS = 1_000;

type ServerJobs = { stop(): Promise<void>; drain?(): Promise<void> };

/** Stops what startup opened, even when Apollo fails to stop. */
export async function closeServerResources(
  graphql: GraphqlApi,
  database: Database,
  jobs: ServerJobs,
  owner?: Pick<JobOwner, "close">,
): Promise<void> {
  try {
    await graphql.stop();
  } finally {
    await stopStartupResources(database, jobs, owner);
  }
}

/** Records why a release's start failed while the writer is still held, then stops what it opened. */
export async function stopFailedStart(
  error: unknown,
  releaseStartup: SupervisedReleaseStartup | undefined,
  stop: () => Promise<void>,
): Promise<never> {
  await releaseStartup?.recordFailure?.(error);
  await stop();
  throw error;
}

export async function stopStartupResources(
  database: Database,
  jobs: ServerJobs,
  owner?: Pick<JobOwner, "close">,
) {
  try {
    await (jobs.drain?.() ?? jobs.stop());
  } finally {
    try {
      await database.close();
    } finally {
      // A checked-out transaction can outlive an HTTP connection that started it.
      await owner?.close();
    }
  }
}

/**
 * Loads custom fields and starts the jobs, which need the migrated database, retrying until they
 * succeed; ready after both. Custom fields that would lose data stop the start for good: retrying cannot help.
 */
export async function finishStart(
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  steps: () => Promise<void>,
): Promise<void> {
  while (!stopped.aborted) {
    try {
      await steps();
      stopped.throwIfAborted();
      readiness.markStarted();
      return;
    } catch (error) {
      if (stopped.aborted) return;
      readiness.markFailed();
      if (error instanceof CustomFieldDefinitionsRefused) {
        const { moduleId, fieldId } = error;
        logger.error(
          { err: error, moduleId, fieldId },
          "Custom fields refused; not ready, not retrying",
        );
        return;
      }
      logger.error({ err: error }, "Start failed; not ready, retrying");
    }
    await delay(RETRY_MS, undefined, { signal: stopped }).catch(() => {});
  }
}

export function listen(server: Server, port: number, host?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

/** Cancels supervised slot startup and reaps any listener that finishes after loss. */
export async function listenOwnedSlots(
  open: SlotServers["listen"],
  signal: AbortSignal,
  logger: Logger,
) {
  signal.throwIfAborted();
  const canceled = Promise.withResolvers<never>();
  const abort = () => canceled.reject(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const opening = Promise.resolve().then(() => {
    signal.throwIfAborted();
    return open(signal);
  });
  try {
    const listener = await Promise.race([opening, canceled.promise]);
    signal.throwIfAborted();
    return listener;
  } catch (error) {
    if (signal.aborted) {
      void opening
        .then(
          (listener) => listener.close(),
          () => {},
        )
        .catch(() =>
          logger.error("Late sandbox slot listeners failed to close after startup was canceled"),
        );
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
