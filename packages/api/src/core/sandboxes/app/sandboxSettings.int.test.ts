import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { queryCounter } from "@getbroccoli/sdk/testing";
import {
  ADMIN,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  TestSeed,
  user,
  type SandboxLive,
} from "#test/support";
import { createSandboxService } from "../app";
import { sandboxRuns } from "../db";

const liveOrigin = () => Promise.resolve("https://hr.example.com");

test("stores live settings with demo people for a new agent sandbox", async ({ live }) => {
  const startingData = "LIVE_SETTINGS_WITH_DEMO_PEOPLE";
  const { sandboxId } = await live.service.start(live.agent, { ...demoSandbox, startingData });
  expect(await live.service.read(live.agent, sandboxId)).toMatchObject({
    slot: "AGENT",
    startingData,
  });
});

test("the owner sees every stored sandbox newest first with only its public fields", async ({
  live,
  orm,
}) => {
  let now = new Date("2026-02-01T10:00:00Z");
  const service = createSandboxService({
    ...live.dependencies,
    clock: () => now,
    runners: { composed: ["AGENT"], lastContactAt: () => now },
  });
  const first = await service.start(live.agent, { ...demoSandbox, name: "First demo" });
  const firstAt = now;
  now = new Date("2026-02-01T10:01:00Z");
  const firstEnd = now;
  await service.stop(live.owner, first);
  now = new Date("2026-02-01T10:02:00Z");
  const second = await service.start(await otherPersonsAgent(orm, live), demoSandbox);
  const secondAt = now;
  await service.stop(live.owner, second);
  const firstSummary = {
    id: first.sandboxId,
    name: "First demo",
    slot: "AGENT",
    startingData: demoSandbox.startingData,
    packages: [],
    readyDigest: null,
    release: live.dependencies.release,
    createdBy: "User",
    createdByAgent: true,
    lastUsedAt: firstAt,
    run: {
      id: first.runId,
      state: "ENDED",
      endReason: "STOPPED_BY_PERSON",
      startedAt: firstAt,
      endedAt: firstEnd,
    },
  };
  const secondSummary = {
    id: second.sandboxId,
    name: demoSandbox.name,
    slot: demoSandbox.slot,
    startingData: demoSandbox.startingData,
    packages: [],
    readyDigest: null,
    release: live.dependencies.release,
    createdBy: "User",
    createdByAgent: true,
    lastUsedAt: secondAt,
    run: {
      id: second.runId,
      state: "ENDED",
      endReason: "STOPPED_BY_PERSON",
      startedAt: secondAt,
      endedAt: now,
    },
  };
  expect(await service.overview(live.owner, liveOrigin)).toEqual({
    release: live.dependencies.release,
    slots: [
      {
        slot: "AGENT",
        url: "https://hr.example.com:8082",
        readout: "SLOT_FREE",
        sharedSite: false,
      },
    ],
    items: [secondSummary, firstSummary],
    packages: [],
  });
  expect(await service.read(live.owner, second.sandboxId)).toEqual(secondSummary);
});

test("a creator without a name is listed by email", async ({ live, orm }) => {
  const { userId, email } = live.owner.user!;
  await orm.update(user).set({ name: "" }).where(eq(user.id, userId));
  const { sandboxId } = await live.service.start(live.agent, demoSandbox);

  const { items } = await live.service.overview(live.owner, liveOrigin);
  const stored = await live.service.read(live.owner, sandboxId);

  expect(items[0]?.createdBy).toBe(email);
  expect(stored.createdBy).toBe(email);
});

test.for(["25a5dacd-1d9a-45b7-84c0-6c567a4613e4", "invalid"])(
  "reading a missing or malformed sandbox id %s reports not found",
  async (id, { live }) => {
    await expect(live.service.read(live.owner, id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "This sandbox doesn't exist.",
    });
  },
);

test("overview and read require the owner's own identity", async ({ live }) => {
  const ids = await live.start();
  const acting = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    actor: ADMIN.user,
  });
  for (const [ctx, message] of [
    [acting, "Stop acting as someone else to do this."],
    [ADMIN, "Only the owner can develop modules."],
  ] as const) {
    await expect(live.service.overview(ctx, liveOrigin)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message,
    });
    await expect(live.service.read(ctx, ids.sandboxId)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message,
    });
  }
});

test("an agent sees only the sandboxes created through its connection", async ({ live, orm }) => {
  const own = await live.start();
  await live.end(own.runId);
  const foreign = await live.service.start(await otherPersonsAgent(orm, live), demoSandbox);
  expect(
    (await live.service.overview(live.agent, liveOrigin)).items.map((item) => item.id),
  ).toEqual([own.sandboxId]);
  expect((await live.service.read(live.agent, own.sandboxId)).id).toBe(own.sandboxId);
  await expect(live.service.read(live.agent, foreign.sandboxId)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "This sandbox doesn't exist.",
  });
});

test("overview advertises the configured run URL pattern", async ({ live }) => {
  const slotSites = {
    AGENT: { runUrl: "https://*.agent-sbx.example" },
  };
  const service = createSandboxService({
    ...live.dependencies,
    slotSites,
    runners: { composed: ["AGENT"], lastContactAt: () => null },
  });
  expect((await service.overview(live.owner, liveOrigin)).slots).toMatchObject([
    { slot: "AGENT", url: slotSites.AGENT.runUrl },
  ]);
});

test("overview says whether the slot's runs share one site", async ({ live }) => {
  const service = createSandboxService({
    ...live.dependencies,
    slotSites: { AGENT: { runUrl: "https://*.agent-sbx.example", sharedSite: true } },
  });
  expect((await service.overview(live.owner, liveOrigin)).slots).toMatchObject([
    { slot: "AGENT", sharedSite: true },
  ]);
});

test("listing three sandboxes uses the same number of queries as listing one", async ({
  live,
  orm,
}) => {
  const counter = queryCounter(orm);
  const service = createSandboxService({ ...live.dependencies, orm: counter.orm });
  const list = () => counter.count(() => service.overview(live.owner, liveOrigin));
  const first = await live.start();
  const one = await list();
  await live.end(first.runId);
  const second = await live.service.start(await otherPersonsAgent(orm, live), demoSandbox);
  await live.end(second.runId);
  await live.service.start(await otherPersonsAgent(orm, live), demoSandbox);
  const three = await list();
  expect(one.result.items).toHaveLength(1);
  expect(three.result.items).toHaveLength(3);
  expect(one.queries).toBeGreaterThan(0);
  expect(three.queries).toBe(one.queries);
});

test("a stored sandbox lists only its latest run and may have no run history", async ({
  live,
  orm,
}) => {
  const ids = await live.start();
  const [current] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, ids.runId));
  const earlier = new Date(current!.startedAt.getTime() - 60_000);
  await orm.insert(sandboxRuns).values({
    ...current!,
    id: randomUUID(),
    state: "ENDED",
    startedAt: earlier,
    endedAt: earlier,
    endReason: "RESET",
  });
  expect((await live.service.read(live.owner, ids.sandboxId)).run?.id).toBe(ids.runId);
  expect((await live.service.overview(live.owner, liveOrigin)).items[0]?.run?.id).toBe(ids.runId);
  await orm.delete(sandboxRuns).where(eq(sandboxRuns.sandboxId, ids.sandboxId));
  expect((await live.service.read(live.owner, ids.sandboxId)).run).toBeNull();
});

/** Another person's agent: each person has one preview, so more sandboxes need more people. */
async function otherPersonsAgent(orm: Orm, live: SandboxLive) {
  const userId = randomUUID();
  const { connectionId } = await new TestSeed(orm).agentConnection({ userId });
  return PrincipalSecurityContext.user(
    { ...live.owner.user!, userId, email: `${userId}@example.com` },
    emptyEmployeeDirectory,
    { agentConnection: { id: connectionId, scopes: new Set(["broccoli:read", "broccoli:write"]) } },
  );
}
