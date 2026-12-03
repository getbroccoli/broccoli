import { randomUUID } from "node:crypto";

import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type { DomainEvents, EventType, PublishedEvent } from "../events";

/** Drizzle on the shared connection pool; `transaction()` runs a unit of work. */
export type Orm = NodePgDatabase;

export type OrmTransaction = Parameters<Parameters<Orm["transaction"]>[0]>[0];

/**
 * One open transaction, passed from a use case to every operation that must join
 * it. Only database adapters reach the ORM behind it, through `ormOf`.
 */
export interface Tx {
  /** Queues an event: handed to before-commit handlers inside the transaction, dispatched after it commits. */
  publish<Type extends EventType>(type: Type, payload: DomainEvents[Type]): void;
  /** How many after-commit jobs led to this transaction: 0 for a change nobody's job made. */
  readonly hop: number;
}

/** Runs work in one transaction, as the API's `transactor` describes; `hop` becomes its `tx.hop`. */
export type Transact = <T>(work: (tx: Tx) => Promise<T>, options?: { hop?: number }) => Promise<T>;

/** Reacts to a transaction's events inside it, before it commits; an error rolls it back. */
export type BeforeCommitHandler = (tx: Tx, events: readonly PublishedEvent[]) => Promise<void>;

/** The ORM to query: the pool, or the open transaction behind `db`. */
export function ormOf(db: Orm | Tx): Orm | OrmTransaction {
  return db instanceof Transaction ? db.orm : (db as Orm);
}

/** The `Tx` the API's `transactor` opens around a Drizzle transaction, collecting its events. */
export class Transaction implements Tx {
  readonly events: PublishedEvent[] = [];
  readonly hop: number;
  #orm: OrmTransaction | undefined;

  constructor(orm: OrmTransaction, hop: number) {
    this.#orm = orm;
    this.hop = hop;
  }

  get orm(): OrmTransaction {
    if (!this.#orm) {
      throw new Error("The transaction has ended");
    }
    return this.#orm;
  }

  publish<Type extends EventType>(type: Type, payload: DomainEvents[Type]): void {
    // Reading `orm` checks the transaction is still open.
    void this.orm;
    // TypeScript cannot tie a generic `type` to its payload in the union, hence the cast.
    this.events.push({ id: randomUUID(), type, payload } as PublishedEvent);
  }

  end(): void {
    this.#orm = undefined;
  }
}
