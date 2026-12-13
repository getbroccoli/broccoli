import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  claimFreshPackageRun,
  storedCandidate,
  storeExamplePackage,
  demoSandbox,
  expect,
  sandboxRows,
  sandboxTest as test,
  type SandboxLive,
  SYSTEM,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Exercise an edit to Example’s applied migration with its test packager.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";

import { hasCurrentMigrationWitness } from "./sandboxMigrationWitness";

const busy = { code: "CONFLICT", message: "The agent slot is busy; stop its sandbox first." };

test("a restart takes the slot from a failed run the caller may stop", async ({ live, orm }) => {
  const { first, otherRunId } = await failedRunHeldByAnotherPerson(live, orm);

  const next = await live.service.startStored(live.owner, { sandboxId: first.sandboxId });

  expect(next.state).toBe("PREPARING");
  expect(await runRows(orm, otherRunId)).toEqual([
    { state: "FAILED", endedAt: expect.any(Date) as Date, endReason: "SLOT_TAKEN" },
  ]);
});

test("a failed run the agent may not stop still holds the slot", async ({ live, orm }) => {
  const { otherRunId } = await failedRunHeldByAnotherPerson(live, orm);

  await expect(live.service.start(live.agent, demoSandbox)).rejects.toMatchObject(busy);

  expect(await runRows(orm, otherRunId)).toEqual([
    { state: "FAILED", endedAt: null, endReason: null },
  ]);
});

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
    const stored = await orm.select().from(sandboxes).orderBy(sandboxes.id);
    const jobs = () => orm.execute(sql`select id from pgboss.job order by id`).then((r) => r.rows);
    const queued = await jobs();
    await expect(
      live.service.start(live.agent, { ...demoSandbox, replaceRunId }),
    ).rejects.toMatchObject(busy);
    expect(await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id)).toEqual(before);
    expect(await orm.select().from(sandboxes).orderBy(sandboxes.id)).toEqual(stored);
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

test.for(["update", "owner restart"] as const)(
  "%s prepares fresh migration evidence for the same build",
  async (action, { live, orm }) => {
    const image = "sha256:" + "1".repeat(64);
    const candidate = await storedCandidate(live);
    const { claim, service, control, receipt } = await claimFreshPackageRun(live, image, {
      candidate,
    });
    const input = { sandboxId: claim.sandboxId };
    let generation = receipt.preparationGeneration;
    await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
    await control.reportRunState(SYSTEM, claim.credential, {
      state: "READY",
      releaseIdentity: image,
    });
    if (action === "owner restart") await service.stop(live.owner, input);

    for (let attempt = 0; attempt < (action === "update" ? 2 : 1); attempt++) {
      const next =
        action === "update"
          ? await service.update(live.agent, { ...input, packageIds: [candidate.id] })
          : await service.startStored(live.owner, input);
      await service.prepareRun(SYSTEM, next.runId);
      const run = () => orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, next.runId));
      const [prepared] = await run();
      expect(prepared!.migrationWitness).toMatchObject({ state: "PREPARED" });
      const fresh = await control.claim(SYSTEM, "AGENT", image);
      expect(fresh!.migrationWitness!.preparationGeneration).not.toBe(generation);
      generation = fresh!.migrationWitness!.preparationGeneration;
      expect(
        await control.acknowledgeMigration(SYSTEM, fresh!.credential, {
          ...receipt,
          ...fresh!.migrationWitness,
          runId: next.runId,
        }),
      ).toBe(true);
      const [acknowledged] = await run();
      expect(acknowledged!.buildDigest).toBe(receipt.buildDigest);
      expect(hasCurrentMigrationWitness(acknowledged!)).toBe(true);
      await control.reportRunState(SYSTEM, fresh!.credential, {
        state: "READY",
        releaseIdentity: image,
      });
      expect(await service.status(live.agent, input)).toMatchObject({
        sandboxes: [{ run: { runId: next.runId } }],
      });
    }
  },
);

test("a second start overwrites the person's preview name and starting data", async ({
  live,
  orm,
}) => {
  const first = await live.start();
  const next = await live.service.start(live.agent, {
    ...demoSandbox,
    name: "Avery Stone",
    startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
  });
  expect(next.sandboxId).toBe(first.sandboxId);
  expect(next.runId).not.toBe(first.runId);
  expect(
    await orm.select().from(sandboxes).where(eq(sandboxes.createdBy, live.owner.user!.userId)),
  ).toMatchObject([
    { id: first.sandboxId, name: "Avery Stone", startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE" },
  ]);
});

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

test("an update with an edited migration prepares the new package without a reset", async ({
  live,
  orm,
}) => {
  using original = buildExampleVersion({ version: "0.1.0" });
  using edited = buildExampleVersion({ version: "0.1.1", editAppliedMigration: true });
  const first = await storeExamplePackage(orm, live, {
    bytes: readFileSync(original.path),
    digest: original.digest,
    version: "0.1.0",
  });
  const changed = await storeExamplePackage(orm, live, {
    bytes: readFileSync(edited.path),
    digest: edited.digest,
    version: "0.1.1",
  });
  const image = "sha256:" + "1".repeat(64);
  const { claim, service, control } = await claimFreshPackageRun(live, image, {
    candidate: { id: first.packageId, digest: first.digest },
  });
  const next = await service.update(live.agent, {
    sandboxId: claim.sandboxId,
    packageIds: [changed.packageId],
  });
  await service.prepareRun(SYSTEM, next.runId);
  const fresh = await control.claim(SYSTEM, "AGENT", image);
  expect(fresh).toMatchObject({
    id: next.runId,
    build: { packages: [edited.digest] },
    migrationWitness: { preparationGeneration: expect.any(String) as string },
  });
  expect(fresh!.migrationWitness!.preparationGeneration).not.toBe(
    claim.migrationWitness!.preparationGeneration,
  );
}, 60_000);

/**
 * This agent's preview with its run ended, and another person's sandbox holding the slot with a run
 * that failed without ending, as a failed preparation can leave it.
 */
async function failedRunHeldByAnotherPerson(live: SandboxLive, orm: Orm) {
  const first = await live.start();
  await live.end(first.runId);
  const [sandbox] = await orm.select().from(sandboxes).where(eq(sandboxes.id, first.sandboxId));
  const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, first.runId));
  const otherSandboxId = randomUUID();
  const otherRunId = randomUUID();
  await orm.insert(sandboxes).values({ ...sandbox!, id: otherSandboxId, createdBy: randomUUID() });
  await orm.insert(sandboxRuns).values({
    ...run!,
    id: otherRunId,
    sandboxId: otherSandboxId,
    state: "FAILED",
    startedAt: new Date("2026-01-01T00:00:00Z"),
    endedAt: null,
    endReason: null,
    credentialHash: null,
  });
  return { first, otherRunId };
}

async function runRows(orm: Orm, runId: string) {
  return orm
    .select({ state: sandboxRuns.state, endedAt: sandboxRuns.endedAt, endReason: sandboxRuns.endReason })
    .from(sandboxRuns)
    .where(eq(sandboxRuns.id, runId));
}
