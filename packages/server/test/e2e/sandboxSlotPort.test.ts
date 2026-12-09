import { access, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { onTestFinished } from "vitest";
import { unixSocketControlTransport } from "@getbroccoli/api/testing";
import { selfHostedSlots } from "@getbroccoli/api";

import {
  demoSandbox,
  sandboxTest,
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

sandboxTest("an occupied people port leaves neither slot listening", async ({ live }) => {
  const occupied = createServer().listen(0, "127.0.0.1");
  await once(occupied, "listening");
  onTestFinished(() => occupied[Symbol.asyncDispose]());
  const peoplePort = (occupied.address() as AddressInfo).port;
  const agentPort = await freePort();
  const agentFolder = await tempSandboxFolder();
  const peopleFolder = await tempSandboxFolder();
  const slots = selfHostedSlots({
    slots: [
      { slot: "AGENT", slotFolder: agentFolder, port: agentPort },
      { slot: "PEOPLE", slotFolder: peopleFolder, port: peoplePort },
    ],
    release: live.dependencies.release,
    admission: live.dependencies.admission,
    packages: live.dependencies.packages,
    prepareCommand: [],
  }).slots({ ...live.dependencies, dataDir: agentFolder });

  await expect(slots.listen()).rejects.toMatchObject({ code: "EADDRINUSE" });

  await expect(buffer(connect(agentPort, "127.0.0.1"))).rejects.toMatchObject({
    code: "ECONNREFUSED",
  });
  for (const folder of [agentFolder, peopleFolder]) {
    const control = unixSocketControlTransport(join(folder, "control.sock"));
    await expect(control.send({ method: "GET", path: "/v1/run" })).rejects.toMatchObject({
      code: expect.stringMatching(/ENOENT|ECONNREFUSED/) as string,
    });
  }
});

sandboxTest(
  "contact, readiness and stop affect only the contacted slot",
  async ({ databaseUrl, live }) => {
    const slots: { slot: "AGENT" | "PEOPLE"; slotFolder: string; port: number }[] = [];
    for (const slot of ["AGENT", "PEOPLE"] as const) {
      const slotFolder = await tempSandboxFolder();
      await listenForEcho(join(slotFolder, "ingress.sock"));
      await writeFile(join(slotFolder, "slot-credential"), "synthetic-" + slot);
      slots.push({ slot, slotFolder, port: await freePort() });
    }
    const compose = selfHostedSlots({
      slots,
      release: "1.0",
      admission: live.dependencies.admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    let sandboxes!: typeof live.service;
    const server = await startTestBroccoliServer(databaseUrl, {
      sandboxSlots: {
        readouts: compose.readouts,
        sandboxes(core) {
          sandboxes = compose.sandboxes(core);
          return sandboxes;
        },
        slots: (core) => ({ ...compose.slots(core), jobs: {} }),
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
