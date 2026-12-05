import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import {
  createSandboxService,
  demoSandbox,
  expect,
  sandboxControlSocket,
  sandboxes,
  sandboxRuns,
  sandboxTest as test,
  SYSTEM,
  type SandboxLive,
} from "#test/support";

test("refuses missing, unknown and wrong-purpose control credentials uniformly", async ({
  live,
}) => {
  const channel = await sandboxControlSocket(live);
  const slot = await channel.createSlotCredential();
  const { runId } = await live.start();
  await live.prepare(runId);
  const run = await channel.claim(slot);
  for (const credential of [undefined, "unknown", run!.credential]) {
    expect(await channel.transport.send({ method: "POST", path: "/v1/claim", credential })).toEqual(
      { status: 401, body: {} },
    );
  }
  for (const credential of [undefined, "unknown", slot]) {
    for (const request of [
      { method: "GET", path: "/v1/run" },
      { method: "GET", path: "/v1/run/secrets" },
      { method: "POST", path: "/v1/run/state", body: { state: "READY" } },
    ] as const) {
      expect(await channel.transport.send({ ...request, credential })).toEqual({
        status: 401,
        body: {},
      });
    }
  }
});

test("claim over the private socket stores only the new credential's hash", async ({
  live,
  orm,
}) => {
  const { channel, slot, run } = await claimPrepared(live);
  expect((await stat(channel.socketPath)).mode & 0o777).toBe(0o660);
  expect(run).toMatchObject({
    name: demoSandbox.name,
    build: { release: live.dependencies.release, packages: [] },
  });
  const next = await channel.claim(slot);
  expect(next).toMatchObject({ id: run.id, sandboxId: run.sandboxId });
  expect(next!.credential === run.credential).toBe(false);
  const [row] = await orm.select({ hash: sandboxRuns.credentialHash }).from(sandboxRuns);
  expect(row!.hash === createHash("sha256").update(next!.credential).digest("hex")).toBe(true);
  expect(
    await channel.transport.send({ method: "GET", path: "/v1/run", credential: run.credential }),
  ).toEqual({ status: 401, body: {} });
});

test("a run credential reads only its own sandbox secrets", async ({ live, orm }) => {
  const { channel, slot, run } = await claimPrepared(live);
  const read = (credential: string) =>
    channel.transport.send({ method: "GET", path: "/v1/run/secrets", credential });
  const first = await read(run.credential);
  expect(first.status).toBe(200);
  expect(Object.keys(first.body as object).sort()).toEqual(["databaseUrl", "sandboxKey"]);
  await live.end(run.id);
  const next = await live.start();
  await live.prepare(next.runId);
  const second = await channel.claim(slot);
  const current = await read(second!.credential);
  expect(current.status).toBe(200);
  for (const [sandboxId, response] of [
    [run.sandboxId, first],
    [next.sandboxId, current],
  ] as const) {
    const [row] = await orm
      .select({ secrets: sandboxes.secrets })
      .from(sandboxes)
      .where(eq(sandboxes.id, sandboxId));
    const saved = JSON.parse(live.dependencies.secretBox.decrypt(row!.secrets)) as {
      databasePassword: string;
      sandboxKey: string;
    };
    const returned = response.body as { databaseUrl: string; sandboxKey: string };
    expect(
      returned.databaseUrl ===
        live.dependencies.databases.roleUrl(sandboxId, saved.databasePassword),
    ).toBe(true);
    expect(returned.sandboxKey === saved.sandboxKey).toBe(true);
  }
  expect(await read(run.credential)).toEqual({ status: 401, body: {} });
});

test("repeating a ready report keeps the run ready", async ({ live }) => {
  const { channel, run } = await claimPrepared(live);
  for (let report = 0; report < 2; report++) {
    const ready = await channel.transport.send({
      method: "POST",
      path: "/v1/run/state",
      credential: run.credential,
      body: { state: "READY" },
    });
    expect(ready.status).toBe(200);
    expect(
      await channel.transport.send({ method: "GET", path: "/v1/run", credential: run.credential }),
    ).toEqual({ status: 200, body: { state: "READY" } });
  }
});

test("ending a run revokes its secrets and heartbeat and prevents a late ready report", async ({
  live,
  orm,
}) => {
  const { channel, slot, run } = await claimPrepared(live);
  await live.end(run.id);
  for (const path of ["/v1/run", "/v1/run/secrets"]) {
    expect(
      await channel.transport.send({ method: "GET", path, credential: run.credential }),
    ).toEqual({ status: 401, body: {} });
  }
  expect(
    await channel.transport.send({
      method: "POST",
      path: "/v1/run/state",
      credential: run.credential,
      body: { state: "READY" },
    }),
  ).toEqual({ status: 401, body: {} });
  expect(await channel.claim(slot)).toBeNull();
  expect(
    await orm
      .select({ credentialHash: sandboxRuns.credentialHash, state: sandboxRuns.state })
      .from(sandboxRuns)
      .where(eq(sandboxRuns.id, run.id)),
  ).toEqual([{ state: "ENDED", credentialHash: null }]);
});

test("a failed end-login job retries after the credential has already been revoked", async ({
  live,
  orm,
}) => {
  const { channel, run } = await claimPrepared(live);
  const databases = live.dependencies.databases;
  let first = true;
  const service = createSandboxService({
    ...live.dependencies,
    databases: {
      ...databases,
      endLogin: async (id) => {
        if (first) {
          first = false;
          throw new Error("Database unavailable");
        }
        await databases.endLogin(id);
      },
    },
  });
  await live.end(run.id);
  await expect(service.endLogin(SYSTEM, run.sandboxId)).rejects.toThrow("Database unavailable");
  expect(
    await channel.transport.send({ method: "GET", path: "/v1/run", credential: run.credential }),
  ).toEqual({ status: 401, body: {} });
  await service.endLogin(SYSTEM, run.sandboxId);
  const role = new URL(databases.roleUrl(run.sandboxId, "test")).username;
  expect(
    (await orm.execute(sql`select rolcanlogin from pg_roles where rolname=${role}`)).rows,
  ).toEqual([{ rolcanlogin: false }]);
});

async function claimPrepared(live: SandboxLive) {
  const channel = await sandboxControlSocket(live),
    slot = await channel.createSlotCredential();
  const { runId, sandboxId } = await live.start();
  await live.prepare(runId);
  const run = await channel.claim(slot);
  if (run?.id !== runId || run.sandboxId !== sandboxId)
    throw new Error("Expected the prepared run");
  return { channel, slot, run };
}
