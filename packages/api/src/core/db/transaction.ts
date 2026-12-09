import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { invalidInput } from "@getbroccoli/sdk";
import { type Orm, type Transact, Transaction, type Tx } from "@getbroccoli/sdk/db";

import type { EventBus } from "../events";
import { type BeforeCommitBus, createBeforeCommitBus } from "./beforeCommitBus";

/** Binds `runInTransaction` to the database and the event buses, once at startup. */
export function transactor(
  database: Pick<Orm, "transaction">,
  eventBus: EventBus,
  beforeCommit: BeforeCommitBus = createBeforeCommitBus(),
): Transact {
  return (work, { hop = 0 } = {}) =>
    runInTransaction(database, { eventBus, beforeCommit, hop }, work);
}

/** How many rounds of events before a commit may publish more: a loop of reactions beyond it is a bug. */
export const MAX_BEFORE_COMMIT_ROUNDS = 10;

/**
 * Runs `work` in one transaction. Before the commit, hands the events published on it to the
 * before-commit handlers, round after round while they publish more; after the commit, dispatches
 * them all. A rollback drops them. Inner operations join `tx`; there is no nesting.
 */
async function runInTransaction<T>(
  database: Pick<Orm, "transaction">,
  {
    eventBus,
    beforeCommit,
    hop,
  }: { eventBus: EventBus; beforeCommit: BeforeCommitBus; hop: number },
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  let transaction: Transaction | undefined;
  let result: T;
  try {
    result = await database.transaction(async (ormTransaction) => {
      transaction = new Transaction(ormTransaction, hop);
      const value = await work(transaction);
      await handBeforeCommit(transaction, beforeCommit);
      return value;
    });
  } catch (error) {
    // Text Postgres cannot store, such as a NUL in a name, is input the caller must change.
    throw isUnstorableText(error) ? invalidInput([]) : error;
  } finally {
    // Ended before dispatch, so a handler cannot write through the released connection.
    transaction?.end();
  }
  await eventBus.dispatch(transaction!.events);
  return result;
}

/** Hands each round's new events to the before-commit handlers until a round publishes none. */
async function handBeforeCommit(transaction: Transaction, beforeCommit: BeforeCommitBus) {
  let handed = 0;
  for (let round = 0; handed < transaction.events.length; round += 1) {
    if (round === MAX_BEFORE_COMMIT_ROUNDS) {
      const types = [...new Set(transaction.events.slice(handed).map(({ type }) => type))];
      throw new Error(
        `Events kept publishing more events before the commit after ${MAX_BEFORE_COMMIT_ROUNDS} rounds. The last round published ${types.join(", ")}.`,
      );
    }
    const events = transaction.events.slice(handed);
    handed = transaction.events.length;
    await beforeCommit.deliver(transaction, events);
  }
}

// A NUL in text (22021) or in JSON (22P05): Postgres stores neither.
const UNSTORABLE_CHARACTER = new Set(["22021", "22P05"]);

/** True when `error` (a node-postgres error, possibly wrapped by Drizzle) is text Postgres cannot store. */
function isUnstorableText(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof DatabaseError && UNSTORABLE_CHARACTER.has(cause.code ?? "");
}
