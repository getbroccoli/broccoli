import { sql } from "drizzle-orm";
import { expect } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

/**
 * Waits until another connection is waiting for a lock the backend `blockingPid` holds, or until
 * `isSettled` says none will.
 */
export async function expectBlockedBy(
  orm: Orm,
  blockingPid: number,
  isSettled = () => false,
): Promise<void> {
  await expect
    .poll(
      async () => {
        if (isSettled()) return true;
        const { rows } = await orm.execute<{ waiting: boolean }>(sql`
          select exists (select from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'
              and ${blockingPid} = any(pg_blocking_pids(pid))) as waiting
        `);
        return rows[0]!.waiting;
      },
      { timeout: LOCK_WAIT_TIMEOUT_MS },
    )
    .toBe(true);
}

/** Waits until `count` connections to this test's database wait for a lock, whichever backend holds it. */
export async function expectLockWaiters(orm: Orm, count: number) {
  await expect
    .poll(async () => {
      const { rows } = await orm.execute<{ waiters: number }>(sql`
        select count(*)::int as waiters from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'
      `);
      return rows[0]!.waiters;
    })
    .toBe(count);
}

/** The waiter may do slow work first, such as unpacking an upload, on a loaded CI host. */
const LOCK_WAIT_TIMEOUT_MS = 10_000;
