import { sql, type Orm } from "@getbroccoli/sdk/db";
import pg from "pg";

import {
  createBrowser,
  expect,
  holdStartupTable,
  type RunningServer,
  sessionCookieOf,
  startTestBroccoliServer,
  test,
  TEST_OWNER,
  waitForStartup,
} from "#test/support";

test("keeps the live writer until a disconnected HTTP request's application transaction commits", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await seed.owner(TEST_OWNER);
  let pool!: pg.Pool;
  const live = await startTestBroccoliServer(databaseUrl, {
    supervisedJobs: {},
    slots(core) {
      if (!("$client" in core.orm) || !(core.orm.$client instanceof pg.Pool)) {
        throw new Error("Missing application pool");
      }
      pool = core.orm.$client;
      return {
        jobs: {},
        events: {},
        listen: () => Promise.resolve({ close: () => Promise.resolve() }),
      };
    },
  });
  const ready = { httpStatus: 200, status: "ready" };
  try {
    expect(await waitForStartup(live)).toEqual(ready);
    const writer = await writerPid(orm);
    const signIn = await createBrowser(live.url).post("/api/auth/sign-in/email", TEST_OWNER);
    expect(signIn.status).toBe(200);
    const cookie = sessionCookieOf(signIn);
    if (!cookie) throw new Error("Missing owner session");
    const lock = await holdStartupTable(databaseUrl, "locations");
    const abort = new AbortController();
    const request = fetch(new URL("/api/graphql", live.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: live.url, cookie },
      body: JSON.stringify({
        query:
          'mutation { employees { createLocation(input: {name: "Leeds"}) { location { id } } } }',
      }),
      signal: abort.signal,
    });
    let competing: Promise<RunningServer> | undefined;
    try {
      const backend = await Promise.race([
        lock.waitingPid(),
        request.then((response) => {
          throw new Error(
            `Mutation returned HTTP ${response.status} before reaching its table lock`,
          );
        }),
      ]);
      abort.abort();
      await expect(request).rejects.toMatchObject({ name: "AbortError" });
      const stopping = live.stop();
      await Promise.race([
        expect.poll(() => pool.ending, { timeout: 10_000 }).toBe(true),
        stopping.then(() => {
          throw new Error("Shutdown completed with the transaction still open");
        }),
      ]);
      expect(pool.ended).toBe(false);
      expect(await lock.waitingPid()).toBe(backend);

      competing = startTestBroccoliServer(databaseUrl, { supervisedJobs: {} });
      let outcome: unknown;
      void competing.then(
        () => {
          outcome = "started";
        },
        (error: unknown) => {
          outcome = error;
        },
      );
      await expect.poll(() => outcome, { timeout: 10_000 }).toBeDefined();
      expect(outcome).toMatchObject({ message: "This installation already has a live writer." });
      expect(await writerPid(orm)).toBe(writer);
      await lock.release();
      await stopping;
      expect(pool.ended).toBe(true);
      expect((await orm.execute(sql`select name from locations where name='Leeds'`)).rows).toEqual([
        { name: "Leeds" },
      ]);
    } finally {
      abort.abort();
      await lock.release();
      await request.catch(() => {});
      await competing?.then(
        (server) => server.stop(),
        () => {},
      );
    }
    const next = await startTestBroccoliServer(databaseUrl, { supervisedJobs: {} });
    try {
      expect(await waitForStartup(next)).toEqual(ready);
      expect(await writerPid(orm)).not.toBe(writer);
    } finally {
      await next.stop();
    }
  } finally {
    await live.stop();
  }
});

async function writerPid(orm: Orm) {
  const { rows } = await orm.execute<{ pid: number }>(sql`
    select pid from pg_locks where database=(select oid from pg_database where datname=current_database())
      and locktype='advisory' and classid=0x42524F and objid=0x4C4956 and objsubid=2 and granted`);
  expect(rows).toHaveLength(1);
  return rows[0]!.pid;
}
