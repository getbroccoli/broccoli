import { AsyncLocalStorage } from "node:async_hooks";
import { type ConstructorOptions, type Db, PgBoss } from "pg-boss";
import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";
import type { JobHandlers, JobQueue } from "@getbroccoli/sdk/jobs";

import { type JobAdmissionRelease, reconcileReleaseForJobAdmission } from "../sandboxes";
import type { JobOwner } from "./jobOwner";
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
  /** Stops processing while the server retains the writer through its database drain. */
  drain(): Promise<void>;
  stop(): Promise<void>;
}

/** Startup waits for initial processing passes. Dispatched handlers can finish independently. */
export async function createSupervisedJobRunner(
  owner: JobOwner,
  logger: Logger,
  options: Pick<ConstructorOptions, "clock" | "cronMonitorIntervalSeconds"> = {},
): Promise<SupervisedJobRunner> {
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
  let stopped: Promise<void> | undefined;
  let stopping = false;
  let admitted = false;
  const handlersScope = jobHandlerScope(owner.lost);
  const requireOwner = () => {
    owner.lost.throwIfAborted();
    if (stopping) throw new Error("The job runner is stopping.");
  };
  const stopBoss = () =>
    (draining ??= (async () => {
      stopping = true;
      try {
        await boss.stop({ graceful: true, timeout: STOP_TIMEOUT_MS });
      } catch (error) {
        if (!owner.lost.aborted) throw error;
      }
    })());
  // Close the processing gate before waiting for startup and admitted work.
  const drain = () => stopBoss().finally(() => starting?.catch(() => {}));
  owner.lost.addEventListener(
    "abort",
    () => {
      if (stopping) return;
      logger.error("The PostgreSQL writer session became unusable");
      void drain().catch(() => logger.error("Supervised job shutdown failed"));
    },
    { once: true },
  );

  const requireAdmission = () => {
    requireOwner();
    if (!admitted) throw new Error("Jobs have not been admitted.");
  };

  const queue = jobQueueOf(boss, () => {
    owner.lost.throwIfAborted();
    if (!handlersScope.isRunning()) requireAdmission();
  });

  return {
    lost: owner.lost,
    queue: {
      async send(tx, name, payload) {
        await queue.send(tx, name, payload);
        owner.lost.throwIfAborted();
      },
    },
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
      let stage = "register jobs";
      starting = (async () => {
        const schedules: ScheduledJob[] = [];
        await boss.start({ deferred: true });
        await registerJobs(
          boss,
          handlers,
          { retryDelaySeconds: 5, work: true, schedules, runHandler: handlersScope.run },
          logger,
        );
        requireOwner();
        stage = "confirm release and schedules";
        await owner.transaction(async (tx) => {
          const mode = await reconcileReleaseForJobAdmission(tx, release);
          const pending =
            mode === "keep schedules" ? await missingSchedules(tx, schedules) : schedules;
          for (const schedule of pending) await scheduleJob(boss, schedule, tx);
        });
        stage = "start initial processing";
        requireOwner();
        await boss.enable();
        requireOwner();
        admitted = true;
        logger.info(identifiers ?? {}, "Supervised jobs admitted");
      })().catch(async (error) => {
        logger.warn({ ...identifiers, stage }, "Supervised job admission failed");
        await stopBoss().catch(() => logger.error("Supervised job shutdown failed"));
        throw error;
      });
      return starting;
    },
    drain,
    stop: () => (stopped ??= drain().finally(() => owner.close())),
  };
}

const scheduleNames = z.array(z.object({ name: z.string() }));

async function missingSchedules(tx: Db, schedules: readonly ScheduledJob[]) {
  if (schedules.length === 0) return schedules;
  const { rows } = await tx.executeSql(
    "select name from pgboss.schedule where key = '' and name = any($1::text[])",
    [schedules.map(({ name }) => name)],
  );
  const existing = new Set(scheduleNames.parse(rows).map(({ name }) => name));
  return schedules.filter(({ name }) => !existing.has(name));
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
