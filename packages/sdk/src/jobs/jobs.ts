import type { Tx } from "../db";

/** Every job by name and payload; modules add theirs by declaration merging. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging.
export interface Jobs {}

export type JobName = keyof Jobs;

/** What a module does with its job. */
export interface JobHandler<Name extends JobName> {
  run(payload: Jobs[Name]): Promise<void>;
  /** After the last attempt failed, expired or died with the process. */
  onFailed(payload: Jobs[Name]): Promise<void>;
  /**
   * How long one whole attempt may run before it counts as expired; two minutes by default. A
   * failed or expired attempt runs again, repeating any effect it already had, so `run` must
   * tolerate running twice.
   */
  expireInSeconds?: number;
  /**
   * Also sends the job with `payload` when `cron` comes due in `timeZone`, at most once a minute;
   * a missed occurrence runs once on start.
   */
  schedule?: { cron: string; timeZone: string; payload: Jobs[Name] };
}

export type JobHandlers = { [Name in JobName]?: JobHandler<Name> };

export interface JobQueue {
  /** Queues the job inside `tx`: a rollback drops it, the commit makes it runnable. */
  send<Name extends JobName>(tx: Tx, name: Name, payload: Jobs[Name]): Promise<void>;
}
