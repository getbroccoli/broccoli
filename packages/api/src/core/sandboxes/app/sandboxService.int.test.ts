import { sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import {
  ADMIN,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxTest as test,
  SYSTEM,
  TEST_SECRET_BOX,
} from "#test/support";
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

test.for(["LIVE_SETTINGS_WITH_DEMO_PEOPLE", "MASKED_SNAPSHOT", "FULL_SNAPSHOT"] as const)(
  "refuses %s as starting data",
  async (startingData, { live }) => {
    await expect(
      live.service.start(live.agent, { ...demoSandbox, startingData }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Only demo data is available as starting data.",
    });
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
      ...demoSandbox,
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

  const accepted = await live.control.reportRunState(SYSTEM, "AGENT", run!.credential, {
    state: "READY",
  });

  expect(accepted).toBe(true);
  expect(live.events).toEqual([{ type: "sandboxes.run_ready", payload: { runId, slot: "AGENT" } }]);
});

test("a READY report for an ended run announces nothing", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  await live.end(runId);
  const before = [...live.events];

  const accepted = await live.control.reportRunState(SYSTEM, "AGENT", run!.credential, {
    state: "READY",
  });

  expect(accepted).toBe(false);
  expect(live.events).toEqual(before);
});

test("only the owner can open a ready sandbox", async ({ live }) => {
  const { sandboxId, runId } = await live.start();
  await live.prepare(runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, "AGENT", run!.credential, { state: "READY" });
  await expect(
    live.service.openTicket(ADMIN, { sandboxId }, () => Promise.resolve("https://hr.example.com")),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "Only the owner can develop modules." });
});

const people = { ...demoSandbox, name: "People demo", slot: "PEOPLE" } as const;
const liveOrigin = () => Promise.resolve("https://hr.example.com");

test("an owner reserves the people slot and queues preparation exactly once", async ({
  live,
  orm,
}) => {
  const { runId } = await live.service.start(live.owner, people);
  await expect(live.service.start(live.owner, people)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The people slot is busy; stop its sandbox first.",
  });
  expect(
    await orm.select({ id: sandboxRuns.id, state: sandboxRuns.state }).from(sandboxRuns),
  ).toEqual([{ id: runId, state: "PREPARING" }]);
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.prepareRun'`)).rows,
  ).toEqual([{ data: { runId } }]);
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

test("starting an agent sandbox leaves the people slot available", async ({ live }) => {
  await live.start();
  const ids = await live.service.start(live.owner, people);
  expect(await live.service.readRun(live.owner, ids.runId, liveOrigin)).toEqual({
    state: "PREPARING",
    endReason: null,
    slotUrl: "https://hr.example.com:8081",
  });
  await expect(live.service.openTicket(live.owner, ids, liveOrigin)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The sandbox isn't running yet.",
  });
});

test.for([undefined, "https://people.example.com"])(
  "opens the ready people sandbox at its advertised origin (override %s)",
  async (override, { live }) => {
    const service = createSandboxService({
      ...live.dependencies,
      sandboxUrls: override ? { PEOPLE: override } : {},
    });
    const ids = await service.start(live.owner, people);
    await live.prepare(ids.runId);
    const run = await live.control.claim(SYSTEM, "PEOPLE");
    expect(
      await live.control.reportRunState(SYSTEM, "PEOPLE", run!.credential, { state: "READY" }),
    ).toBe(true);
    const { url } = await service.openTicket(live.owner, ids, liveOrigin);
    const address = new URL(url);
    const origin = override ?? "https://hr.example.com:8081";
    expect(address.origin + address.pathname + address.search).toBe(origin + "/sign-in");
    expect(address.hash.length).toBeGreaterThan(1);
    const overview = await service.overview(live.owner, liveOrigin);
    expect(overview.slots.find((status) => status.slot === "PEOPLE")?.url).toBe(origin);
  },
);
