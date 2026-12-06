import { once } from "node:events";
import { connect, createServer, type Socket } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { onTestFinished } from "vitest";
import { selfHostedAgentSlot } from "@broccoli/api";

import {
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
  const slot = selfHostedAgentSlot({
    admission: live.dependencies.admission,
    slotFolder,
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    port,
  });
  let sandboxes!: typeof live.service;
  const server = await startTestBroccoliServer(databaseUrl, {
    agentSlot: {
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
  const slot = selfHostedAgentSlot({
    admission: live.dependencies.admission,
    slotFolder,
    port: await freePort(),
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  let service!: ReturnType<typeof slot.slots>["readouts"];
  const server = await startTestBroccoliServer(databaseUrl, {
    agentSlot: {
      ...slot,
      slots: (core) => {
        const configured = slot.slots(core);
        service = configured.readouts;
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
