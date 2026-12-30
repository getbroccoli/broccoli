import { ormOf, sql, type Orm, type Tx, type Transact } from "@getbroccoli/sdk/db";
import { expectBlockedBy, expectLockWaiters } from "./expectBlockedBy";

export { expectBlockedBy, expectLockWaiters };

/**
 * Waits until `answer` settles or waits for `tx` to end, so `tx` can then end either way. The
 * caller awaits `answer` afterwards, and gets its error there.
 */
export async function answeredOrWaitingFor(orm: Orm, tx: Tx, answer: Promise<unknown>) {
  let settled = false;
  const settle = () => {
    settled = true;
  };
  answer.then(settle, settle);
  const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  await expectBlockedBy(orm, rows[0]!.pid, () => settled);
}

/** Holds the first transaction at the chosen lock until Postgres sees the second waiting on it. */
export function lockWait(orm: Orm) {
  const locked = Promise.withResolvers<void>();
  async function hold(tx: Tx) {
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    locked.resolve();
    await expectBlockedBy(orm, rows[0]!.pid);
  }
  return {
    hold,
    beforeCommit(transact: Transact): Transact {
      return (work) =>
        transact(async (tx) => {
          const value = await work(tx);
          await hold(tx);
          return value;
        });
    },
    async during<A, B>(first: Promise<A>, second: () => Promise<B>) {
      await Promise.race([
        locked.promise,
        first.then(() => {
          throw new Error("First transaction finished without holding a lock");
        }),
      ]);
      return Promise.allSettled([first, second()] as const);
    },
  };
}
