import type { Db } from "pg-boss";
import { beforeEach, expect, it, vi } from "vitest";

import { acquireJobOwner } from "./jobOwner";

const databaseUrl = "postgres://example.com/jobs";
const query = vi.fn<(text: string, values?: unknown[]) => Promise<unknown>>();
const connect = vi.fn<() => Promise<void>>();
const end = vi.fn<() => Promise<void>>();

vi.mock("pg", async (importOriginal) => {
  const pg = await importOriginal<typeof import("pg")>();
  const { EventEmitter } = await import("node:events");
  class Client extends EventEmitter {
    status: "I" | "T" | "E" = "I";
    connect = connect;
    end = end;

    getTransactionStatus() {
      return this.status;
    }

    async query(text: string, values?: unknown[]) {
      try {
        const result = await query(text, values);
        const command = text.trim().toUpperCase();
        if (command === "BEGIN") this.status = "T";
        if (command === "ROLLBACK" || command === "COMMIT") this.status = "I";
        return result;
      } catch (error) {
        if (this.status === "T") this.status = "E";
        throw error;
      }
    }
  }
  return { ...pg, Client, default: { ...pg.default, Client } };
});

beforeEach(() => {
  connect.mockReset().mockResolvedValue();
  end.mockReset().mockResolvedValue();
  query.mockReset().mockImplementation((sql) => {
    if (/pg_try_advisory_lock/i.test(sql)) {
      return Promise.resolve({ command: "SELECT", rows: [{ acquired: true }], rowCount: 1 });
    }
    return Promise.resolve({ command: sql.trim().toUpperCase(), rows: [], rowCount: null });
  });
});

it.each([
  {
    failure: Object.assign(new Error("password authentication failed"), { code: "28P01" }),
    reason: "28P01",
  },
  { failure: new Error("timeout expired"), reason: "timeout expired" },
])("says why the database refused the connection: $reason", async ({ failure, reason }) => {
  connect.mockRejectedValueOnce(failure);

  await expect(acquireJobOwner(databaseUrl)).rejects.toThrow(
    `Job owner connection failed: ${reason}.`,
  );
});

it("disconnects and returns no owner when ordinary startup allows an unsupported version", async () => {
  query.mockResolvedValueOnce({ command: "SELECT", rows: [], rowCount: 0 });

  await expect(
    acquireJobOwner(databaseUrl, { unsupportedVersion: "ordinary" }),
  ).resolves.toBeUndefined();
  expect(end).toHaveBeenCalledOnce();
});

it("requires PostgreSQL 18 by default", async () => {
  query.mockResolvedValueOnce({ command: "SELECT", rows: [], rowCount: 0 });

  await expect(acquireJobOwner(databaseUrl)).rejects.toThrow("Job owner requires PostgreSQL 18.");
  expect(end).toHaveBeenCalledOnce();
});

it("refuses another live writer even when ordinary startup is allowed", async () => {
  query.mockResolvedValueOnce({ command: "SELECT", rows: [{ acquired: false }], rowCount: 1 });

  await expect(acquireJobOwner(databaseUrl, { unsupportedVersion: "ordinary" })).rejects.toThrow(
    "This installation already has a live writer.",
  );
  expect(end).toHaveBeenCalledOnce();
});

it("propagates a failed lock query even when ordinary startup is allowed", async () => {
  const failure = new Error("Permission denied");
  query.mockRejectedValueOnce(failure);

  await expect(acquireJobOwner(databaseUrl, { unsupportedVersion: "ordinary" })).rejects.toBe(
    failure,
  );
  expect(end).toHaveBeenCalledOnce();
});

it("takes the live writer lock and preserves native query results", async () => {
  const owner = await acquireJobOwner(databaseUrl);
  try {
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/pg_try_advisory_lock/i),
      [0x42524f, 0x4c4956],
    );
    const update = "update jobs set ready = true where id = $1 returning id";
    query.mockResolvedValueOnce({ command: "UPDATE", rows: [{ id: 7 }], rowCount: 1 });
    await expect(owner.db.executeSql(update, [7])).resolves.toMatchObject({
      rows: [{ id: 7 }],
      rowCount: 1,
    });
    expect(query).toHaveBeenCalledWith(update, [7]);
  } finally {
    await owner.close();
  }
  expect(connect).toHaveBeenCalledTimes(1);
  expect(end).toHaveBeenCalledTimes(1);
});

it("accepts a multi-statement DDL batch with native status results", async () => {
  const owner = await acquireJobOwner(databaseUrl);
  try {
    query.mockResolvedValueOnce([
      { command: "CREATE", rows: [], rowCount: null },
      { command: "ALTER", rows: [], rowCount: null },
    ]);
    await expect(
      owner.db.executeSql("create table jobs(id int); alter table jobs add ready boolean"),
    ).resolves.toMatchObject({ rows: [] });
    await expect(owner.db.executeSql("select 1")).resolves.toMatchObject({ rows: [] });
    expect(owner.lost.aborted).toBe(false);
  } finally {
    await owner.close();
  }
});

it.each(["57P01", "08006"])(
  "closes queued and future work on %s before an end event",
  async (code) => {
    const owner = await acquireJobOwner(databaseUrl);
    const started = Promise.withResolvers<void>();
    const response = Promise.withResolvers<never>();
    try {
      query.mockImplementationOnce(() => {
        started.resolve();
        return response.promise;
      });
      const first = owner.db.executeSql("select 1");
      await started.promise;
      const queued = owner.db.executeSql("select 2");
      const refused = Promise.all(
        [first, queued].map((p) => expect(p).rejects.toThrow(/owner.*lost/i)),
      );
      response.reject(Object.assign(new Error("Connection ended"), { code }));
      await refused;
      expect(owner.lost.aborted).toBe(true);
      await expect(owner.db.executeSql("select 3")).rejects.toThrow(/owner.*lost/i);
      const work = vi.fn(() => Promise.resolve(1));
      await expect(owner.transaction(work)).rejects.toThrow(/owner.*lost/i);
      expect(work).not.toHaveBeenCalled();
      expect(query.mock.calls.map(([sql]) => sql)).not.toContain("select 2");
      expect(query.mock.calls.map(([sql]) => sql)).not.toContain("select 3");
    } finally {
      await owner.close();
    }
    expect(connect).toHaveBeenCalledTimes(1);
  },
);

it("keeps an outside query out of the transaction until COMMIT finishes", async () => {
  const owner = await acquireJobOwner(databaseUrl);
  const working = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const committed = Promise.withResolvers<void>();
  let inTransaction = false;
  query.mockImplementation(async (sql) => {
    const command = sql.trim().toUpperCase();
    if (command === "BEGIN") inTransaction = true;
    if (command === "COMMIT") {
      await committed.promise;
      inTransaction = false;
    }
    return { command, rows: [{ inTransaction }], rowCount: 1 };
  });
  try {
    const transaction = owner.transaction(async (db) => {
      working.resolve();
      await finish.promise;
      return db.executeSql("select 'inside'");
    });
    await working.promise;
    const outside = owner.db.executeSql("select 'outside'");
    finish.resolve();
    // Let pending calls dispatch while the driver's COMMIT acknowledgement is withheld.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(query.mock.calls.map(([sql]) => sql)).not.toContain("select 'outside'");
    committed.resolve();
    await expect(transaction).resolves.toMatchObject({ rows: [{ inTransaction: true }] });
    await expect(outside).resolves.toMatchObject({ rows: [{ inTransaction: false }] });
  } finally {
    finish.resolve();
    committed.resolve();
    await owner.close();
  }
});

it("reports a COMMIT tagged ROLLBACK as uncommitted", async () => {
  const owner = await acquireJobOwner(databaseUrl);
  try {
    await expect(
      owner.transaction(() => {
        query.mockResolvedValueOnce({ command: "ROLLBACK", rows: [], rowCount: null });
        return Promise.resolve(42);
      }),
    ).rejects.toThrow(/not committed/i);
  } finally {
    await owner.close();
  }
});

it.each(["missing acknowledgement", "unknown tag"])(
  "reports a COMMIT with %s as owner loss",
  async (failure) => {
    const owner = await acquireJobOwner(databaseUrl);
    try {
      await expect(
        owner.transaction(() => {
          if (failure === "missing acknowledgement") {
            query.mockRejectedValueOnce(
              Object.assign(new Error("Connection ended"), { code: "08006" }),
            );
          } else {
            query.mockResolvedValueOnce({ command: "", rows: [], rowCount: null });
          }
          return Promise.resolve(42);
        }),
      ).rejects.toThrow(/owner.*lost/i);
      expect(owner.lost.aborted).toBe(true);
      await expect(owner.db.executeSql("select 1")).rejects.toThrow(/owner.*lost/i);
    } finally {
      await owner.close();
    }
  },
);

it("rejects the active and queued reservations when a transaction waits on its own owner for 30 seconds", async () => {
  vi.useFakeTimers();
  const owner = await acquireJobOwner(databaseUrl);
  const entered = Promise.withResolvers<void>();
  const activeRejected = vi.fn();
  const queuedRejected = vi.fn();
  try {
    const active = owner
      .transaction(() => {
        entered.resolve();
        return owner.db.executeSql("select 'nested'");
      })
      .catch(activeRejected);
    await entered.promise;
    const queued = owner.db.executeSql("select 'outside'").catch(queuedRejected);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(owner.lost.aborted).toBe(true);
    expect(activeRejected).toHaveBeenCalledOnce();
    expect(queuedRejected).toHaveBeenCalledOnce();
    await Promise.all([active, queued]);
    expect(query.mock.calls.map(([text]) => text)).not.toContain("select 'outside'");
  } finally {
    vi.useRealTimers();
    await owner.close();
  }
});

it("refuses a retained transaction adapter before acknowledging rollback", async () => {
  const owner = await acquireJobOwner(databaseUrl);
  const retained = Promise.withResolvers<Db>();
  const rollingBack = Promise.withResolvers<void>();
  const acknowledgement = Promise.withResolvers<void>();
  const failure = new Error("Transaction callback failed");
  const transaction = owner
    .transaction((db) => {
      retained.resolve(db);
      query.mockImplementationOnce(async () => {
        rollingBack.resolve();
        await acknowledgement.promise;
        return { command: "ROLLBACK", rows: [], rowCount: null };
      });
      throw failure;
    })
    .catch((error: unknown) => error);
  try {
    await rollingBack.promise;
    const db = await retained.promise;
    await expect(db.executeSql("select 'late'")).rejects.toThrow(/transaction ended/i);
    expect(query.mock.calls.map(([text]) => text)).not.toContain("select 'late'");
    acknowledgement.resolve();
    expect(await transaction).toBe(failure);
  } finally {
    acknowledgement.resolve();
    await transaction;
    await owner.close();
  }
});
