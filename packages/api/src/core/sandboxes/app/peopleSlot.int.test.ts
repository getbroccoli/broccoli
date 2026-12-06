import { sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import {
  ADMIN,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
} from "#test/support";
import { createSandboxService } from "../app";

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
  await expect(live.service.start(acting, people)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("an admin cannot start a people sandbox", async ({ live }) => {
  await expect(live.service.start(ADMIN, people)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner can develop modules.",
  });
});

test("a people sandbox requires demo starting data", async ({ live }) => {
  await expect(
    live.service.start(live.owner, { ...people, startingData: "FULL_SNAPSHOT" }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Only demo data is available as starting data.",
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
