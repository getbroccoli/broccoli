import { and, eq, inArray, lt, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { alias, type PgColumn, QueryBuilder } from "drizzle-orm/pg-core";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { employments } from "./employmentsTable";

/** Employments stored in Postgres, through the pool or inside a transaction. */
export interface EmploymentRepository {
  /** Opens an open-ended employment, without a manager, for each new employee. */
  insertOpen(
    newEmployments: readonly { employeeId: string; startDate: CalendarDate | null }[],
  ): Promise<void>;
  /** Each employee's start date: the start of their first employment, an unknown one counting first. */
  findStartDates(employeeIds: readonly string[]): Promise<Map<string, CalendarDate | null>>;
  /** The employees whose first employment starts from `from` to `until`, both included, with that date. */
  findStartingBetween(
    from: CalendarDate,
    until: CalendarDate,
    employeeIds?: readonly string[],
  ): Promise<Map<string, CalendarDate>>;
  /** Each employee's employments, oldest first, by employee id. */
  findPeriods(
    employeeIds: readonly string[],
  ): Promise<Map<string, { startDate: CalendarDate | null; endDate: CalendarDate | null }[]>>;
  /** Moves the start of the employee's first employment. */
  setStartDate(employeeId: string, startDate: CalendarDate | null): Promise<void>;
  /** Moves the end of the employee's latest employment; null leaves it open. */
  setEndDate(employeeId: string, endDate: CalendarDate | null): Promise<void>;
  /**
   * Serializes employee and employment writes until the transaction ends, preventing reporting loops.
   * Take it before employee row locks so edits, manager changes and resets cannot deadlock.
   */
  lockForWrites(): Promise<void>;
  /** Holds back employee and employment writes, deletes among them, but not other readers. */
  lockForReads(): Promise<void>;
  /** The direct manager of each employee's employment held on `date`; those without one are left out. */
  findManagerIds(employeeIds: readonly string[], date: CalendarDate): Promise<Map<string, string>>;
  findManagersWithReports(employeeIds: string[], date: CalendarDate): Promise<Set<string>>;
  /**
   * Everyone above each employee in reporting lines active on `date`: their manager first, that
   * one's, and so on, in one query; employees without a manager are left out.
   */
  findManagersAbove(
    employeeIds: readonly string[],
    date: CalendarDate,
  ): Promise<Map<string, string[]>>;
  /**
   * Everyone below the manager in reporting lines active on `date`, in one query, with their
   * depth: 1 for a direct report, 2 for theirs, and so on.
   */
  findReportsBelow(managerId: string, date: CalendarDate): Promise<{ id: string; depth: number }[]>;
  /**
   * Sets each employee's manager, by employee id, on the employment held on `date`, in one
   * statement; throws when one holds none.
   */
  setManagers(managerIds: ReadonlyMap<string, string | null>, date: CalendarDate): Promise<void>;
  /** Removes `managerId` as manager from every employment naming them; returns whose they were. */
  clearManager(managerId: string): Promise<string[]>;
}

export function employmentRepository(db: Orm | Tx): EmploymentRepository {
  const orm = () => ormOf(db);

  return {
    insertOpen: async (newEmployments) => {
      if (newEmployments.length > 0) {
        await orm()
          .insert(employments)
          .values([...newEmployments]);
      }
    },

    findStartDates: async (employeeIds) => {
      const rows = await orm()
        .selectDistinctOn([employments.employeeId], {
          employeeId: employments.employeeId,
          startDate: employments.startDate,
        })
        .from(employments)
        // One array parameter: an import passes more ids than Postgres's 65,535 parameters.
        .where(sql`${employments.employeeId} = any(${sql.param([...employeeIds])}::uuid[])`)
        .orderBy(employments.employeeId, sql`${employments.startDate} nulls first`);
      return new Map(rows.map(({ employeeId, startDate }) => [employeeId, startDate]));
    },

    findStartingBetween: async (from, until, employeeIds) => {
      const firstStart = sql<CalendarDate>`min(${employments.startDate})`;
      const rows = await orm()
        .select({ employeeId: employments.employeeId, startDate: firstStart })
        .from(employments)
        .where(employeeIds && anyOf(employments.employeeId, employeeIds))
        .groupBy(employments.employeeId)
        .having(sql`${firstStart} between ${from} and ${until}`);
      return new Map(rows.map(({ employeeId, startDate }) => [employeeId, startDate]));
    },

    findPeriods: async (employeeIds) => {
      const rows = await orm()
        .select({
          employeeId: employments.employeeId,
          startDate: employments.startDate,
          endDate: employments.endDate,
        })
        .from(employments)
        .where(sql`${employments.employeeId} = any(${sql.param([...employeeIds])}::uuid[])`)
        .orderBy(employments.employeeId, sql`${employments.startDate} nulls first`);
      return Map.groupBy(rows, ({ employeeId }) => employeeId);
    },

    setStartDate: async (employeeId, startDate) => {
      await orm()
        .update(employments)
        .set({ startDate })
        .where(eq(employments.id, firstEmploymentOf(employeeId)));
    },

    setEndDate: async (employeeId, endDate) => {
      const latestEmployment = new QueryBuilder()
        .select({ id: employments.id })
        .from(employments)
        .where(eq(employments.employeeId, employeeId))
        .orderBy(sql`${employments.startDate} desc nulls last`)
        .limit(1);
      await orm()
        .update(employments)
        .set({ endDate })
        .where(eq(employments.id, latestEmployment));
    },

    lockForWrites: async () => {
      await orm().execute(sql`lock table ${employments} in share row exclusive mode`);
    },

    lockForReads: async () => {
      await orm().execute(sql`lock table ${employments} in share mode`);
    },

    findManagerIds: async (employeeIds, date) => {
      const rows = await orm()
        .select({ employeeId: employments.employeeId, managerId: employments.directManagerId })
        .from(employments)
        .where(
          sql`${employments.employeeId} = any(${sql.param([...employeeIds])}::uuid[])
            and ${employments.directManagerId} is not null and ${employmentHeldOn(date)}`,
        );
      return new Map(rows.map(({ employeeId, managerId }) => [employeeId, managerId!]));
    },
    async findManagersWithReports(employeeIds, date) {
      if (employeeIds.length === 0) return new Set();
      const rows = await orm()
        .selectDistinct({ id: employments.directManagerId })
        .from(employments)
        .where(and(inArray(employments.directManagerId, employeeIds), employmentHeldOn(date)));
      return new Set(rows.flatMap(({ id }) => (id === null ? [] : [id])));
    },

    findManagersAbove: async (employeeIds, date) => {
      // `cycle` stops a line at a manager already found in it, so a loop in stored data still ends.
      const rows = await orm().execute<{ start: string; id: string }>(sql`
        with recursive above(start, id, depth) as (
          select ${employments.employeeId}, ${employments.directManagerId}, 1 from ${employments}
          where ${employments.employeeId} = any(${sql.param([...employeeIds])}::uuid[])
            and ${employmentHeldOn(date)}
          union all
          select above.start, e.direct_manager_id, above.depth + 1 from ${employments} e
          join above on e.employee_id = above.id
          where ${employmentHeldOn(date, sql`e`)}
        ) cycle id set is_loop using path
        select start, id from above where id is not null and not is_loop order by start, depth`);
      const above = new Map<string, string[]>();
      for (const { start, id } of rows.rows) {
        above.set(start, [...(above.get(start) ?? []), id]);
      }
      return above;
    },

    findReportsBelow: async (managerId, date) => {
      // `cycle` stops a line at a report already found in it, so a loop in stored data still ends.
      const rows = await orm().execute<{ id: string; depth: number }>(sql`
        with recursive below(id, depth) as (
          select ${employments.employeeId}, 1 from ${employments}
          where ${employments.directManagerId} = ${managerId} and ${employmentHeldOn(date)}
          union all
          select e.employee_id, below.depth + 1 from ${employments} e
          join below on e.direct_manager_id = below.id
          where ${employmentHeldOn(date, sql`e`)}
        ) cycle id set is_loop using path
        select id, min(depth)::int as depth from below where not is_loop group by id`);
      return rows.rows;
    },

    setManagers: async (managerIds, date) => {
      if (managerIds.size === 0) {
        return;
      }
      const updated = await orm()
        .update(employments)
        .set({ directManagerId: sql`changed.manager_id` })
        // Two array parameters: an import passes more pairs than Postgres's 65,535 parameters.
        .from(
          sql`unnest(${sql.param([...managerIds.keys()])}::uuid[], ${sql.param([...managerIds.values()])}::uuid[]) as changed (employee_id, manager_id)`,
        )
        .where(sql`${employments.employeeId} = changed.employee_id and ${employmentHeldOn(date)}`)
        .returning({ employeeId: employments.employeeId });
      if (updated.length !== managerIds.size) {
        throw new Error(
          `An employee among ${managerIds.size} has no employment`,
        );
      }
    },

    clearManager: async (managerId) => {
      const rows = await orm()
        .update(employments)
        .set({ directManagerId: null })
        .where(eq(employments.directManagerId, managerId))
        .returning({ employeeId: employments.employeeId });
      return [...new Set(rows.map(({ employeeId }) => employeeId))];
    },
  };
}

/** A query for the id, or `column`, of the employee's first employment, an unknown start counting first. */
export function firstEmploymentOf(
  employeeId: string | SQLWrapper,
  column: PgColumn = employments.id,
) {
  return new QueryBuilder()
    .select({ value: column })
    .from(employments)
    .where(eq(employments.employeeId, employeeId))
    .orderBy(sql`${employments.startDate} nulls first`)
    .limit(1);
}

/**
 * Whether `employment` is the one its person holds on `date`: the one active then, before it
 * starts their next one, or after they left their last one, so a leaver keeps their reporting line.
 */
export function employmentHeldOn(date: CalendarDate, employment: SQL = sql`${employments}`) {
  const held = alias(employments, "held");
  const heldEmployment = new QueryBuilder()
    .select({ id: held.id })
    .from(held)
    .where(sql`${held.employeeId} = ${employment}.employee_id`)
    .orderBy(
      sql`case when ${lt(held.endDate, date)} then ${held.endDate} end desc nulls first`,
      sql`${held.startDate} nulls first`,
    )
    .limit(1);
  return sql`${employment}.id = ${heldEmployment}`;
}
