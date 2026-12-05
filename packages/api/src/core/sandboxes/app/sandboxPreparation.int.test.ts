import { eq, sql } from "drizzle-orm";
import type { Orm } from "@broccoli/sdk/db";

import { expect, nextSandboxRun, sandboxRows, sandboxTest as test, SYSTEM } from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";
import { SANDBOX_DATABASE_SIZE_LIMIT, sandboxDatabaseName } from "../domain";

test.for([
  { code: 1, signal: null },
  { code: null, signal: "SIGKILL" },
])(
  "a prepare exit $code / $signal leaves an unclaimable run and its database is rebuilt",
  async (exit, { live, orm }) => {
    const { runId, sandboxId } = await live.start();
    const failed = createSandboxService({
      ...live.dependencies,
      prepareLauncher: {
        run: async ({ databaseUrl }) => {
          await sandboxRows(databaseUrl, "create table prepare_marker(id int)");
          return exit;
        },
      },
    });
    await failed.prepareRun(SYSTEM, runId);
    expect(await state(orm, runId)).toMatchObject({
      state: "FAILED",
      endReason: "FAILED",
      endedAt: expect.any(Date) as Date,
      preparedAt: null,
    });
    expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
    const next = await nextSandboxRun(orm, runId);
    let marker: unknown = "prepare did not run";
    const retry = createSandboxService({
      ...live.dependencies,
      prepareLauncher: {
        run: async ({ databaseUrl }) => {
          marker = await sandboxRows(databaseUrl, "select to_regclass('prepare_marker') as marker");
          return { code: 0, signal: null };
        },
      },
    });
    await retry.prepareRun(SYSTEM, next);
    expect(marker).toEqual([{ marker: null }]);
    expect(await state(orm, next)).toMatchObject({
      sandboxId,
      state: "RELEASING",
      preparedAt: expect.any(Date) as Date,
    });
  },
);

test.for([
  [
    "a retry can use the space freed by its failed preparation's database",
    (bytes: number) => SANDBOX_DATABASE_SIZE_LIMIT - bytes,
    "RELEASING",
  ],
  ["a retry refused for room keeps its failed preparation's database", () => 0, "FAILED"],
] as const)("%s", async ([, freeAfterFailure, expected], { live, orm }) => {
  const { runId, sandboxId } = await live.start();
  const first = createSandboxService({
    ...live.dependencies,
    prepareLauncher: { run: () => Promise.resolve({ code: 1, signal: null }) },
  });
  await first.prepareRun(SYSTEM, runId);
  expect(await state(orm, runId)).toMatchObject({ state: "FAILED", preparedAt: null });
  const databases = live.dependencies.databases;
  const leftover = await databases.sizeBytes(sandboxId);
  expect(leftover).toBeGreaterThan(0);
  expect(leftover).toBeLessThan(SANDBOX_DATABASE_SIZE_LIMIT);
  const free = freeAfterFailure(leftover!);
  const retry = createSandboxService({
    ...live.dependencies,
    databases: { ...databases, freeBytes: () => Promise.resolve(free) },
  });
  const next = await nextSandboxRun(orm, runId);
  await retry.prepareRun(SYSTEM, next);
  expect(await state(orm, next)).toMatchObject({ state: expected });
  expect(await databases.sizeBytes(sandboxId)).toBeGreaterThan(0);
});

test("rerunning an interrupted prepare rebuilds the unfinished database", async ({ live, orm }) => {
  const { runId } = await live.start();
  const waiting = Promise.withResolvers<void>(),
    finish = Promise.withResolvers<void>();
  const first = createSandboxService({
    ...live.dependencies,
    prepareLauncher: {
      run: async ({ databaseUrl }) => {
        await sandboxRows(databaseUrl, "create table prepare_marker(id int)");
        waiting.resolve();
        await finish.promise;
        return { code: 0, signal: null };
      },
    },
  });
  const pending = first.prepareRun(SYSTEM, runId);
  try {
    await Promise.race([
      waiting.promise,
      pending.then(() => {
        throw new Error("Prepare ended before creating the marker");
      }),
    ]);
    await live.prepare(runId);
    const committed = await state(orm, runId);
    expect(committed).toMatchObject({ state: "RELEASING", preparedAt: expect.any(Date) as Date });
    const run = await live.control.claim(SYSTEM, "AGENT");
    const secrets = await live.control.readRunSecrets(SYSTEM, run!.credential);
    expect(
      await sandboxRows(secrets!.databaseUrl, "select to_regclass('prepare_marker') as marker"),
    ).toEqual([{ marker: null }]);
    finish.resolve();
    await pending;
    expect(await state(orm, runId)).toEqual(committed);
  } finally {
    finish.resolve();
    await pending;
  }
});

test("repeating a completed prepare preserves the run, secrets and completion time", async ({
  live,
  orm,
}) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const before = await orm.select().from(sandboxes);
  const runs = await orm.select().from(sandboxRuns);
  expect(before[0]!.preparedAt).toBeInstanceOf(Date);
  expect(runs[0]!.state).toBe("RELEASING");
  await live.prepare(runId);
  expect(await orm.select().from(sandboxes)).toEqual(before);
  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
});

test("a later start uses the prepared database without another prepare connection", async ({
  live,
  orm,
}) => {
  const { runId, sandboxId } = await live.start();
  await live.prepare(runId);
  await live.end(runId);
  const next = await nextSandboxRun(orm, runId);
  const databases = live.dependencies.databases;
  const sessions: unknown[] = [];
  const service = createSandboxService({
    ...live.dependencies,
    databases: {
      ...databases,
      allowLogin: async (id, password) => {
        await databases.allowLogin(id, password);
        sessions.push(
          ...(
            await orm.execute(
              sql`select usename,datname from pg_stat_activity where datname=${sandboxDatabaseName(sandboxId)}`,
            )
          ).rows,
        );
      },
    },
    prepareLauncher: {
      run: () => Promise.reject(new Error("Prepared sandbox ran prepare again")),
    },
  });
  await service.prepareRun(SYSTEM, next);
  expect(await state(orm, next)).toMatchObject({
    state: "RELEASING",
    preparedAt: expect.any(Date) as Date,
  });
  expect(sessions).toEqual([]);
});

test("ending a run during prepare prevents its hand-over", async ({ live, orm }) => {
  const { runId } = await live.start();
  const waiting = Promise.withResolvers<void>(),
    finish = Promise.withResolvers<void>();
  const service = createSandboxService({
    ...live.dependencies,
    prepareLauncher: {
      run: async () => {
        waiting.resolve();
        await finish.promise;
        return { code: 0, signal: null };
      },
    },
  });
  const pending = service.prepareRun(SYSTEM, runId);
  try {
    await Promise.race([
      waiting.promise,
      pending.then(() => {
        throw new Error("Prepare ended before hand-over");
      }),
    ]);
    await live.end(runId);
  } finally {
    finish.resolve();
    await pending;
  }
  expect(await state(orm, runId)).toMatchObject({
    state: "ENDED",
    endReason: "STOPPED_BY_PERSON",
    preparedAt: null,
  });
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});

test("an earlier end-login job leaves the next run's login enabled", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  await live.prepare(runId);
  await live.end(runId);
  const next = await nextSandboxRun(orm, runId);
  await live.prepare(next);
  await live.service.endLogin(SYSTEM, sandboxId);
  expect(await roleCanLogin(orm, sandboxId)).toBe(true);
});

test("when a drop fails, the next prepare retries the drop before reuse", async ({ live, orm }) => {
  const { runId, sandboxId } = await live.start();
  const databases = live.dependencies.databases;
  await databases.create(sandboxId, "first-password");
  await sandboxRows(
    databases.roleUrl(sandboxId, "first-password"),
    "create table prepare_marker(id int)",
  );
  const service = createSandboxService({
    ...live.dependencies,
    databases: {
      ...databases,
      drop: () => Promise.reject(new Error("Database unavailable")),
    },
  });
  await service.prepareRun(SYSTEM, runId);
  expect(await state(orm, runId)).toMatchObject({ state: "FAILED", preparedAt: null });
  const next = await nextSandboxRun(orm, runId);
  await live.prepare(next);
  const run = await live.control.claim(SYSTEM, "AGENT");
  const secrets = await live.control.readRunSecrets(SYSTEM, run!.credential);
  expect(
    await sandboxRows(secrets!.databaseUrl, "select to_regclass('prepare_marker') as marker"),
  ).toEqual([{ marker: null }]);
});

test("fails preparation before creating a database when the volume has too little room", async ({
  live,
  orm,
}) => {
  const { runId, sandboxId } = await live.start();
  const service = createSandboxService({
    ...live.dependencies,
    databases: { ...live.dependencies.databases, freeBytes: () => Promise.resolve(0) },
  });
  await service.prepareRun(SYSTEM, runId);
  expect(await state(orm, runId)).toMatchObject({ state: "FAILED", endReason: "FAILED" });
  expect(await live.dependencies.databases.sizeBytes(sandboxId)).toBeNull();
});

test("reopens a prepared database even when the volume has no room for a new one", async ({
  live,
  orm,
}) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  expect(await state(orm, runId)).toMatchObject({ state: "RELEASING" });
  await live.end(runId);
  const next = await nextSandboxRun(orm, runId);
  const service = createSandboxService({
    ...live.dependencies,
    databases: { ...live.dependencies.databases, freeBytes: () => Promise.resolve(0) },
  });
  await service.prepareRun(SYSTEM, next);
  expect(await state(orm, next)).toMatchObject({ state: "RELEASING" });
});

test("leaves login disabled when restarting an oversized database", async ({ live, orm }) => {
  const { runId, sandboxId } = await live.start();
  await live.prepare(runId);
  expect(await state(orm, runId)).toMatchObject({ state: "RELEASING" });
  expect(await live.dependencies.databases.sizeBytes(sandboxId)).toBeGreaterThan(1);
  await live.end(runId);
  await live.service.endLogin(SYSTEM, sandboxId);
  const next = await nextSandboxRun(orm, runId);
  const service = createSandboxService({ ...live.dependencies, sizeLimit: 1 });
  await service.prepareRun(SYSTEM, next);
  expect(await state(orm, next)).toMatchObject({ state: "FAILED", endReason: "FAILED" });
  expect(await roleCanLogin(orm, sandboxId)).toBe(false);
});

async function roleCanLogin(orm: Orm, sandboxId: string) {
  const { rows } = await orm.execute<{ rolcanlogin: boolean }>(
    sql`select rolcanlogin from pg_roles where rolname=${sandboxDatabaseName(sandboxId)}`,
  );
  return rows[0]?.rolcanlogin;
}

async function state(orm: Orm, runId: string) {
  const [row] = await orm
    .select({
      sandboxId: sandboxes.id,
      preparedAt: sandboxes.preparedAt,
      state: sandboxRuns.state,
      endReason: sandboxRuns.endReason,
      endedAt: sandboxRuns.endedAt,
    })
    .from(sandboxRuns)
    .innerJoin(sandboxes, eq(sandboxes.id, sandboxRuns.sandboxId))
    .where(eq(sandboxRuns.id, runId));
  return row;
}
