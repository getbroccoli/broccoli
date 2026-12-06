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
    const snapshot = async () => ({
      stored: await orm.select().from(sandboxes),
      runs: await orm.select().from(sandboxRuns),
      jobs: (await orm.execute(sql`select id, name, data from pgboss.job order by id`)).rows,
    });
    const before = await snapshot();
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
    expect(await snapshot()).toEqual(before);
  },
);

test("a late export failure leaves the newer preparation of the same run in control", async ({
  live,
  orm,
}) => {
  const { runId } = await live.service.start(live.agent, { ...demoSandbox, startingData });
  const exporting = Promise.withResolvers<void>();
  const firstExport = Promise.withResolvers<typeof settings>();
  const launching = Promise.withResolvers<void>();
  const secondExit = Promise.withResolvers<{ code: number; signal: null }>();
  let reads = 0;
  let launches = 0;
  const service = createSandboxService({
    ...live.dependencies,
    exportLiveSettings: () => {
      if (++reads === 1) {
        exporting.resolve();
        return firstExport.promise;
      }
      return Promise.resolve(settings);
    },
    prepareLauncher: {
      run: () => {
        launches++;
        launching.resolve();
        return secondExit.promise;
      },
    },
  });
  const first = service.prepareRun(SYSTEM, runId);
  let second: Promise<void> | undefined;
  try {
    await Promise.race([
      exporting.promise,
      first.then(() => {
        throw new Error("First export skipped");
      }),
    ]);
    second = service.prepareRun(SYSTEM, runId);
    await Promise.race([
      launching.promise,
      second.then(() => {
        throw new Error("Second launch skipped");
      }),
    ]);
    firstExport.reject(new Error("Earlier source read failed"));
    await first;
    expect(await state(orm, runId)).toMatchObject({ state: "PREPARING", preparedAt: null });
    expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
  } finally {
    firstExport.resolve(settings);
    secondExit.resolve({ code: 0, signal: null });
    await Promise.all([first, second]);
  }
  expect(launches).toBe(1);
  expect(await state(orm, runId)).toMatchObject({
    state: "RELEASING",
    preparedAt: expect.any(Date) as Date,
  });
  expect((await live.control.claim(SYSTEM, "AGENT"))?.id).toBe(runId);
});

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
