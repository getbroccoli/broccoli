import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ormOf } from "@getbroccoli/sdk/db";
import { sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  agentConnectionService,
  createModulePackageService,
  UploadLinkRefused,
  fileStorage,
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

test("reserves the people slot for a person session", async ({ live }) => {
  await expect(
    live.service.start(live.agent, { ...demoSandbox, slot: "PEOPLE" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only people can start a sandbox in the people slot.",
  });
});

test.for(["MASKED_SNAPSHOT", "FULL_SNAPSHOT"] as const)(
  "refuses %s as starting data",
  async (startingData, { live, orm }) => {
    await expect(
      live.service.start(live.agent, { ...demoSandbox, startingData }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Only demo data or live settings with demo people are available as starting data.",
    });
    expect(await orm.select().from(sandboxes)).toEqual([]);
    expect(await orm.select().from(sandboxRuns)).toEqual([]);
    expect(
      (await orm.execute(sql`select id from pgboss.job where name='sandboxes.prepareRun'`)).rows,
    ).toEqual([]);
  },
);

test("a second start leaves the occupied slot and its prepare job unchanged", async ({
  live,
  orm,
}) => {
  const { runId } = await live.start();
  const runs = await orm.select().from(sandboxRuns);
  await expect(live.start()).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The agent slot is busy; stop its sandbox first.",
  });
  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.prepareRun'`)).rows,
  ).toEqual([{ data: { runId } }]);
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

test("refuses different contents for the same module version and keeps the original package", async ({
  live,
  orm,
}) => {
  using original = buildExampleVersion({ version: "0.1.1" });
  using changed = buildExampleVersion({ version: "0.1.1", addMigration: true });
  const { service, ticket } = await uploadTicket(live);
  const { uploaded } = await service.storeUpload(live.agent, {
    ticket,
    bytes: readFileSync(original.path),
  });
  const next = await uploadTicket(live);

  await expect(
    service.storeUpload(live.agent, { ticket: next.ticket, bytes: readFileSync(changed.path) }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "acme.example 0.1.1 already exists with different contents. Raise the version.",
  });
  expect(await orm.select({ id: modulePackages.id }).from(modulePackages)).toEqual([
    { id: uploaded.packageId },
  ]);
});

test("accepts the same bytes again and returns the existing package", async ({ live }) => {
  using archive = buildExampleVersion({ version: "0.1.1" });
  const bytes = readFileSync(archive.path);
  const { service, ticket } = await uploadTicket(live);
  const { uploaded } = await service.storeUpload(live.agent, { ticket, bytes });
  const next = await uploadTicket(live);

  const repeated = await service.storeUpload(live.agent, { ticket: next.ticket, bytes });

  expect(repeated).toEqual({ uploaded, created: false });
});

async function uploadTicket(live: SandboxLive, clock = () => new Date()) {
  const { orm } = live.dependencies;
  const connectionId = live.agent.agentConnection!.id;
  const { rows } = await orm.execute<{ client_id: string }>(sql`
    update oauth_consent set scopes = array['broccoli:read','broccoli:write']
    where id = ${connectionId} returning client_id`);
  const service = createModulePackageService({
    ...live.dependencies,
    files: fileStorage,
    connections: agentConnectionService(orm),
    uploadKey: () => Promise.resolve(Buffer.alloc(32, 1).toString("base64url")),
    clock,
  });
  const link = await service.issueUploadLink(live.agent, {
    origin: "http://localhost",
    clientId: rows[0]!.client_id,
  });
  const token = /\\n' '([^']+)' \| curl/.exec(link.command)?.[1];
  if (!token) throw new Error("Missing upload ticket");
  const ticket = await service.readUploadTicket(token);
  if (!ticket) throw new Error("Expected a valid upload ticket");
  return { service, ticket };
}

async function expectNoUpload(live: SandboxLive) {
  const { orm } = live.dependencies;
  expect(await storedFileIds(orm)).toEqual([]);
  expect(await orm.select().from(modulePackages)).toEqual([]);
  expect((await orm.execute(sql`select jti from managed_ticket`)).rows).toEqual([]);
}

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
