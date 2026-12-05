import { access, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { connect, createServer, type Socket } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { onTestFinished } from "vitest";
import { selfHostedSlots, type SelfHostedSlot } from "@broccoli/api";

import {
  demoSandbox,
  sandboxTest,
  unixSocketControlTransport,
  expect,
  freePort,
  preparedSandboxTest as test,
  startTestBroccoliServer,
  SYSTEM,
  tempSandboxFolder,
  waitForStartup,
} from "#test/support";

test("ending a run in live closes the slot port's open and new connections without a runner", async ({
  databaseUrl,
  live,
  prepared,
}) => {
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(
    await live.control.reportRunState(SYSTEM, "AGENT", run!.credential, { state: "READY" }),
  ).toBe(true);

  const slotFolder = await tempSandboxFolder();
  await listenForEcho(join(slotFolder, "ingress.sock"));
  const port = await freePort();
  const slot = selfHostedSlots({
    slots: [{ slot: "AGENT", slotFolder, port }],
    sandboxUrls: {},
    release: live.dependencies.release,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let sandboxes!: typeof live.service;
  const server = await startTestBroccoliServer(databaseUrl, {
    slots: (core) => {
      const composed = slot(core);
      sandboxes = composed.sandboxes;
      return composed;
    },
  });
  onTestFinished(() => server.stop());
  await waitForStartup(server);
  const browser = connect(port, "127.0.0.1");
  const byte = Buffer.from([0xa5]);
  browser.write(byte);
  expect(await once(browser, "data")).toEqual([byte]);
  const closed = once(browser, "close");

  await sandboxes.end(live.owner, { runId: prepared.runId, reason: "STOPPED_BY_PERSON" });

  await closed;
  expect(await buffer(connect(port, "127.0.0.1"))).toHaveLength(0);
});

sandboxTest.for([[], ["PEOPLE"], ["AGENT"], ["AGENT", "PEOPLE"]] as const)(
  "serves only configured slots %j until shutdown",
  async (configured, { databaseUrl, live }) => {
    const candidates = [];
    for (const slot of ["AGENT", "PEOPLE"] as const) {
      candidates.push({ slot, slotFolder: await tempSandboxFolder(), port: await freePort() });
    }
    const slots = candidates.filter((s) => configured.some((name) => name === s.slot));
    let sandboxes!: typeof live.service;
    const compose = selfHostedSlots({
      slots,
      release: "1.0",
      sandboxUrls: {},
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    const server = await startTestBroccoliServer(databaseUrl, {
      slots: (core) => {
        const composed = compose(core);
        sandboxes = composed.sandboxes;
        return composed;
      },
    });
    try {
      expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
      const overview = await sandboxes.overview(live.owner, () =>
        Promise.resolve("https://hr.example.com"),
      );
      for (const candidate of candidates) {
        const active = slots.includes(candidate);
        expect(overview.slots.find((s) => s.slot === candidate.slot)?.readout).toBe(
          active ? "RUNNER_NOT_CONNECTED" : "SLOT_NOT_SET_UP",
        );
        const socket = join(candidate.slotFolder, "control.sock");
        if (active) {
          expect(
            (await unixSocketControlTransport(socket).send({ method: "POST", path: "/v1/claim" }))
              .status,
          ).toBe(401);
          expect(await buffer(connect(candidate.port, "127.0.0.1"))).toHaveLength(0);
        } else {
          await expect(access(socket)).rejects.toMatchObject({ code: "ENOENT" });
          await expect(buffer(connect(candidate.port, "127.0.0.1"))).rejects.toMatchObject({
            code: "ECONNREFUSED",
          });
        }
      }
    } finally {
      await server.stop();
    }
    for (const { port, slotFolder } of slots) {
      await expect(buffer(connect(port, "127.0.0.1"))).rejects.toMatchObject({
        code: "ECONNREFUSED",
      });
      await expect(
        unixSocketControlTransport(join(slotFolder, "control.sock")).send({
          method: "GET",
          path: "/v1/run",
        }),
      ).rejects.toMatchObject({ code: expect.stringMatching(/ENOENT|ECONNREFUSED/) as string });
    }
  },
);

sandboxTest(
  "contact, readiness and stop affect only the contacted slot",
  async ({ databaseUrl, live }) => {
    const slots: (SelfHostedSlot & { port: number })[] = [];
    for (const slot of ["AGENT", "PEOPLE"] as const) {
      const slotFolder = await tempSandboxFolder();
      await listenForEcho(join(slotFolder, "ingress.sock"));
      await writeFile(join(slotFolder, "slot-credential"), "synthetic-" + slot);
      slots.push({ slot, slotFolder, port: await freePort() });
    }
    const compose = selfHostedSlots({
      slots,
      release: "1.0",
      sandboxUrls: {},
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    let sandboxes!: typeof live.service;
    const server = await startTestBroccoliServer(databaseUrl, {
      slots: (core) => {
        const composed = compose(core);
        sandboxes = composed.sandboxes;
        // The test prepares each database on the checkout's Postgres.
        return { ...composed, jobs: {} };
      },
    });
    onTestFinished(() => server.stop());
    expect((await waitForStartup(server)).httpStatus).toBe(200);
    const readouts = async () =>
      (
        await sandboxes.overview(live.owner, () => Promise.resolve("https://hr.example.com"))
      ).slots.map((s) => s.readout);
    expect(await readouts()).toEqual(["RUNNER_NOT_CONNECTED", "RUNNER_NOT_CONNECTED"]);
    for (const { slot, slotFolder, port } of slots) {
      const control = unixSocketControlTransport(join(slotFolder, "control.sock"));
      const claim = { method: "POST", path: "/v1/claim", credential: "synthetic-" + slot } as const;
      expect((await control.send({ ...claim, credential: "unknown" })).status).toBe(401);
      expect((await readouts())[slot === "AGENT" ? 0 : 1]).toBe("RUNNER_NOT_CONNECTED");
      expect(await control.send(claim)).toEqual({ status: 200, body: { run: null } });
      expect(await readouts()).toEqual(
        slot === "AGENT" ? ["SLOT_FREE", "RUNNER_NOT_CONNECTED"] : ["SLOT_BUSY", "SLOT_FREE"],
      );
      const ids = await live.service.start(slot === "PEOPLE" ? live.owner : live.agent, {
        ...demoSandbox,
        slot,
      });
      await live.prepare(ids.runId);
      expect(await buffer(connect(port, "127.0.0.1"))).toHaveLength(0);
      const response = await control.send(claim);
      const { run } = response.body as { run: { id: string; credential: string } };
      expect(run.id).toBe(ids.runId);
      expect(
        (
          await control.send({
            method: "POST",
            path: "/v1/run/state",
            credential: run.credential,
            body: { state: "READY" },
          })
        ).status,
      ).toBe(200);
      await expect.poll(() => echoByte(port)).toEqual(Buffer.from([42]));
    }
    expect(await readouts()).toEqual(["SLOT_BUSY", "SLOT_BUSY"]);
    const { items } = await sandboxes.overview(live.owner, () =>
      Promise.resolve("https://hr.example.com"),
    );
    await sandboxes.stop(live.owner, { sandboxId: items.find((s) => s.slot === "PEOPLE")!.id });
    await expect.poll(() => echoByte(slots[1]!.port)).toEqual(Buffer.alloc(0));
    expect(await echoByte(slots[0]!.port)).toEqual(Buffer.from([42]));
  },
);

async function echoByte(port: number) {
  const socket = connect(port, "127.0.0.1");
  try {
    socket.write(Buffer.from([42]));
    for await (const chunk of socket) return Buffer.from(chunk);
    return Buffer.alloc(0);
  } finally {
    socket.destroy();
  }
}

async function listenForEcho(socketPath: string) {
  const peers: Socket[] = [];
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    peers.push(socket);
    socket.pipe(socket, { end: false });
  });
  server.listen(socketPath);
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    for (const peer of peers) peer.destroy();
    await closed;
  });
}
