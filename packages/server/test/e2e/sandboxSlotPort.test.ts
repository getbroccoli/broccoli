import { access } from "node:fs/promises";
import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { onTestFinished } from "vitest";
import { unixSocketControlTransport } from "@getbroccoli/api/testing";
import { selfHostedSlots } from "@getbroccoli/api";

import {
  sandboxTest,
  expect,
  freePort,
  holdStartupTable,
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
  expect(await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" })).toBe(true);

  const slotFolder = await tempSandboxFolder();
  await listenForEcho(join(slotFolder, "ingress.sock"));
  const port = await freePort();
  const slot = selfHostedSlots({
    admission: live.dependencies.admission,
    slots: [{ slot: "AGENT", slotFolder, port }],
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let sandboxes!: typeof live.service;
  const server = await startTestBroccoliServer(databaseUrl, {
    sandboxSlots: {
      ...slot,
      sandboxes: (core) => {
        sandboxes = slot.sandboxes(core);
        return sandboxes;
      },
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

test("a claim closes the slot port's open connections before live rereads the run", async ({
  databaseUrl,
  live,
  prepared,
}) => {
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" })).toBe(true);
  const slotFolder = await tempSandboxFolder();
  await listenForEcho(join(slotFolder, "ingress.sock"));
  const port = await freePort();
  const slot = selfHostedSlots({
    admission: live.dependencies.admission,
    slots: [{ slot: "AGENT", slotFolder, port }],
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let events!: ReturnType<typeof slot.slots>["events"];
  const server = await startTestBroccoliServer(databaseUrl, {
    sandboxSlots: {
      ...slot,
      slots: (core) => {
        const configured = slot.slots(core);
        events = configured.events;
        return configured;
      },
    },
  });
  onTestFinished(() => server.stop());
  await waitForStartup(server);
  const browser = connect(port, "127.0.0.1");
  browser.write(Buffer.from([0xa5]));
  await once(browser, "data");
  const closed = once(browser, "close");
  const lock = await holdStartupTable(databaseUrl, "sandbox_runs");
  onTestFinished(() => lock.release());

  const claimed = events["sandboxes.run_claimed"]!({ slot: "AGENT", runId: prepared.runId });

  await closed;
  await lock.release();
  await claimed;
});

test("live serves while the slot has no runner and reports mail unavailable", async ({
  databaseUrl,
  live,
  prepared,
}) => {
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" })).toBe(true);
  const slotFolder = await tempSandboxFolder();
  const slot = selfHostedSlots({
    admission: live.dependencies.admission,
    slots: [{ slot: "AGENT", slotFolder, port: await freePort() }],
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let service!: ReturnType<typeof slot.slots>["readouts"];
  const server = await startTestBroccoliServer(databaseUrl, {
    sandboxSlots: {
      ...slot,
      slots: (core) => {
        const configured = slot.slots(core);
        service = slot.readouts(core);
        expect(configured.readouts).toBe(service);
        return configured;
      },
    },
  });
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  await expect(
    service.readMail(live.owner, { runId: prepared.runId, before: null, limit: 1 }),
  ).rejects.toMatchObject({ code: "UNAVAILABLE", reason: "SLOT_UNREACHABLE" });
});

sandboxTest.for([[], ["AGENT"]] as const)(
  "serves only configured slots %j until shutdown",
  async (configured, { databaseUrl, live }) => {
    const candidates = [];
    for (const slot of ["AGENT"] as const) {
      candidates.push({ slot, slotFolder: await tempSandboxFolder(), port: await freePort() });
    }
    const slots = candidates.filter((s) => configured.some((name) => name === s.slot));
    let sandboxes!: typeof live.service;
    const compose = selfHostedSlots({
      slots,
      release: "1.0",
      admission: live.dependencies.admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    const server = await startTestBroccoliServer(databaseUrl, {
      sandboxSlots: {
        ...compose,
        slots(core) {
          const services = compose.slots(core);
          const jobNames = Object.keys(services.jobs).sort();
          expect(jobNames).toEqual(
            slots.length
              ? [
                  "sandboxes.checkSizes",
                  "sandboxes.deleteUnusedAgentSandboxes",
                  "sandboxes.endLogin",
                  "sandboxes.followLive",
                  "sandboxes.prepareRun",
                  "sandboxes.stopIdleRuns",
                ]
              : [],
          );
          return services;
        },
        sandboxes(core) {
          sandboxes = compose.sandboxes(core);
          expect(compose.sandboxes(core)).toBe(sandboxes);
          return sandboxes;
        },
      },
    });
    try {
      expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
      for (const candidate of candidates) {
        const active = slots.includes(candidate);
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

sandboxTest("an occupied slot port leaves its control socket closed", async ({ live }) => {
  const occupied = createServer().listen(0, "127.0.0.1");
  await once(occupied, "listening");
  onTestFinished(() => occupied[Symbol.asyncDispose]());
  const port = (occupied.address() as AddressInfo).port;
  const slotFolder = await tempSandboxFolder();
  const slots = selfHostedSlots({
    slots: [{ slot: "AGENT", slotFolder, port }],
    release: live.dependencies.release,
    admission: live.dependencies.admission,
    packages: live.dependencies.packages,
    prepareCommand: [],
  }).slots({ ...live.dependencies, dataDir: slotFolder });

  await expect(slots.listen()).rejects.toMatchObject({ code: "EADDRINUSE" });

  const control = unixSocketControlTransport(join(slotFolder, "control.sock"));
  await expect(control.send({ method: "GET", path: "/v1/run" })).rejects.toMatchObject({
    code: expect.stringMatching(/ENOENT|ECONNREFUSED/) as string,
  });
});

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
