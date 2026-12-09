import { sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
} from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";

const people = { ...demoSandbox, slot: "PEOPLE" } as const;

test("the owner starts a people sandbox and queues its preparation", async ({ live, orm }) => {
  const { runId, state } = await live.service.start(live.owner, people);
  expect(state).toBe("PREPARING");
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.prepareRun'`)).rows,
  ).toEqual([{ data: { runId } }]);
});

test("an owner acting as someone else cannot start a people sandbox", async ({ live }) => {
  const acting = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    actor: ADMIN.user,
  });
  await expect(
    live.service.start(acting, { ...people, startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("an admin cannot start a people sandbox", async ({ live }) => {
  await expect(
    live.service.start(ADMIN, { ...people, startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner can develop modules.",
  });
});

test("a people sandbox refuses a full snapshot", async ({ live }) => {
  await expect(
    live.service.start(live.owner, { ...people, startingData: "FULL_SNAPSHOT" }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Only demo data or live settings with demo people are available as starting data.",
  });
});

test.for(["AGENT", "PEOPLE"] as const)(
  "an occupied %s slot leaves the other slot available",
  async (first, { live }) => {
    if (first === "AGENT") {
      await live.start();
      expect((await live.service.start(live.owner, people)).state).toBe("PREPARING");
    } else {
      await live.service.start(live.owner, people);
      expect((await live.start()).state).toBe("PREPARING");
    }
  },
);

test("a second start in the people slot names the busy slot", async ({ live }) => {
  await live.service.start(live.owner, people);
  await expect(live.service.start(live.owner, people)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The people slot is busy; stop its sandbox first.",
  });
});

test.for(["startStored", "reset"] as const)(
  "%s refuses a stored sandbox whose people slot is no longer configured",
  async (operation, { live, orm }) => {
    const { sandboxId, runId } = await live.service.start(live.owner, people);
    await live.end(runId);
    const runs = await orm.select().from(sandboxRuns);
    const service = createSandboxService({
      ...live.dependencies,
      runners: { composed: ["AGENT"], lastContactAt: () => null },
    });

    await expect(service[operation](live.owner, { sandboxId })).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "This installation has no people slot.",
    });
    expect(await orm.select().from(sandboxRuns)).toEqual(runs);
  },
);

test.for(["AGENT", "PEOPLE"] as const)(
  "refuses to start an unconfigured %s slot",
  async (slot, { live }) => {
    const service = createSandboxService({
      ...live.dependencies,
      runners: { composed: [], lastContactAt: () => null },
    });
    await expect(
      service.start(slot === "PEOPLE" ? live.owner : live.agent, { ...demoSandbox, slot }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: `This installation has no ${slot.toLowerCase()} slot.`,
    });
  },
);

test("the owner can stop and delete a sandbox after its people slot is removed", async ({
  live,
}) => {
  const { sandboxId } = await live.service.start(live.owner, people);
  const service = createSandboxService({
    ...live.dependencies,
    runners: { composed: ["AGENT"], lastContactAt: () => null },
  });

  await service.stop(live.owner, { sandboxId });
  expect((await service.read(live.owner, sandboxId)).run?.state).toBe("ENDED");

  await service.delete(live.owner, { sandboxId });
  await expect(service.read(live.owner, sandboxId)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("reserves the second people slot for a person session", async ({ live }) => {
  const service = createSandboxService({
    ...live.dependencies,
    runners: { composed: ["PEOPLE", "SECOND_PEOPLE"], lastContactAt: () => null },
  });
  await expect(
    service.start(live.agent, { ...demoSandbox, slot: "SECOND_PEOPLE" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("stores a sandbox and its run in the second people slot", async ({ live, orm }) => {
  const service = createSandboxService({
    ...live.dependencies,
    runners: { composed: ["PEOPLE", "SECOND_PEOPLE"], lastContactAt: () => null },
  });
  await service.start(live.owner, { ...demoSandbox, slot: "SECOND_PEOPLE" });

  expect(await orm.select({ slot: sandboxes.slot }).from(sandboxes)).toEqual([
    { slot: "SECOND_PEOPLE" },
  ]);
  expect(await orm.select({ slot: sandboxRuns.slot }).from(sandboxRuns)).toEqual([
    { slot: "SECOND_PEOPLE" },
  ]);
});

test.for(["sandboxes", "sandbox_runs"])(
  "the database refuses an unknown slot in %s",
  async (table, { live, orm }) => {
    await live.start();

    await expect(
      orm.execute(sql`update ${sql.identifier(table)} set slot = 'THIRD_PEOPLE'`),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  },
);
