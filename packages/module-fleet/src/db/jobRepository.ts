import { and, anyOf, between, eq, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { CalendarDate } from "@broccoli/sdk/dates";
import { inRecordScope, type RecordScope } from "@broccoli/sdk/security";

import { fleetJobs } from "./fleetJobsTable";

/** Reads, adds and reassigns jobs, and deletes them all when the workspace resets. */
export interface JobRepository {
  /** The jobs among these ids, only those `scope` reaches when given. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Job[]>;
  /**
   * The jobs among these ids, locked until the transaction ends; only those `scope` reaches when
   * given, as each job is once its lock is free, so a change committed meanwhile counts.
   */
  lockByIds(ids: readonly string[], scope?: RecordScope): Promise<Job[]>;
  insertJob(job: Omit<NewJob, "id">): Promise<Job>;
  setDriver(id: string, driverId: string | null): Promise<void>;
  setStatus(id: string, status: Job["status"]): Promise<void>;
  deleteAll(): Promise<void>;
  /** Each job among `ids`, or every job, whose date falls between these days, inclusive: id → date; held until `tx` ends when `ids` are given. */
  findDatesBetween(
    from: CalendarDate,
    until: CalendarDate,
    ids?: readonly string[],
  ): Promise<Map<string, CalendarDate>>;
}

export type Job = typeof fleetJobs.$inferSelect;
type NewJob = typeof fleetJobs.$inferInsert;

export function jobRepository(db: Orm | Tx): JobRepository {
  return {
    findByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(fleetJobs)
        .where(and(anyOf(fleetJobs.id, ids), scope && inRecordScope(scope, fleetJobs.driverId))),
    lockByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(fleetJobs)
        .where(and(anyOf(fleetJobs.id, ids), scope && inRecordScope(scope, fleetJobs.driverId)))
        .for("update"),
    insertJob: async (job) => {
      const [inserted] = await ormOf(db).insert(fleetJobs).values(job).returning();
      return inserted!;
    },
    setDriver: async (id, driverId) => {
      await ormOf(db).update(fleetJobs).set({ driverId }).where(eq(fleetJobs.id, id));
    },
    setStatus: async (id, status) => {
      await ormOf(db).update(fleetJobs).set({ status }).where(eq(fleetJobs.id, id));
    },
    findDatesBetween: async (from, until, ids) => {
      const query = ormOf(db)
        .select({ id: fleetJobs.id, date: fleetJobs.date })
        .from(fleetJobs)
        .where(and(between(fleetJobs.date, from, until), ids && anyOf(fleetJobs.id, ids)));
      const rows = await (ids ? query.for("share") : query);
      return new Map(rows.map(({ id, date }) => [id, date as CalendarDate]));
    },
    deleteAll: async () => {
      await ormOf(db).delete(fleetJobs);
    },
  };
}
