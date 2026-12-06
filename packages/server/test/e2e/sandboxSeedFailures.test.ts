import { eq, sql } from "@broccoli/sdk/db";
import { createLiveSettingsExporter } from "@broccoli/api";
import { timeOffSandboxSeed } from "@broccoli/module-time-off";
import {
  createProcessPrepareLauncher,
  createSandboxService,
  demoSandbox,
  expect,
  sandboxes,
  sandboxPrepareCommand,
  sandboxTest,
  SYSTEM,
} from "#test/support";

sandboxTest.for(["over eight MiB", "missing the assigned week"] as const)(
  "a live settings seed %s fails without hand-over and can be rebuilt",
  async (failure, { live, orm }) => {
    const read = createLiveSettingsExporter(orm, timeOffSandboxSeed);
    let incomplete = failure === "missing the assigned week";
    if (failure === "over eight MiB") {
      await orm.execute(sql`insert into terms(name)
        select 'Large fixture ' || n || repeat('x', 1024) from generate_series(1,8192) n`);
    }
    const service = createSandboxService({
      ...live.dependencies,
      exportLiveSettings: async () => {
        const seed = await read();
        return incomplete
          ? { ...seed, employees: { ...seed.employees, workingPatternVersions: [] } }
          : seed;
      },
      prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
    });
    const first = await service.start(live.agent, {
      ...demoSandbox,
      startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
    });
    const prepared = () =>
      orm
        .select({ at: sandboxes.preparedAt })
        .from(sandboxes)
        .where(eq(sandboxes.id, first.sandboxId));
    await service.prepareRun(SYSTEM, first.runId);
    expect((await service.read(live.agent, first.sandboxId)).run).toMatchObject({
      state: "FAILED",
    });
    expect(await prepared()).toEqual([{ at: null }]);
    expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();

    incomplete = false;
    if (failure === "over eight MiB")
      await orm.execute(sql`delete from terms where name like 'Large fixture %'`);
    const retry = await service.startStored(live.agent, first);
    await service.prepareRun(SYSTEM, retry.runId);
    expect(await prepared()).toEqual([{ at: expect.any(Date) as Date }]);
    expect((await live.control.claim(SYSTEM, "AGENT"))?.id).toBe(retry.runId);
  },
);
