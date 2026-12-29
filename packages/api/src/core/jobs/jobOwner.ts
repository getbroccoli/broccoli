import { NodePgSession, NodePgTransaction } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import type { Db } from "pg-boss";
import { z } from "zod";
import type { OrmTransaction } from "@getbroccoli/sdk/db";

export interface JobOwner {
  readonly lost: AbortSignal;
  readonly db: Db;
  requireHealthy(): void;
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
  ormTransaction<T>(work: (tx: OrmTransaction) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Holds the installation's writer lock on the same client that runs the queue. */
export function acquireJobOwner(databaseUrl: string): Promise<JobOwner>;
export function acquireJobOwner(
  databaseUrl: string,
  options: { unsupportedVersion: "ordinary" },
): Promise<JobOwner | undefined>;
export async function acquireJobOwner(
  databaseUrl: string,
  options?: { unsupportedVersion: "ordinary" },
): Promise<JobOwner | undefined> {
  const client = new pg.Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    query_timeout: 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5_000,
  });
  const owner = new NativeJobOwner(client);
  try {
    await client.connect().catch((error: unknown) => {
      throw new Error(`Job owner connection failed: ${failureReason(error)}.`);
    });
    const result = await owner.db.executeSql(
      `select pg_catalog.pg_try_advisory_lock($1::int, $2::int) as acquired
       where pg_catalog.current_setting('server_version_num')::int / 10000 = 18`,
      [0x42524f, 0x4c4956],
    );
    const reply = z.strictObject({ acquired: z.boolean() }).optional().parse(result.rows[0]);
    if (!reply) {
      if (options?.unsupportedVersion !== "ordinary") {
        throw new Error("Job owner requires PostgreSQL 18.");
      }
      await owner.close();
      return;
    }
    if (!reply.acquired) {
      throw new Error("This installation already has a live writer.");
    }
    owner.watch();
    return owner;
  } catch (error) {
    await owner.close().catch(() => {});
    throw error;
  }
}

const MAX_QUEUED = 128;
const TRANSACTION_TIMEOUT_MS = 30_000;
const OWNER_MAX_SILENCE_MS = 15_000;

type OwnerQuery = (
  statement: string | pg.QueryConfig,
  values?: unknown[],
) => Promise<{ rows: pg.QueryResultRow[]; command?: string }>;

class NativeJobOwner implements JobOwner {
  readonly #loss = new AbortController();
  readonly lost = this.#loss.signal;
  #tail = Promise.resolve();
  readonly #pending = new Set<(error: Error) => void>();
  #lastReply = 0;
  #closed?: Promise<void>;
  #heartbeat?: NodeJS.Timeout;

  readonly db: Db = {
    executeSql: (sql, values) => this.#reserve(() => this.#execute(sql, values)),
    setSessionStatements: async (statements) => {
      for (const statement of statements) await this.db.executeSql(statement);
    },
  };

  constructor(private readonly client: pg.Client) {
    client.on("error", () => this.#lose());
    client.on("end", () => this.#lose());
  }

  transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
    return this.#runTransaction((query) => work({ executeSql: query }));
  }

  ormTransaction<T>(work: (tx: OrmTransaction) => Promise<T>): Promise<T> {
    return this.#runTransaction((query) => {
      const dialect = new PgDialect();
      // Drizzle's transaction queries use only query(). Keep them inside the owner's guard.
      const session = new NodePgSession({ query } as pg.Client, dialect, undefined);
      return work(new NodePgTransaction(dialect, session, undefined));
    });
  }

  #runTransaction<T>(work: (query: OwnerQuery) => Promise<T>): Promise<T> {
    return this.#reserve(async () => {
      const deadline = setTimeout(() => this.#lose(), TRANSACTION_TIMEOUT_MS);
      try {
        return await this.#inTransaction(work);
      } finally {
        clearTimeout(deadline);
      }
    });
  }

  requireHealthy(): void {
    this.#requireAlive();
    if (performance.now() - this.#lastReply > OWNER_MAX_SILENCE_MS) {
      throw new Error("Job owner has not answered recently.");
    }
  }

  close(): Promise<void> {
    this.#signalLoss();
    return (this.#closed ??= this.client.end());
  }

  watch() {
    this.#heartbeat = setInterval(() => {
      if (this.#pending.size > 0 || this.lost.aborted) return;
      void this.db.executeSql("select 1").catch(() => this.#lose());
    }, 5_000).unref();
  }

  #signalLoss() {
    clearInterval(this.#heartbeat);
    if (this.lost.aborted) return;
    const reason = new Error("Job owner session lost.");
    this.#loss.abort(reason);
    for (const refuse of this.#pending) refuse(reason);
  }

  #lose() {
    this.#signalLoss();
    void this.close().catch(() => {});
  }

  async #reserve<T>(work: () => Promise<T>): Promise<T> {
    this.#requireAlive();
    if (this.#pending.size >= MAX_QUEUED) throw new Error("Job owner queue is full.");
    const lost = Promise.withResolvers<never>();
    this.#pending.add(lost.reject);
    const scheduled = this.#tail.then(() => {
      this.#requireAlive();
      return work();
    });
    const result = Promise.race([scheduled, lost.promise]);
    this.#tail = result.then(
      () => {},
      () => {},
    );
    try {
      return await result;
    } finally {
      this.#pending.delete(lost.reject);
    }
  }

  async #execute(sql: string, values?: unknown[]) {
    try {
      const result = await this.#query(sql, values);
      this.#requireState("I");
      return result;
    } catch (error) {
      // A pinned batch can contain BEGIN and fail before reaching its own COMMIT.
      if (!this.lost.aborted) await this.#rollback();
      throw error;
    }
  }

  async #inTransaction<T>(work: (query: OwnerQuery) => Promise<T>) {
    const begin = await this.#query("BEGIN");
    if (begin.command !== "BEGIN") this.#lose();
    this.#requireState("T");
    let open = true;
    const query: OwnerQuery = async (statement, values) => {
      if (!open) throw new Error("Job owner transaction ended.");
      const result = await this.#query(statement, values);
      this.#requireState("T");
      return result;
    };
    let value: T;
    try {
      value = await work(query);
    } catch (error) {
      open = false;
      if (!this.lost.aborted) await this.#rollback();
      throw error;
    }
    open = false;
    await this.#commit();
    return value;
  }

  async #commit() {
    const result = await this.#query("COMMIT").catch(() => this.#lose());
    this.#requireState("I");
    if (result?.command === "ROLLBACK") throw new Error("Job owner transaction not committed.");
    if (result?.command !== "COMMIT") this.#lose();
    this.#requireAlive();
  }

  async #rollback() {
    const result = await this.#query("ROLLBACK").catch(() => this.#lose());
    if (result?.command !== "ROLLBACK") this.#lose();
    this.#requireState("I");
  }

  #requireAlive() {
    if (this.lost.aborted) throw new Error("Job owner session lost.");
  }

  #requireState(state: "I" | "T") {
    if (this.client.getTransactionStatus() !== state) this.#lose();
    this.#requireAlive();
  }

  async #query(statement: string | pg.QueryConfig, values?: unknown[]) {
    this.#requireAlive();
    try {
      const result = await this.client.query<Record<string, unknown>>(statement, values);
      this.#requireAlive();
      this.#lastReply = performance.now();
      if (!Array.isArray(result)) return result;
      const batch = result as pg.QueryResult<Record<string, unknown>>[];
      return { rows: batch.flatMap((part) => part.rows), command: batch.at(-1)?.command };
    } catch (error) {
      if (connectionFailed(error)) this.#lose();
      this.#requireAlive();
      throw error;
    }
  }
}

/** Why the database could not be reached: its error code, or the driver's words when it has none. */
function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  return "code" in error && typeof error.code === "string" ? error.code : error.message;
}

function connectionFailed(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String(error.code) : "";
  return (
    /^(08\w{3}|57P0[12345]|ECONNRESET|EPIPE|ETIMEDOUT)$/.test(code) ||
    /^(?:Query read timeout|Connection terminated|Client has encountered a connection error)/.test(
      error.message,
    )
  );
}
