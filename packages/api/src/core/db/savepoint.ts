import { ormOf, Transaction, type Tx } from "@getbroccoli/sdk/db";

/** Runs `work` in a savepoint of `tx`: an error undoes what it wrote and published, and nothing before it. */
export function inSavepoint<T>(tx: Tx, work: (tx: Tx) => Promise<T>): Promise<T> {
  return ormOf(tx).transaction(async (orm) => {
    const pending = new Transaction(orm, tx.hop);
    try {
      const result = await work(pending);
      for (const { type, payload } of pending.events) tx.publish(type, payload);
      return result;
    } finally {
      pending.end();
    }
  });
}
