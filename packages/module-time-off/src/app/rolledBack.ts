import type { Transact, Tx } from "@getbroccoli/sdk/db";

/** Runs a preview's `work` in a transaction that never commits; returns what it found. */
export async function rolledBack<Result>(
  transact: Transact,
  work: (tx: Tx) => Promise<Result>,
): Promise<Result> {
  try {
    return await transact<never>(async (tx) => {
      throw new RolledBack(await work(tx));
    });
  } catch (error) {
    if (error instanceof RolledBack) {
      return error.result as Result;
    }
    throw error;
  }
}

class RolledBack extends Error {
  constructor(readonly result: unknown) {
    super("Rolled back a preview");
  }
}
