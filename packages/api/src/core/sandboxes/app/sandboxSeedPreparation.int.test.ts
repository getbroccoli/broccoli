import type { Orm } from "@broccoli/sdk/db";
import { eq, sql } from "drizzle-orm";
import {
  demoSandbox,
  expect,
  sandboxRunState as state,
  sandboxTest as test,
  SYSTEM,
} from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";

const startingData = "LIVE_SETTINGS_WITH_DEMO_PEOPLE" as const;
const settings = {
  startingData,
  employees: {
    terms: [],
    workingPatterns: [],
    workingPatternVersions: [],
    workingPatternAssignments: [],
  },
};

test.for(["free", "occupied"] as const)(
  "a %s slot is unchanged when live settings have no exporter",
  async (slot, { live, orm }) => {
    const occupant = slot === "occupied" ? await live.start() : undefined;
    const service = createSandboxService({ ...live.dependencies, exportLiveSettings: undefined });
    const before = await snapshot(orm);
    await expect(
      service.start(live.agent, {
        ...demoSandbox,
        startingData,
        replaceRunId: occupant?.runId,
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Live settings are unavailable as starting data.",
    });
    expect(await snapshot(orm)).toEqual(before);
  },
);

test("without an exporter a prepared sandbox can restart but refuses reset", async ({
  live,
  orm,
}) => {
  const prepare = createSandboxService({
    ...live.dependencies,
    prepareLauncher: { run: () => Promise.resolve({ code: 0, signal: null }) },
  });
  const first = await prepare.start(live.agent, { ...demoSandbox, startingData });
  await prepare.prepareRun(SYSTEM, first.runId);
  const marker = (await state(orm, first.runId))!.preparedAt;
  expect(marker).toBeInstanceOf(Date);

  const service = createSandboxService({ ...live.dependencies, exportLiveSettings: undefined });
  const before = await snapshot(orm);
  await expect(service.reset(live.agent, first)).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Live settings are unavailable as starting data.",
  });
  expect(await snapshot(orm)).toEqual(before);
  await service.stop(live.agent, first);
  const next = await service.startStored(live.agent, first);
  await service.prepareRun(SYSTEM, next.runId);
  expect(await state(orm, next.runId)).toMatchObject({ state: "RELEASING", preparedAt: marker });
});

test.for(["startStored", "update"] as const)(
  "without an exporter %s cannot replace a run for an unprepared live-settings sandbox",
  async (action, { live, orm }) => {
    const first = await live.service.start(live.agent, { ...demoSandbox, startingData });
    const service = createSandboxService({ ...live.dependencies, exportLiveSettings: undefined });
    let occupant = first;
    if (action === "startStored") {
      await live.service.stop(live.agent, first);
      occupant = await live.start();
    }
    const before = await snapshot(orm);
    const attempt =
      action === "update"
        ? service.update(live.agent, { sandboxId: first.sandboxId, packageIds: [] })
        : service.startStored(live.agent, {
            sandboxId: first.sandboxId,
            replaceRunId: occupant.runId,
          });
    await expect(attempt).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Live settings are unavailable as starting data.",
    });
    expect(await snapshot(orm)).toEqual(before);
  },
);

test.for(["opening the database", "exporting settings"] as const)(
  "a late failure while %s leaves the newer preparation of the same run in control",
  async (stage, { live, orm }) => {
    const { runId } = await live.service.start(live.agent, { ...demoSandbox, startingData });
    const error = new Error("Earlier preparation failed");
    const waiting = Promise.withResolvers<void>();
    const failFirst = Promise.withResolvers<void>();
    const launching = Promise.withResolvers<void>();
    const secondExit = Promise.withResolvers<{ code: number; signal: null }>();
    let launches = 0;
    async function delayedFailure(): Promise<never> {
      waiting.resolve();
      await failFirst.promise;
      throw error;
    }
    const dependencies = {
      ...live.dependencies,
      exportLiveSettings: () => Promise.resolve(settings),
      prepareLauncher: {
        run: () => {
          launches++;
          launching.resolve();
          return secondExit.promise;
        },
      },
    };
    const firstService =
      stage === "exporting settings"
        ? createSandboxService({ ...dependencies, exportLiveSettings: delayedFailure })
        : createSandboxService({
            ...dependencies,
            databases: { ...dependencies.databases, freeBytes: () => Promise.reject(error) },
            transact: async (work, options) => {
              try {
                return await dependencies.transact(work, options);
              } catch (failure) {
                if (failure !== error) throw failure;
                // Postgres has rolled back and released the sandbox lock before the second delivery.
                return delayedFailure();
              }
            },
          });
    const first = firstService.prepareRun(SYSTEM, runId);
    let second: Promise<void> | undefined;
    try {
      await Promise.race([
        waiting.promise,
        first.then(() => {
          throw new Error("First preparation finished early");
        }),
      ]);
      second = createSandboxService(dependencies).prepareRun(SYSTEM, runId);
      await Promise.race([
        launching.promise,
        second.then(() => {
          throw new Error("Second launch skipped");
        }),
      ]);
      failFirst.resolve();
      await first;
      expect(await state(orm, runId)).toMatchObject({ state: "PREPARING", preparedAt: null });
      expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
    } finally {
      failFirst.resolve();
      secondExit.resolve({ code: 0, signal: null });
      await Promise.all([first, second]);
    }
    expect(launches).toBe(1);
    expect(await state(orm, runId)).toMatchObject({
      state: "RELEASING",
      preparedAt: expect.any(Date) as Date,
    });
    expect((await live.control.claim(SYSTEM, "AGENT"))?.id).toBe(runId);
  },
);

test("export failure leaves the sandbox unprepared and a fresh start can retry", async ({
  live,
  orm,
}) => {
  const { sandboxId, runId } = await live.service.start(live.agent, {
    ...demoSandbox,
    startingData,
  });
  let available = false;
  const launched: unknown[] = [];
  const service = createSandboxService({
    ...live.dependencies,
    exportLiveSettings: () =>
      available ? Promise.resolve(settings) : Promise.reject(new Error("Source unavailable")),
    prepareLauncher: {
      run: ({ seed }) => {
        launched.push(seed);
        return Promise.resolve({ code: 0, signal: null });
      },
    },
  });
  await service.prepareRun(SYSTEM, runId);
  expect(await state(orm, runId)).toMatchObject({ state: "FAILED", preparedAt: null });
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(launched).toEqual([]);

  available = true;
  const retry = await service.startStored(live.agent, { sandboxId });
  await service.prepareRun(SYSTEM, retry.runId);
  expect(await state(orm, retry.runId)).toMatchObject({
    state: "RELEASING",
    preparedAt: expect.any(Date) as Date,
  });
  expect(launched).toEqual([settings]);
});

test("stopping while settings are read prevents launch and hand-over", async ({ live, orm }) => {
  const ids = await live.service.start(live.agent, { ...demoSandbox, startingData });
  let launches = 0;
  const service = createSandboxService({
    ...live.dependencies,
    exportLiveSettings: async () => {
      await live.service.stop(live.agent, ids);
      return settings;
    },
    prepareLauncher: {
      run: () => {
        launches++;
        return Promise.resolve({ code: 0, signal: null });
      },
    },
  });
  await service.prepareRun(SYSTEM, ids.runId);
  expect(launches).toBe(0);
  expect(await state(orm, ids.runId)).toMatchObject({ state: "ENDED", preparedAt: null });
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});

test("a stored snapshot cannot be prepared as demo data", async ({ live, orm }) => {
  const ids = await live.start();
  await orm
    .update(sandboxes)
    .set({ startingData: "MASKED_SNAPSHOT" })
    .where(eq(sandboxes.id, ids.sandboxId));
  let launches = 0;
  const service = createSandboxService({
    ...live.dependencies,
    prepareLauncher: {
      run: () => {
        launches++;
        return Promise.resolve({ code: 0, signal: null });
      },
    },
  });
  await service.prepareRun(SYSTEM, ids.runId);
  expect(launches).toBe(0);
  expect(await state(orm, ids.runId)).toMatchObject({ state: "FAILED", preparedAt: null });
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});

async function snapshot(orm: Orm) {
  return {
    stored: await orm.select().from(sandboxes).orderBy(sandboxes.id),
    runs: await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id),
    jobs: (await orm.execute(sql`select id, name, data from pgboss.job order by id`)).rows,
  };
}
