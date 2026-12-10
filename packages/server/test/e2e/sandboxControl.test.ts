import { request } from "node:http";
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { lockWait } from "@getbroccoli/api/testing";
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
  const { channel, slot, run } = await claimPrepared(live);
  for (const credential of [undefined, "unknown", run.credential]) {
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
    packages: [],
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
  const { channel, run, report } = await claimPrepared(live);
  for (let i = 0; i < 2; i++) {
    const ready = await report({ state: "READY" });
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
  const { channel, slot, run, report } = await claimPrepared(live);
  await live.end(run.id);
  for (const path of ["/v1/run", "/v1/run/secrets"]) {
    expect(
      await channel.transport.send({ method: "GET", path, credential: run.credential }),
    ).toEqual({ status: 401, body: {} });
  }
  expect(await report({ state: "READY" })).toEqual({ status: 401, body: {} });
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
  const report = (body: Record<string, unknown>) =>
    channel.transport.send({
      method: "POST",
      path: "/v1/run/state",
      credential: run.credential,
      body,
    });
  return { channel, slot, run, report };
}

test.for([
  [
    "33 journals",
    { journals: Array.from({ length: 33 }, (_, i) => ({ journal: "journal_" + i, applied: 0 })) },
  ],
  ["a journal starting with a number", { journals: [{ journal: "1journal", applied: 1 }] }],
  ["a 64-character journal", { journals: [{ journal: "a".repeat(64), applied: 1 }] }],
  ["a negative count", { journals: [{ journal: "core", applied: -1 }] }],
  ["a fractional count", { journals: [{ journal: "core", applied: 0.5 }] }],
  ["a count above 100000", { journals: [{ journal: "core", applied: 100001 }] }],
  [
    "an invalid differs name",
    { state: "FAILED", failure: "APPLIED_MIGRATION_DIFFERS", differs: "two words" },
  ],
] as const)("refuses %s without changing the run", async ([, fields], { live, orm }) => {
  const { report } = await claimPrepared(live);
  const before = await orm.select().from(sandboxRuns);
  const response = await report({ state: "READY", ...fields });
  expect(response).toEqual({ status: 400, body: {} });
  expect(await orm.select().from(sandboxRuns)).toEqual(before);
});

test("accepts a 16384-byte state report and refuses the next byte", async ({ live, orm }) => {
  const { channel, run } = await claimPrepared(live);
  const before = await orm.select().from(sandboxRuns);
  const body = JSON.stringify({
    state: "READY",
    journals: [{ journal: "a".repeat(63), applied: 100000 }],
  });
  expect(
    await postControlBody(channel.socketPath, "/v1/run/state", run.credential, body.padEnd(16_385)),
  ).toBe(400);
  expect(await orm.select().from(sandboxRuns)).toEqual(before);
  expect(
    await postControlBody(channel.socketPath, "/v1/run/state", run.credential, body.padEnd(16_384)),
  ).toBe(200);
  expect(await orm.select({ migrations: sandboxRuns.migrations }).from(sandboxRuns)).toEqual([
    {
      migrations: {
        releaseStep: "APPLIED",
        journals: [{ journal: "a".repeat(63), applied: 100000 }],
      },
    },
  ]);
});

test("a claim keeps the smaller control body limit", async ({ live, orm }) => {
  const { channel, slot } = await claimPrepared(live);
  const before = await orm.select().from(sandboxRuns);
  expect(await postControlBody(channel.socketPath, "/v1/claim", slot, "{}".padEnd(1025))).toBe(400);
  expect(await orm.select().from(sandboxRuns)).toEqual(before);
});

test("a FAILED report waiting for an end that commits first gets 401", async ({
  live,
  orm,
  transact,
}) => {
  const { report, run } = await claimPrepared(live);
  const latch = lockWait(orm);
  const ending = createSandboxService({
    ...live.dependencies,
    transact: latch.beforeCommit(transact),
  });
  const [end, late] = await latch.during(
    ending.end(live.owner, { runId: run.id, reason: "STOPPED_BY_PERSON" }),
    () => report({ state: "FAILED", failure: "START_FAILED" }),
  );
  if (end.status === "rejected") throw end.reason;
  expect(late).toEqual({ status: "fulfilled", value: { status: 401, body: {} } });
});

test.for(["end", "update", "replace"] as const)(
  "late state reports after %s leave all runs unchanged",
  async (action, { live, orm }) => {
    const { report, run } = await claimPrepared(live);
    if (action === "end") await live.end(run.id);
    if (action === "update")
      await live.service.update(live.agent, { sandboxId: run.sandboxId, packageIds: [] });
    if (action === "replace")
      await live.service.start(live.agent, { ...demoSandbox, replaceRunId: run.id });
    const read = () => orm.select().from(sandboxRuns).orderBy(sandboxRuns.id);
    const before = await read();
    for (const fields of [{ state: "READY" }, { state: "FAILED", failure: "START_FAILED" }]) {
      const response = await report({ ...fields, journals: [{ journal: "core", applied: 2 }] });
      expect(response).toEqual({ status: 401, body: {} });
      expect(await read()).toEqual(before);
    }
  },
);

test("a changed applied migration appears in status with the reset guidance", async ({ live }) => {
  const { report, run } = await claimPrepared(live);
  const journals = [{ journal: "core", applied: 2 }];
  const response = await report({
    state: "FAILED",
    failure: "APPLIED_MIGRATION_DIFFERS",
    journals,
    differs: "core",
  });
  expect(response.status).toBe(200);
  expect(await live.service.status(live.agent, { sandboxId: run.sandboxId })).toMatchObject({
    sandboxes: [
      {
        run: {
          runId: run.id,
          state: "FAILED",
          migrations: { releaseStep: "APPLIED_MIGRATION_DIFFERS", journals, differs: "core" },
          guidance:
            "This sandbox's database applied a migration this build changed or no longer has. Use sandbox_reset to replace its data using its stored starting-data choice.",
        },
      },
    ],
  });
});

function postControlBody(socketPath: string, path: string, credential: string, body: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const call = request(
      {
        socketPath,
        path,
        method: "POST",
        headers: { authorization: "Bearer " + credential, "content-type": "application/json" },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
        res.on("error", reject);
      },
    );
    call.on("error", reject).end(body);
  });
}
