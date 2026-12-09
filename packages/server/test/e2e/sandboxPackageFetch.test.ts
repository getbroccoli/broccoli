import { ormOf } from "@getbroccoli/sdk/db";
import { get, type IncomingMessage } from "node:http";
import { buffer } from "node:stream/consumers";
import { sql } from "drizzle-orm";
import { join } from "node:path";
import { it, onTestFinished } from "vitest";
import { lockWait, unixSocketControlTransport } from "@getbroccoli/api/testing";
import {
  dedicatedSandboxService,
  demoSandbox,
  expect,
  sandboxControlSocket,
  sandboxTest,
  storeSandboxExample,
  tempSandboxFolder,
  type SandboxLive,
} from "#test/support";

async function claimExample(live: SandboxLive) {
  const example = await storeSandboxExample(live);
  const service = dedicatedSandboxService(live);
  const { runId, sandboxId } = await service.start(live.agent, {
    ...demoSandbox,
    packageIds: [example.packageId],
  });
  await live.prepare(runId);
  const channel = await sandboxControlSocket(live, undefined, true);
  const run = await channel.claim(await channel.createSlotCredential());
  if (!run || run.id !== runId) throw new Error("Expected the prepared Example run");
  return {
    example,
    run,
    channel,
    service,
    sandboxId,
    path: "/v1/run/packages/" + example.entry.digest,
  };
}
const test = sandboxTest.extend<{ claimed: Awaited<ReturnType<typeof claimExample>> }>({
  claimed: async ({ live }, use) => use(await claimExample(live)),
});

test("claim lists the packages of the run", ({ claimed }) => {
  expect(claimed.run.packages).toEqual([claimed.example.entry]);
});

test("the run receives the archived bytes unchanged as an octet stream", async ({ claimed }) => {
  const { channel, path, run, example } = claimed;
  const response = await new Promise<IncomingMessage>((resolve, reject) =>
    get(
      {
        socketPath: channel.socketPath,
        path,
        headers: { authorization: `Bearer ${run.credential}` },
      },
      resolve,
    ).once("error", reject),
  );
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toBe("application/octet-stream");
  expect(await buffer(response)).toEqual(example.bytes);
  expect(await channel.transport.fetchBytes({ path, credential: run.credential })).toEqual({
    status: 200,
    bytes: example.bytes,
  });
});

test("a package stored outside the build returns 404", async ({ live, claimed }) => {
  const other = await storeSandboxExample(live, "0.1.1");
  expect(
    await claimed.channel.transport.send({
      method: "GET",
      credential: claimed.run.credential,
      path: "/v1/run/packages/" + other.entry.digest,
    }),
  ).toEqual({ status: 404, body: {} });
});

test("a malformed digest returns 404 even without a credential", async ({ claimed }) => {
  expect(
    await claimed.channel.transport.send({
      method: "GET",
      path: "/v1/run/packages/sha256:" + "A".repeat(64),
    }),
  ).toEqual({ status: 404, body: {} });
});

test.for(["missing", "unknown", "ended", "updated"] as const)(
  "refuses package fetch with a %s run credential",
  async (kind, { live, claimed }) => {
    const { channel, run, service, sandboxId } = claimed;
    let path = claimed.path;
    if (kind === "ended") await live.end(run.id);
    if (kind === "updated") {
      const next = await storeSandboxExample(live, "0.1.1");
      await service.update(live.agent, { sandboxId, packageIds: [next.packageId] });
      path = "/v1/run/packages/" + next.entry.digest;
    }
    const credential =
      kind === "missing" ? undefined : kind === "unknown" ? "unknown" : run.credential;
    expect(await channel.transport.send({ method: "GET", path, credential })).toEqual({
      status: 401,
      body: {},
    });
  },
);

test("a run ended during the file read receives a refusal without package bytes", async ({
  live,
  orm,
  claimed,
}) => {
  const { channel, run, path } = claimed;
  const latch = lockWait(orm);
  const [ended, response] = await latch.during(
    live.dependencies.transact(async (tx) => {
      await ormOf(tx).execute(sql`lock table files in access exclusive mode`);
      await latch.hold(tx);
      await live.end(run.id);
    }),
    () => channel.transport.send({ method: "GET", path, credential: run.credential }),
  );
  if (ended.status === "rejected") throw ended.reason;
  expect(response).toEqual({ status: "fulfilled", value: { status: 401, body: {} } });
});

it("the byte transport accepts 16 MiB and refuses the next byte", async () => {
  const transport = unixSocketControlTransport(join(await tempSandboxFolder(), "limit.sock"));
  const limit = 16 * 1024 * 1024;
  const server = await transport.serve((request, response) => {
    response.writeHead(200, { "content-type": "application/octet-stream" });
    response.write(Buffer.alloc(limit));
    response.end(request.url === "/over" ? Buffer.alloc(1) : undefined);
  });
  onTestFinished(() => server.close());
  const accepted = await transport.fetchBytes({ path: "/at-limit", credential: "run" });
  expect(accepted.status).toBe(200);
  expect(accepted.bytes.length).toBe(limit);
  await expect(transport.fetchBytes({ path: "/over", credential: "run" })).rejects.toThrow();
});
