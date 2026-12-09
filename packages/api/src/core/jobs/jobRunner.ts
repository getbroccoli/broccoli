import { sql } from "drizzle-orm";
import { type Db, fromDrizzle, PgBoss } from "pg-boss";
import type { Logger } from "@getbroccoli/sdk";
import { ormOf } from "@getbroccoli/sdk/db";
import type { JobHandler, JobHandlers, JobName, JobQueue, Jobs } from "@getbroccoli/sdk/jobs";

/** Runs the modules' jobs in this process; their queue lives in Postgres. */
export interface JobRunner {
  queue: JobQueue;
  /**
   * Creates the queues and starts working them; call after the migrations. Does nothing once
   * stopped. With `work: false` it only creates them, for jobs another process works.
   */
  start(
    handlers: readonly (JobHandlers | ModuleJobs)[],
    options?: { work?: boolean },
  ): Promise<void>;
  /** Waits for a start in progress, lets running jobs finish for a while, then stops. */
  stop(): Promise<void>;
}

/** A module's job registrations, with the id used for their structured outcomes. */
export type ModuleJobs = [moduleId: string, jobs: JobHandlers];

/** The job runner's own connections to the database. */
export const JOB_RUNNER_CONNECTIONS = 2;

export function createJobRunner(
  databaseUrl: string,
  logger: Logger,
  {
    retryDelaySeconds = 5,
    cronMonitorIntervalSeconds = 30,
  }: { retryDelaySeconds?: number; cronMonitorIntervalSeconds?: number } = {},
): JobRunner {
  const boss = new PgBoss({
    connectionString: databaseUrl,
    max: JOB_RUNNER_CONNECTIONS,
    schedule: true,
    cronMonitorIntervalSeconds,
  });
  logJobRunnerErrors(boss, logger);
  let starting: Promise<void> | undefined;
  let stopping: Promise<void> | undefined;

  return {
    queue: jobQueueOf(boss),

    start: (handlers, { work = true } = {}) => {
      if (stopping) {
        return Promise.resolve();
      }
      starting = startWorking(boss, handlers, { retryDelaySeconds, work }, logger);
      return starting;
    },

    stop: () => {
      stopping ??= (async () => {
        if (!starting) {
          return;
        }
        // A failed start still opened the pool, so it is stopped either way.
        await starting.catch(() => {});
        await boss.stop({ graceful: true, timeout: STOP_TIMEOUT_MS });
      })();
      return stopping;
    },
  };
}

/** Three attempts in all. */
const RETRY_LIMIT = 2;
const EXPIRE_IN_SECONDS = 120;
export const STOP_TIMEOUT_MS = 10_000;
const CONCURRENCY = 2;

export type ScheduledJob = { name: JobName } & NonNullable<JobHandler<JobName>["schedule"]>;

export function logJobRunnerErrors(boss: PgBoss, logger: Logger) {
  boss.on("error", (error) =>
    logger.error({ kind: (error as Error | undefined)?.constructor?.name }, "Job runner failed"),
  );
}

export function jobQueueOf(boss: PgBoss, requireAdmission?: () => void): JobQueue {
  return {
    async send(tx, name, payload) {
      requireAdmission?.();
      await boss.send(name, payload, { db: fromDrizzle(ormOf(tx), sql) });
    },
  };
}

async function startWorking(
  boss: PgBoss,
  registrations: readonly (JobHandlers | ModuleJobs)[],
  options: { retryDelaySeconds: number; work: boolean },
  logger: Logger,
): Promise<void> {
  await boss.start();
  await registerJobs(boss, registrations, options, logger);
}

export async function registerJobs(
  boss: PgBoss,
  registrations: readonly (JobHandlers | ModuleJobs)[],
  options: {
    retryDelaySeconds: number;
    work: boolean;
    schedules?: ScheduledJob[];
    runHandler?: RunHandler;
  },
  logger: Logger,
): Promise<void> {
  for (const registration of registrations) {
    const [moduleId, jobs] = Array.isArray(registration) ? registration : [null, registration];
    const jobLogger = moduleId === null ? logger : logger.child({ moduleId });
    for (const [name, handler] of Object.entries(jobs) as [JobName, JobHandler<JobName>][]) {
      await createQueues(boss, name, handler, options.retryDelaySeconds);
      if (!options.work) continue;
      if (handler.schedule) {
        const job = { name, ...handler.schedule };
        if (options.schedules) options.schedules.push(job);
        else await scheduleJob(boss, job);
      }
      await workQueue(boss, name, handler, jobLogger, options.runHandler);
    }
  }
}

/** The job's queue and the queue its terminal failures go to. */
async function createQueues(
  boss: PgBoss,
  name: JobName,
  handler: JobHandler<JobName>,
  retryDelaySeconds: number,
): Promise<void> {
  const failedName = `${name}.failed`;
  await boss.createQueue(failedName);
  await boss.createQueue(name, {
    retryLimit: RETRY_LIMIT,
    retryDelay: retryDelaySeconds,
    retryBackoff: true,
    expireInSeconds: handler.expireInSeconds ?? EXPIRE_IN_SECONDS,
    deadLetter: failedName,
  });
}

export async function scheduleJob(
  boss: PgBoss,
  { name, cron, timeZone, payload }: ScheduledJob,
  db?: Db,
): Promise<void> {
  await boss.schedule(name, cron, payload, { tz: timeZone, missed: "once", ...(db && { db }) });
}

export type RunHandler = (run: () => Promise<void>) => Promise<void>;

async function workQueue(
  boss: PgBoss,
  name: JobName,
  handler: JobHandler<JobName>,
  logger: Logger,
  runHandler: RunHandler = (run) => run(),
): Promise<void> {
  const failedName = `${name}.failed`;
  await boss.work<Jobs[JobName]>(name, { localConcurrency: CONCURRENCY }, async ([job]) => {
    try {
      await runHandler(() => handler.run(job!.data));
    } catch (error) {
      logger.warn(
        {
          jobId: job!.id,
          jobName: name,
          retryCount: job!.retryCount,
          kind: (error as Error | undefined)?.constructor?.name,
        },
        "Job attempt failed",
      );
      throw error;
    }
  });
  await boss.work<Jobs[JobName]>(failedName, async ([job]) => {
    const failedLogger = logger.child({ jobId: job!.id, jobName: failedName });
    failedLogger.warn("Handling terminal job failure");
    try {
      await runHandler(() => handler.onFailed(job!.data));
    } catch (error) {
      failedLogger.error(
        { kind: (error as Error | undefined)?.constructor?.name },
        "Terminal job failure handler failed",
      );
      throw error;
    }
  });
}
