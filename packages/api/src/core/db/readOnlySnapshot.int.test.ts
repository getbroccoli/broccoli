import { sql } from "drizzle-orm";
import { expect, expectBlockedBy, test } from "#test/support";
import { createLogger } from "../logger";
import { connectDatabase, readOnlySnapshot } from ".";

test("aborting a blocked snapshot discards its connection and frees the only pool slot", async ({
  databaseUrl,
  orm,
}) => {
  const source = connectDatabase(databaseUrl, createLogger("silent"), { maxConnections: 1 });
  const cancel = new AbortController();
  try {
    await orm.transaction(async (holder) => {
      const {
        rows: [blocker],
      } = await holder.execute<{ pid: number }>(sql`
        select pg_backend_pid() as pid, pg_advisory_xact_lock(pg_backend_pid())`);
      let readerPid: number | undefined;
      let outcome: "waiting" | "resolved" | "rejected" = "waiting";
      const pending = readOnlySnapshot(source.orm, cancel.signal, async (tx) => {
        const {
          rows: [reader],
        } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        readerPid = reader!.pid;
        await tx.execute(sql`select pg_advisory_xact_lock(${blocker!.pid}::bigint)`);
      }).then(
        () => {
          outcome = "resolved";
        },
        () => {
          outcome = "rejected";
        },
      );

      await expectBlockedBy(orm, blocker!.pid);
      cancel.abort();
      // Keep the lock held until both the cancelled caller and the replacement connection answer.
      await expect.poll(() => outcome).toBe("rejected");
      await pending;
      const {
        rows: [next],
      } = await source.orm.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      expect(readerPid).toBeTypeOf("number");
      expect(next!.pid).not.toBe(readerPid);
    });
  } finally {
    cancel.abort();
    await source.close();
  }
});
