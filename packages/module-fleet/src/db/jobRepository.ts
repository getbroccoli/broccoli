import { and, anyOf, between, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { CalendarDate } from "@broccoli/sdk/dates";
import { inRecordScope, type RecordScope } from "@broccoli/sdk/security";

import { fleetJobs } from "./fleetJobsTable";

/** Reads jobs, and deletes them all when the workspace resets; the fleet has no other writes yet. */
export interface JobRepository {
  /** The jobs among these ids, only those `scope` reaches when given. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Job[]>;
  deleteAll(): Promise<void>;
  /** Each job among `ids`, or every job, whose date falls between these days, inclusive: id → date; held until `tx` ends when `ids` are given. */
  findDatesBetween(
    from: CalendarDate,
    until: CalendarDate,
    ids?: readonly string[],
  ): Promise<Map<string, CalendarDate>>;
}

export type Job = typeof fleetJobs.$inferSelect;

export function jobRepository(db: Orm | Tx): JobRepository {
  return {
    findByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(fleetJobs)
        .where(and(anyOf(fleetJobs.id, ids), scope && inRecordScope(scope, fleetJobs.driverId))),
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
