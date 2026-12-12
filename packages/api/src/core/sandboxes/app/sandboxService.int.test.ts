import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ormOf } from "@getbroccoli/sdk/db";
import { sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  confirmedBuild,
  seedBuildApproval,
  UploadLinkRefused,
  lockWait,
  modulePackages,
  storedFileIds,
  type SandboxLive,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  SYSTEM,
  TEST_SECRET_BOX,
  uploadTicket,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Package the trusted Example fixture used by sandbox integration tests.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";
import { buildDigest } from "../domain";

test("reserves sandbox development for the owner", async ({ live }) => {
  await expect(live.service.start(ADMIN, demoSandbox)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner can develop modules.",
  });
});

test("requires an agent connection in the agent slot", async ({ live }) => {
  await expect(live.service.start(live.owner, demoSandbox)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only an agent can start a sandbox in the agent slot.",
  });
});

test("requires the agent's write scope", async ({ live }) => {
  const agent = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { id: live.agent.agentConnection!.id, scopes: new Set(["broccoli:read"]) },
  });
  await expect(live.service.start(agent, demoSandbox)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("refuses a start while acting as someone else", async ({ live }) => {
  const agent = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    actor: ADMIN.user,
    agentConnection: live.agent.agentConnection,
  });
  await expect(live.service.start(agent, demoSandbox)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("refuses MASKED_SNAPSHOT as starting data", async ({ live, orm }) => {
  await expect(
    live.service.start(live.agent, { ...demoSandbox, startingData: "MASKED_SNAPSHOT" }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message:
      "Only demo data, live settings with demo people or a copy of live are available as starting data.",
  });
  expect(await orm.select().from(sandboxes)).toEqual([]);
  expect(await orm.select().from(sandboxRuns)).toEqual([]);
  expect(
    (await orm.execute(sql`select id from pgboss.job where name='sandboxes.prepareRun'`)).rows,
  ).toEqual([]);
});

test("records the requested build, starter and encrypted sandbox secrets at start", async ({
  live,
  orm,
}) => {
  const now = new Date("2026-01-15T10:00:00Z");
  const service = createSandboxService({ ...live.dependencies, clock: () => now });
  const { runId, sandboxId } = await service.start(live.agent, demoSandbox);
  const stored = await orm.select().from(sandboxes);
  const [sandbox] = stored;
  const build = { release: live.dependencies.release, packages: [] };
  const userId = live.owner.user!.userId;
  const digest = buildDigest(build);
  expect(stored).toEqual([
    {
      id: sandboxId,
      name: demoSandbox.name,
      startingData: demoSandbox.startingData,
      slot: demoSandbox.slot,
      createdBy: userId,
      build,
      buildDigest: digest,
      readyDigest: null,
      readyNote: null,
      readyAt: null,
      preparedAt: null,
      lastUsedAt: now,
      secrets: sandbox!.secrets,
    },
  ]);
  expect(await orm.select().from(sandboxRuns)).toEqual([
    {
      id: runId,
      sandboxId,
      slot: "AGENT",
      startedBy: userId,
      viaAgentConnection: live.agent.agentConnection!.id,
      build,
      buildDigest: digest,
      attestedReleaseIdentity: null,
      baseBuildDigest: null,
      baseReleasedBuildId: null,
      migrationWitness: null,
      state: "PREPARING",
      startingDatabase: "FRESH_DATABASE",
      endedAt: null,
      endReason: null,
      migrations: null,
      credentialHash: null,
      startedAt: now,
    },
  ]);
  const secrets = JSON.parse(TEST_SECRET_BOX.decrypt(sandbox!.secrets)) as {
    databasePassword: string;
    sandboxKey: string;
  };
  expect(Object.keys(secrets).sort()).toEqual(["databasePassword", "sandboxKey"]);
  for (const value of [secrets.databasePassword, secrets.sandboxKey]) {
    expect(Buffer.from(value, "base64url")).toHaveLength(32);
    expect(sandbox!.secrets.includes(value)).toBe(false);
  }
});

test("stores only the sandbox fields needed between runs", async ({ orm }) => {
  const result = await orm.execute<{ column_name: string }>(
    sql`select column_name from information_schema.columns where table_schema='public' and table_name='sandboxes' order by column_name`,
  );
  expect(result.rows.map((row) => row.column_name)).toEqual([
    "build",
    "build_digest",
    "created_by",
    "id",
    "last_used_at",
    "name",
    "prepared_at",
    "ready_at",
    "ready_digest",
    "ready_note",
    "secrets",
    "slot",
    "starting_data",
  ]);
});

test("rolling back a start also rolls back its job", async ({ live, orm, transact }) => {
  const rollback = new Error("Roll back the start");
  const service = createSandboxService({
    ...live.dependencies,
    transact: (work) =>
      transact(async (tx) => {
        await work(tx);
        throw rollback;
      }),
  });
  await expect(service.start(live.agent, demoSandbox)).rejects.toBe(rollback);
  expect(await orm.select().from(sandboxRuns)).toEqual([]);
  expect(await orm.select().from(sandboxes)).toEqual([]);
  expect(
    (await orm.execute(sql`select id from pgboss.job where name='sandboxes.prepareRun'`)).rows,
  ).toEqual([]);
});

test("opens only a ready sandbox", async ({ live }) => {
  const { sandboxId } = await live.start();
  await expect(
    live.service.openTicket(live.owner, { sandboxId }, () =>
      Promise.resolve("https://hr.example.com"),
    ),
  ).rejects.toMatchObject({ code: "CONFLICT", message: "The sandbox isn't running yet." });
});

test("ending a run announces run_ended after commit", async ({ live }) => {
  const { runId } = await live.start();

  await live.end(runId);

  expect(live.events).toEqual([{ type: "sandboxes.run_ended", payload: { runId, slot: "AGENT" } }]);
});

test("ending an ended run announces nothing", async ({ live }) => {
  const { runId } = await live.start();
  await live.end(runId);
  const before = [...live.events];

  await live.end(runId);

  expect(live.events).toEqual(before);
});

test("a READY report announces run_ready", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");

  const accepted = await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" });

  expect(accepted).toBe(true);
  expect(live.events).toEqual([{ type: "sandboxes.run_ready", payload: { runId, slot: "AGENT" } }]);
});

test("a READY report for an ended run announces nothing", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  await live.end(runId);
  const before = [...live.events];

  const accepted = await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" });

  expect(accepted).toBe(false);
  expect(live.events).toEqual(before);
});

test("only the owner can open a ready sandbox", async ({ live }) => {
  const { sandboxId, runId } = await live.start();
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" });
  await expect(
    live.service.openTicket(ADMIN, { sandboxId }, () => Promise.resolve("https://hr.example.com")),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "Only the owner can develop modules." });
});

test("a ticket that expires while storage waits for its connection is refused", async ({
  live,
  orm,
  transact,
}) => {
  let now = new Date("2026-01-01T00:00:00Z");
  const { service, ticket } = await uploadTicket(live, () => now);
  using archive = buildExampleVersion({ version: "0.1.0" });
  const bytes = readFileSync(archive.path);
  const latch = lockWait(orm);
  const [held, stored] = await latch.during(
    transact(async (tx) => {
      await ormOf(tx).execute(sql`select id from "user" where id = ${ticket.userId} for update`);
      await latch.hold(tx);
      now = new Date(ticket.expiresAt.getTime() + 1);
    }),
    () => service.storeUpload(live.agent, { ticket, bytes }),
  );
  if (held.status === "rejected") throw held.reason;
  if (stored.status === "fulfilled") throw new Error("Stored a package after its ticket expired");
  expect(stored.reason).toBeInstanceOf(UploadLinkRefused);
  await expectNoUpload(live);
});

test("storage refuses a different connection's ticket before reading the package", async ({
  live,
}) => {
  const { service, ticket } = await uploadTicket(live);
  const other = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { ...live.agent.agentConnection!, id: randomUUID() },
  });
  await expect(
    service.storeUpload(other, { ticket, bytes: Buffer.from("unreadable package") }),
  ).rejects.toBeInstanceOf(UploadLinkRefused);
  await expectNoUpload(live);
});

test("shows the failed migration from the preview’s publish attempt", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  const failedMigration = {
    moduleId: "acme.example",
    journal: "example_migrations",
    migrations: ["0002_notes"],
    sqlState: "23505",
  };
  const version = { module: "acme.example", version: "0.1.2" };
  const failed = await seedBuildApproval(orm, [], {
    ...confirmedBuild(),
    ...version,
    testedInRun: runId,
    phase: "RELEASE_FAILED",
    failure: "MIGRATION_FAILED",
    failedMigration,
    releasedAt: null,
  });

  const status = await live.service.status(live.agent, { sandboxId });

  expect(status.sandboxes[0]?.lastPublish).toMatchObject({
    outcome: "PUBLISH_FAILED_AND_PUT_BACK",
    buildDigest: failed.buildDigest,
    ...version,
    failure: "MIGRATION_FAILED",
    failedMigration: { moduleId: failedMigration.moduleId, migrations: failedMigration.migrations },
  });
});

test("shows no publish outcome when the only attempt is from another person's preview", async ({
  live,
  orm,
  seed,
}) => {
  const other = await seed.user({ email: "avery.stone@example.com", name: "Avery Stone" });
  const foreign = await live.start();
  await live.end(foreign.runId);
  await orm.execute(
    sql`update sandboxes set created_by = ${other.id} where id = ${foreign.sandboxId}`,
  );
  const { sandboxId } = await live.start();
  await seedBuildApproval(orm, [], { ...confirmedBuild(), testedInRun: foreign.runId });

  const status = await live.service.status(live.agent, { sandboxId });

  expect(status.sandboxes[0]?.lastPublish).toBeNull();
});

async function expectNoUpload(live: SandboxLive) {
  const { orm } = live.dependencies;
  expect(await storedFileIds(orm)).toEqual([]);
  expect(await orm.select().from(modulePackages)).toEqual([]);
  expect((await orm.execute(sql`select jti from managed_ticket`)).rows).toEqual([]);
}
