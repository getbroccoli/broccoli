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
   * How long one attempt may run before it counts as expired and runs again; longer than its
   * slowest call, so a slow call is never sent twice. Two minutes by default.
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
