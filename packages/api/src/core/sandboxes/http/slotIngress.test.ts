import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { expect, it, onTestFinished } from "vitest";

import { startSlotIngress } from "../http";

it("closes a browser connection without a byte before the slot opens", async () => {
  const { browser } = await slotWithEchoRunner();

  expect(await buffer(browser())).toHaveLength(0);
});

it("pipes a browser connection to the runner once open", async () => {
  const { browser, relay } = await slotWithEchoRunner();
  relay.open();
  const socket = browser();
  const byte = Buffer.from([0xa5]);

  socket.write(byte);

  expect(await once(socket, "data")).toEqual([byte]);
});

it("closing destroys open browser connections at once, while the runner side stays open", async () => {
  const { browser, relay } = await slotWithEchoRunner();
  relay.open();
  const socket = browser();
  socket.write("a");
  await once(socket, "data");
  const closed = once(socket, "close");

  relay.close();

  await closed;
  expect(socket.destroyed).toBe(true);
});

it("refuses new browser connections after closing", async () => {
  const { browser, relay } = await slotWithEchoRunner();
  relay.open();
  relay.close();

  expect(await buffer(browser())).toHaveLength(0);
});

async function slotWithEchoRunner() {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-relay-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const socketPath = join(folder, "ingress.sock");
  const connections = new Set<Socket>();
  const runner = createServer({ allowHalfOpen: true }, (socket) => {
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
    socket.on("data", (chunk: Buffer) => socket.write(chunk));
  });
  runner.listen(socketPath);
  await once(runner, "listening");
  onTestFinished(async () => {
    const closed = once(runner, "close");
    runner.close();
    for (const socket of connections) socket.destroy();
    await closed;
  });

  const relay = await startSlotIngress({ port: 0, host: "127.0.0.1", socketPath });
  onTestFinished(() => relay.stop());
  return {
    relay,
    browser: () => {
      const socket = connect(relay.port, "127.0.0.1");
      onTestFinished(() => {
        socket.destroy();
      });
      return socket;
    },
  };
}
