import { AsyncLocalStorage } from "node:async_hooks";
import { type ConstructorOptions, PgBoss } from "pg-boss";
import type { Logger } from "@broccoli/sdk";
import type { JobHandlers, JobQueue } from "@broccoli/sdk/jobs";

import { type JobAdmissionRelease, reconcileReleaseForJobAdmission } from "../sandboxes";
import { acquireJobOwner, type JobOwner } from "./jobOwner";
import {
  jobQueueOf,
  logJobRunnerErrors,
  type ModuleJobs,
  registerJobs,
  type RunHandler,
  type ScheduledJob,
  scheduleJob,
  STOP_TIMEOUT_MS,
} from "./jobRunner";

interface SupervisedJobRunner {
  readonly lost: AbortSignal;
  readonly queue: JobQueue;
  start(
    handlers: readonly (JobHandlers | ModuleJobs)[],
    release?: JobAdmissionRelease,
  ): Promise<void>;
  requireHealthy(): void;
  stop(): Promise<void>;
}

/** The returned start promise is the barrier for callers to publish readiness. */
export async function createSupervisedJobRunner(
  databaseUrl: string,
  logger: Logger,
  options: Pick<ConstructorOptions, "clock" | "cronMonitorIntervalSeconds"> = {},
): Promise<SupervisedJobRunner> {
  const owner = await acquireJobOwner(databaseUrl);
  try {
    const boss = new PgBoss({
      db: owner.db,
      backend: "postgres",
      useListenNotify: false,
      schedule: true,
      cronMonitorIntervalSeconds: 30,
      ...options,
    });
    return supervisedRunner(owner, boss, logger);
  } catch (error) {
    await owner.close().catch(() => {});
    throw error;
  }
}

function supervisedRunner(owner: JobOwner, boss: PgBoss, logger: Logger): SupervisedJobRunner {
  logJobRunnerErrors(boss, logger);
  let starting: Promise<void> | undefined;
  let draining: Promise<void> | undefined;
  let stopping = false;
  let admitted = false;
  const handlersScope = jobHandlerScope(owner.lost);
  const requireOwner = () => {
    owner.lost.throwIfAborted();
    if (stopping) throw new Error("The job runner is stopping.");
  };
  const drain = () =>
    (draining ??= (async () => {
      stopping = true;
      try {
        await boss.stop({ graceful: true, timeout: STOP_TIMEOUT_MS });
      } catch (error) {
        if (!owner.lost.aborted) throw error;
      } finally {
        await owner.close();
      }
    })());
  const stop = async () => {
    // pg-boss closes its processing gate before it drains work already dispatched.
    await Promise.all([drain(), starting?.catch(() => {})]);
  };
  owner.lost.addEventListener(
    "abort",
    () => {
      if (stopping) return;
      logger.error("Job owner session lost");
      void stop().catch(() => logger.error("Supervised job shutdown failed"));
    },
    { once: true },
  );

  const requireAdmission = () => {
    requireOwner();
    if (!admitted) throw new Error("Jobs have not been admitted.");
  };

  return {
    lost: owner.lost,
    queue: jobQueueOf(boss, () => {
      owner.lost.throwIfAborted();
      if (!handlersScope.isRunning()) requireAdmission();
    }),
    requireHealthy() {
      requireAdmission();
      owner.requireHealthy();
    },
    async start(handlers, release) {
      requireOwner();
      if (starting) throw new Error("Supervised job startup already started.");
      const identifiers = release && {
        releaseId: release.releaseId,
        buildId: release.approvedBuildId,
      };
      starting = (async () => {
        await startOwnedJobs({
          owner,
          boss,
          handlers,
          release,
          requireOwner,
          logger,
          runHandler: handlersScope.run,
        });
        requireOwner();
        admitted = true;
      })().catch(async (error) => {
        logger.warn(identifiers ?? {}, "Supervised job admission failed");
        await drain().catch(() => logger.error("Supervised job shutdown failed"));
        throw error;
      });
      return starting;
    },
    stop,
  };
}

function jobHandlerScope(lost: AbortSignal) {
  const active = new AsyncLocalStorage<{ running: boolean }>();
  const run: RunHandler = async (work) => {
    lost.throwIfAborted();
    const handler = { running: true };
    try {
      await active.run(handler, work);
    } finally {
      handler.running = false;
    }
  };
  return { isRunning: () => active.getStore()?.running === true, run };
}

async function startOwnedJobs({
  owner,
  boss,
  handlers,
  release,
  requireOwner,
  logger,
  runHandler,
}: {
  owner: JobOwner;
  boss: PgBoss;
  handlers: readonly (JobHandlers | ModuleJobs)[];
  release: JobAdmissionRelease | undefined;
  requireOwner: () => void;
  logger: Logger;
  runHandler: RunHandler;
}) {
  const schedules: ScheduledJob[] = [];
  await boss.start({ deferred: true });
  await registerJobs(
    boss,
    handlers,
    { retryDelaySeconds: 5, work: true, schedules, runHandler },
    logger,
  );
  requireOwner();
  await owner.transaction(async (tx) => {
    if ((await reconcileReleaseForJobAdmission(tx, release)) === "keep schedules") return;
    for (const schedule of schedules) await scheduleJob(boss, schedule, tx);
  });
  requireOwner();
  await boss.enable();
}
