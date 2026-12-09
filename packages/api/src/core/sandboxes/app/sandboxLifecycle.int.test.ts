import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxRows,
  sandboxTest as test,
  SYSTEM,
  type SandboxLive,
} from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";
import { buildDigest, SandboxSlotBusy } from "../domain";

const busy = { code: "CONFLICT", message: "The agent slot is busy; stop its sandbox first." };

test("a live sandbox must be updated instead of restarted", async ({ live }) => {
  const { sandboxId } = await live.start();
  await expect(live.service.startStored(live.agent, { sandboxId })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This sandbox is already running; use sandbox_update.",
  });
});

test("restarting a sandbox cannot replace its own live run", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  const runs = await orm.select().from(sandboxRuns);
  const jobs = () =>
    orm.execute(sql`select id from pgboss.job order by id`).then((result) => result.rows);
  const queued = await jobs();

  await expect(
    live.service.startStored(live.agent, { sandboxId, replaceRunId: runId }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This sandbox is already running; use sandbox_update.",
  });

  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
  expect(await jobs()).toEqual(queued);
});

test("a stopped sandbox must be started before an update", async ({ live }) => {
  const { sandboxId, runId } = await live.start();
  await live.end(runId);
  await expect(
    live.service.update(live.agent, { sandboxId, packageIds: [] }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This sandbox isn't running; use sandbox_start.",
  });
});

test("only the connection that can stop the run sees its id in a busy response", async ({
  live,
}) => {
  const { runId } = await live.start();
  const own = live.start();
  await expect(own).rejects.toBeInstanceOf(SandboxSlotBusy);
  await expect(own).rejects.toMatchObject({ ...busy, runningRunId: runId });
  const denied = live.service.start(newConnection(live), demoSandbox);
  await expect(denied).rejects.toBeInstanceOf(SandboxSlotBusy);
  await expect(denied).rejects.toMatchObject({ ...busy, runningRunId: null });
});

test.for(["wrong", "stale"] as const)(
  "a %s replacement id leaves the occupied slot unchanged",
  async (which, { live, orm }) => {
    const first = await live.start();
    if (which === "stale") {
      await live.end(first.runId);
      await live.start();
    }
    const replaceRunId = which === "stale" ? first.runId : randomUUID();
    const before = await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id);
    const jobs = () => orm.execute(sql`select id from pgboss.job order by id`).then((r) => r.rows);
    const queued = await jobs();
    await expect(
      live.service.start(live.agent, { ...demoSandbox, replaceRunId }),
    ).rejects.toMatchObject(busy);
    expect(await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id)).toEqual(before);
    expect(await orm.select({ id: sandboxes.id }).from(sandboxes)).toHaveLength(before.length);
    expect(await jobs()).toEqual(queued);
  },
);

test("replacing the named occupant ends its run and queues both jobs", async ({ live, orm }) => {
  const first = await live.start();
  const next = await live.service.start(live.agent, { ...demoSandbox, replaceRunId: first.runId });
  expect(next.state).toBe("PREPARING");
  expect(
    await orm
      .select({ id: sandboxRuns.id, reason: sandboxRuns.endReason })
      .from(sandboxRuns)
      .where(eq(sandboxRuns.id, first.runId)),
  ).toEqual([{ id: first.runId, reason: "SLOT_TAKEN" }]);
  expect(live.events).toEqual([
    { type: "sandboxes.run_ended", payload: { runId: first.runId, slot: "AGENT" } },
  ]);
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.endLogin'`)).rows,
  ).toEqual([{ data: { sandboxId: first.sandboxId } }]);
  expect(
    (
      await orm.execute(
        sql`select data from pgboss.job where name='sandboxes.prepareRun' and data->>'runId' = ${next.runId}`,
      )
    ).rows,
  ).toEqual([{ data: { runId: next.runId } }]);
});

test("rolling back a replacement preserves the occupant and all queued work", async ({
  live,
  orm,
  transact,
}) => {
  const first = await live.start();
  const rollback = new Error("Rollback");
  const service = createSandboxService({
    ...live.dependencies,
    transact: (work) =>
      transact(async (tx) => {
        await work(tx);
        throw rollback;
      }),
  });
  const rows = await orm.select().from(sandboxRuns);
  const jobs = (await orm.execute(sql`select id from pgboss.job`)).rows;
  await expect(
    service.start(live.agent, { ...demoSandbox, replaceRunId: first.runId }),
  ).rejects.toBe(rollback);
  expect(await orm.select().from(sandboxRuns)).toEqual(rows);
  expect(await orm.select({ id: sandboxes.id }).from(sandboxes)).toEqual([{ id: first.sandboxId }]);
  expect((await orm.execute(sql`select id from pgboss.job`)).rows).toEqual(jobs);
  expect(live.events).toEqual([]);
});

test.for(["startStored", "update"] as const)(
  "%s keeps the prepared database",
  async (action, { live, orm }) => {
    const first = await live.start();
    await live.prepare(first.runId);
    const [before] = await orm.select().from(sandboxes);
    if (action === "startStored") await live.end(first.runId);
    const service = createSandboxService({
      ...live.dependencies,
      prepareLauncher: { run: () => Promise.reject(new Error("Already prepared")) },
    });
    const next = await service[action](live.agent, { sandboxId: first.sandboxId, packageIds: [] });
    await service.prepareRun(SYSTEM, next.runId);
    expect(await live.control.claim(SYSTEM, "AGENT")).toMatchObject({ id: next.runId });
    expect(await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes)).toEqual([
      { preparedAt: before!.preparedAt },
    ]);
    expect(
      await orm
        .select({ reason: sandboxRuns.endReason })
        .from(sandboxRuns)
        .where(eq(sandboxRuns.id, first.runId)),
    ).toEqual([{ reason: action === "update" ? "SLOT_TAKEN" : "STOPPED_BY_PERSON" }]);
  },
);

test("reset recreates the demo database and keeps the selected release", async ({ live, orm }) => {
  const first = await live.start();
  await live.prepare(first.runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  const secrets = await live.control.readRunSecrets(SYSTEM, run!.credential);
  await sandboxRows(secrets!.databaseUrl, "create table reset_marker(id int)");

  const next = await live.service.reset(live.agent, { sandboxId: first.sandboxId });

  expect(next).toEqual({
    sandboxId: first.sandboxId,
    runId: expect.any(String) as string,
    state: "PREPARING",
  });
  expect(await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes)).toEqual([
    { preparedAt: null },
  ]);
  expect(
    await orm
      .select({ reason: sandboxRuns.endReason })
      .from(sandboxRuns)
      .where(eq(sandboxRuns.id, first.runId)),
  ).toEqual([{ reason: "RESET" }]);
  await live.prepare(next.runId);
  const claimed = await live.control.claim(SYSTEM, "AGENT");
  expect(claimed!.build).toEqual(run!.build);
  const fresh = await live.control.readRunSecrets(SYSTEM, claimed!.credential);
  expect(
    await sandboxRows(fresh!.databaseUrl, "select to_regclass('reset_marker') as marker"),
  ).toEqual([{ marker: null }]);
});

test("status shows the live run even when an ended run started later", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  await live.end(runId);
  const next = await live.service.startStored(live.agent, { sandboxId });
  await orm
    .update(sandboxRuns)
    .set({ startedAt: new Date("2000-01-01T00:00:00Z") })
    .where(eq(sandboxRuns.id, next.runId));
  expect(await live.service.status(live.agent, { sandboxId })).toMatchObject({
    sandboxes: [{ sandboxId, run: { runId: next.runId, state: "PREPARING" } }],
  });
});

test("the owner sees the latest run and may open its ready sandbox", async ({ live, orm }) => {
  const first = await live.start();
  await live.end(first.runId);
  const next = await live.service.startStored(live.agent, { sandboxId: first.sandboxId });
  await live.prepare(next.runId);
  const claimed = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, claimed!.credential, { state: "READY", journals: [] });
  const [row] = await orm.select().from(sandboxes);
  const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, next.runId));
  const build = { release: live.dependencies.release, packages: [] };
  expect(await live.service.status(live.owner, {})).toEqual({
    sandboxes: [
      {
        sandboxId: first.sandboxId,
        name: demoSandbox.name,
        lastUsedAt: row!.lastUsedAt,
        build,
        buildDigest: buildDigest(build),
        run: {
          runId: next.runId,
          state: "READY",
          endReason: null,
          startedAt: run!.startedAt,
          endedAt: null,
          migrations: { releaseStep: "APPLIED", journals: [] },
          guidance: null,
        },
      },
    ],
  });
  expect(
    (
      await live.service.openTicket(live.owner, { sandboxId: first.sandboxId }, () =>
        Promise.resolve("https://hr.example.com"),
      )
    ).url,
  ).toContain("/sign-in#");
  expect(await live.service.status(newConnection(live), {})).toEqual({ sandboxes: [] });
});

test("a repeated owner stop leaves the ended run and its jobs unchanged", async ({ live, orm }) => {
  const { sandboxId } = await live.start();
  await live.service.stop(live.owner, { sandboxId });
  const before = await orm.select().from(sandboxRuns);
  expect(before[0]!.endReason).toBe("STOPPED_BY_PERSON");
  await live.service.stop(live.owner, { sandboxId });
  expect(await orm.select().from(sandboxRuns)).toEqual(before);
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.endLogin'`)).rows,
  ).toEqual([{ data: { sandboxId } }]);
});

function newConnection(live: SandboxLive) {
  return PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { ...live.agent.agentConnection!, id: randomUUID() },
  });
}
