import { sql } from "@getbroccoli/sdk/db";
import { createLiveSettingsExporter } from "@getbroccoli/api";
import { timeOffSandboxSeed } from "@getbroccoli/module-time-off";
import {
  claimedDatabase,
  connectDatabase,
  createLogger,
  createProcessPrepareLauncher,
  createSandboxService,
  demoSandbox,
  expect,
  sandboxPrepareCommand,
  sandboxRows,
  sandboxTest,
  seedLiveSettings,
  seedTimeOff,
  SYSTEM,
} from "#test/support";

const startingData = "LIVE_SETTINGS_WITH_DEMO_PEOPLE" as const;

sandboxTest(
  "stop and start keep copied settings and sandbox records, reset copies live settings again",
  { timeout: 90_000 },
  async ({ live, orm, seed }) => {
    const fixture = await seedLiveSettings(orm, seed);
    const read = createLiveSettingsExporter(orm, timeOffSandboxSeed);
    let reads = 0;
    const service = createSandboxService({
      ...live.dependencies,
      exportLiveSettings: () => {
        reads++;
        return read();
      },
      prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
    });
    async function prepare(runId: string) {
      await service.prepareRun(SYSTEM, runId);
      return claimedDatabase(live, runId);
    }
    const termsName = (url: string) =>
      sandboxRows(url, "select name from terms where id=$1", [fixture.termsId]);
    const samplePeople = async (url: string) =>
      (
        await sandboxRows<{ id: string }>(url, "select id from employees where is_demo order by id")
      ).map(({ id }) => id);
    const timeOffRows = (url: string) => sandboxRows(url, "select id from time_off");

    const first = await service.start(live.agent, { ...demoSandbox, startingData });
    const stored = () =>
      orm.execute(
        sql`select build, build_digest, starting_data from sandboxes where id=${first.sandboxId}`,
      );
    const startedAs = (await stored()).rows;
    const firstUrl = await prepare(first.runId);
    const firstPeople = await samplePeople(firstUrl);
    const sandbox = connectDatabase(firstUrl, createLogger("silent"));
    try {
      await seedTimeOff(sandbox.orm, {
        employeeId: firstPeople[0]!,
        timeOffTypeId: fixture.typeId,
        status: "approved",
        days: [{ date: "2026-06-01", dayPart: "full_day" }],
      });
    } finally {
      await sandbox.close();
    }
    await orm.execute(sql`update terms set name='South Demo Terms' where id=${fixture.termsId}`);

    await service.stop(live.agent, first);
    const restarted = await service.startStored(live.agent, first);
    const restartedUrl = await prepare(restarted.runId);
    expect(await termsName(restartedUrl)).toEqual([{ name: "North Demo Terms" }]);
    expect(await timeOffRows(restartedUrl)).toHaveLength(1);
    expect(await samplePeople(restartedUrl)).toEqual(firstPeople);
    expect(reads).toBe(1);

    const reset = await service.reset(live.agent, first);
    const resetUrl = await prepare(reset.runId);
    expect(await termsName(resetUrl)).toEqual([{ name: "South Demo Terms" }]);
    expect(await timeOffRows(resetUrl)).toEqual([]);
    const resetPeople = await samplePeople(resetUrl);
    expect(resetPeople).toHaveLength(firstPeople.length);
    expect(resetPeople.filter((id) => firstPeople.includes(id))).toEqual([]);
    expect((await stored()).rows).toEqual(startedAs);
    expect(reads).toBe(2);
  },
);
