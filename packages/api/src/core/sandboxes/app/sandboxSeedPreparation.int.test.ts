import { eq } from "drizzle-orm";
import {
  demoSandbox,
  expect,
  sandboxRunState as state,
  sandboxTest as test,
  SYSTEM,
} from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes } from "../db";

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
