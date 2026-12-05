import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import { queryCounter } from "@broccoli/sdk/testing";
import {
  ADMIN,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  SYSTEM,
  user,
} from "#test/support";
import { createSandboxService, createSlotControlService } from "../app";
import { sandboxRuns } from "../db";

const people = { ...demoSandbox, name: "People demo", slot: "PEOPLE" } as const;
const liveOrigin = () => Promise.resolve("https://hr.example.com");

test("claims carry only the configured origin for their slot", async ({ live }) => {
  const ids = await live.start();
  await live.prepare(ids.runId);
  for (const [publicUrl, override, origin] of [
    [undefined, undefined, null],
    ["https://hr.example.com", undefined, "https://hr.example.com:8082"],
    ["https://hr.example.com", "https://agent.example.com", "https://agent.example.com"],
  ] as const) {
    const control = createSlotControlService({
      ...live.dependencies,
      sandboxes: live.service,
      publicUrl,
      sandboxUrls: override ? { AGENT: override } : {},
    });
    expect(await control.claim(SYSTEM, "AGENT")).toMatchObject({ slot: "AGENT", origin });
  }
});

test("the owner sees every stored sandbox newest first with only its public fields", async ({
  live,
  orm,
}) => {
  let now = new Date("2026-02-01T10:00:00Z");
  const service = createSandboxService({
    ...live.dependencies,
    clock: () => now,
    runners: { composed: ["AGENT", "PEOPLE"], lastContactAt: () => now },
  });
  const first = await service.start(live.owner, people);
  const firstAt = now;
  const firstSummary = {
    id: first.sandboxId,
    ...people,
    release: live.dependencies.release,
    createdBy: "Demo Owner",
    createdByAgent: false,
    lastUsedAt: firstAt,
    run: {
      id: first.runId,
      state: "PREPARING",
      endReason: null,
      startedAt: firstAt,
      endedAt: null,
    },
  };
  now = new Date("2026-02-01T10:01:00Z");
  const second = await service.start(live.agent, demoSandbox);
  const secondAt = now;
  now = new Date("2026-02-01T10:02:00Z");
  await service.stop(live.owner, second);
  const secondSummary = {
    id: second.sandboxId,
    ...demoSandbox,
    release: live.dependencies.release,
    createdBy: "Demo Owner",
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
      { slot: "AGENT", url: "https://hr.example.com:8082", readout: "SLOT_FREE" },
      { slot: "PEOPLE", url: "https://hr.example.com:8081", readout: "SLOT_BUSY" },
    ],
    items: [secondSummary, firstSummary],
  });
  expect(await service.read(live.owner, second.sandboxId)).toEqual(secondSummary);
  const before = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, second.runId));
  now = new Date("2026-02-01T10:03:00Z");
  await service.stop(live.owner, second);
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, second.runId))).toEqual(
    before,
  );
});

test("the overview lists slots when live uses an unconfigured slot's port", async ({ live }) => {
  const now = new Date("2026-02-01T10:00:00Z");
  const service = createSandboxService({
    ...live.dependencies,
    clock: () => now,
    runners: { composed: ["PEOPLE"], lastContactAt: () => now },
  });

  const { slots } = await service.overview(live.owner, () =>
    Promise.resolve("https://hr.example.com:8082"),
  );

  expect(slots).toMatchObject([
    { slot: "AGENT", readout: "SLOT_NOT_SET_UP" },
    { slot: "PEOPLE", url: "https://hr.example.com:8081" },
  ]);
});

test("a creator without a name is listed by email", async ({ live, orm }) => {
  const { userId, email } = live.owner.user!;
  await orm.update(user).set({ name: "" }).where(eq(user.id, userId));
  const { sandboxId } = await live.service.start(live.owner, people);

  const { items } = await live.service.overview(live.owner, liveOrigin);
  const stored = await live.service.read(live.owner, sandboxId);

  expect(items[0]?.createdBy).toBe(email);
  expect(stored.createdBy).toBe(email);
});

test("reading or stopping a missing sandbox reports the same missing record", async ({ live }) => {
  const sandboxId = randomUUID();
  const missing = { code: "NOT_FOUND", message: "This sandbox doesn't exist." };
  await expect(live.service.read(live.owner, sandboxId)).rejects.toMatchObject(missing);
  await expect(live.service.stop(live.owner, { sandboxId })).rejects.toMatchObject(missing);
});

test("sandbox settings require the owner's own identity", async ({ live }) => {
  const ids = await live.start();
  const acting = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    actor: ADMIN.user,
  });
  for (const [ctx, message] of [
    [acting, "Stop acting as someone else to do this."],
    [ADMIN, "Only the owner can develop modules."],
  ] as const) {
    const forbidden = { code: "FORBIDDEN", message };
    await expect(live.service.overview(ctx, liveOrigin)).rejects.toMatchObject(forbidden);
    await expect(live.service.read(ctx, ids.sandboxId)).rejects.toMatchObject(forbidden);
    await expect(live.service.stop(ctx, ids)).rejects.toMatchObject(forbidden);
    await expect(
      live.service.end(ctx, { ...ids, reason: "STOPPED_BY_PERSON" }),
    ).rejects.toMatchObject(forbidden);
  }
  await live.service.end(SYSTEM, { ...ids, reason: "RESET" });
  expect(await live.service.readRun(live.owner, ids.runId, liveOrigin)).toMatchObject({
    state: "ENDED",
    endReason: "RESET",
  });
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
  await live.start();
  await live.service.start(live.owner, people);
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
