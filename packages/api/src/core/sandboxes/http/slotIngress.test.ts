import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { expect, it, onTestFinished, vi } from "vitest";

import { startSlotIngress } from "../http";

it("closes a browser connection without a byte before the slot opens", async () => {
  const { browser } = await slotWithEchoRunner();

  expect(await buffer(browser())).toHaveLength(0);
});

it("pipes a browser connection to the runner once open", async () => {
  const { browser, relay } = await slotWithEchoRunner();
  await relay.refresh();
  const socket = browser();
  const byte = Buffer.from([0xa5]);

  socket.write(byte);

  expect(await once(socket, "data")).toEqual([byte]);
});

it("a new browser replaces the least recently active connection when the slot is full", async () => {
  const { browser, relay } = await slotWithEchoRunner({ maxConnections: 1 });
  await relay.refresh();
  const first = browser();
  await expectEcho(first, "a");
  const closed = once(first, "close");

  await expectEcho(browser(), "b");

  await closed;
  expect(first.destroyed).toBe(true);
});

it("keeps a connection that sent data more recently than another", async () => {
  const { browser, relay } = await slotWithEchoRunner({ maxConnections: 2 });
  await relay.refresh();
  const first = browser();
  await expectEcho(first, "a");
  const second = browser();
  await expectEcho(second, "b");
  await expectEcho(first, "c");
  const closed = once(second, "close");

  await expectEcho(browser(), "d");

  await closed;
  await expectEcho(first, "e");
});

it("closing destroys open browser connections at once, while the runner side stays open", async () => {
  const { browser, relay } = await slotWithEchoRunner();
  await relay.refresh();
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
  await relay.refresh();
  relay.close();

  expect(await buffer(browser())).toHaveLength(0);
});

it("a close while readiness is read keeps the slot closed", async () => {
  const reading = Promise.withResolvers<void>();
  const readiness = Promise.withResolvers<boolean>();
  const { browser, relay } = await slotWithEchoRunner({
    isReady: () => {
      reading.resolve();
      return readiness.promise;
    },
  });

  const refreshing = relay.refresh();
  await reading.promise;
  relay.close();
  readiness.resolve(true);
  await refreshing;

  expect(await buffer(browser())).toHaveLength(0);
});

it("a refresh that finds no ready run closes open browser connections", async () => {
  let ready = true;
  const { browser, relay } = await slotWithEchoRunner({ isReady: () => Promise.resolve(ready) });
  await relay.refresh();
  const socket = browser();
  socket.write("a");
  await once(socket, "data");
  const closed = once(socket, "close");

  ready = false;
  await relay.refresh();

  await closed;
  expect(socket.destroyed).toBe(true);
});

it("a refresh that cannot read readiness closes open browser connections", async () => {
  const failure = new Error("Database unavailable");
  let isReady = () => Promise.resolve(true);
  const { browser, relay } = await slotWithEchoRunner({ isReady: () => isReady() });
  await relay.refresh();
  const socket = browser();
  socket.write("a");
  await once(socket, "data");
  const closed = once(socket, "close");

  isReady = () => Promise.reject(failure);
  await expect(relay.refresh()).rejects.toBe(failure);

  await closed;
  expect(await buffer(browser())).toHaveLength(0);
});

it("records activity on an open connection at most once per minute", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const start = Date.UTC(2026, 0, 15, 10);
  vi.setSystemTime(start);
  const calls: number[] = [];
  const { browser, relay } = await slotWithEchoRunner({
    onActivity: () => {
      calls.push(Date.now());
      return Promise.resolve();
    },
  });
  await relay.refresh();
  const socket = browser();
  await once(socket, "connect");
  await expect.poll(() => calls).toEqual([start]);
  for (const elapsed of [59_999, 60_000]) {
    vi.setSystemTime(start + elapsed);
    socket.write("a");
    await once(socket, "data");
    expect(calls).toEqual(elapsed < 60_000 ? [start] : [start, start + elapsed]);
  }
});

async function expectEcho(socket: Socket, byte: string) {
  socket.write(byte);
  await once(socket, "readable");
  expect(socket.read()).toEqual(Buffer.from(byte));
}

async function slotWithEchoRunner(
  options: {
    isReady?: () => Promise<boolean>;
    onActivity?: () => Promise<void>;
    maxConnections?: number;
  } = {},
) {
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

  const relay = await startSlotIngress({
    port: 0,
    host: "127.0.0.1",
    socketPath,
    isReady: () => Promise.resolve(true),
    ...options,
  });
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
