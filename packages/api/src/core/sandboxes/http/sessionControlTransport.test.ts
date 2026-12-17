// @module-tag slow
import { once } from "node:events";
import { connect, createServer, type Server, type Socket } from "node:net";
import type { TLSSocket } from "node:tls";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, expect, test } from "vitest";

import { createLogger } from "#test/support";
import {
  liveSessionControlTransport,
  runnerSessionControlTransport,
} from "./sessionControlTransport";

const ANSWER = { claimed: false };
const closers: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
});

/** Live dialing the runner's session port over loopback TCP; TLS plays no part in session upkeep. */
async function connectedSessions() {
  const runner = runnerSessionControlTransport();
  const port: Server = createServer((socket) => {
    if (!runner.accept(socket as TLSSocket)) socket.destroy();
  });
  port.listen(0, "127.0.0.1");
  await once(port, "listening");
  const { port: slotPort } = port.address() as { port: number };
  const dialed: Socket[] = [];
  const live = liveSessionControlTransport({
    slot: "AGENT",
    logger: createLogger("silent"),
    async dial() {
      const socket = connect(slotPort, "127.0.0.1");
      await once(socket, "connect");
      dialed.push(socket);
      return socket as TLSSocket;
    },
  });
  const serving = await live.serve((_request, response) => response.end(JSON.stringify(ANSWER)));
  closers.push(
    () => serving.close(),
    () => new Promise((resolve) => port.close(resolve)),
  );
  return { runner, dialed };
}

function claim(runner: ReturnType<typeof runnerSessionControlTransport>) {
  return runner.send({ method: "POST", path: "/v1/claim", signal: AbortSignal.timeout(5_000) });
}

test("the runner calls live again after live ends sessions that carried no request", async () => {
  const { runner } = await connectedSessions();

  // Live ends a session that sends no request within its 10 s request timeout.
  await delay(12_000);

  await expect(claim(runner)).resolves.toEqual({ status: 200, body: ANSWER });
}, 20_000);

test("the runner calls live again after live ends a session it has used", async () => {
  const { runner, dialed } = await connectedSessions();
  await claim(runner);

  for (const socket of dialed) socket.end();
  await delay(1_000);

  await expect(claim(runner)).resolves.toEqual({ status: 200, body: ANSWER });
});

test("live backs off from a runner that closes every session at once", async () => {
  const refusing = createServer((socket) => socket.destroy());
  refusing.listen(0, "127.0.0.1");
  await once(refusing, "listening");
  const { port } = refusing.address() as { port: number };
  let dials = 0;
  const live = liveSessionControlTransport({
    slot: "AGENT",
    logger: createLogger("silent"),
    async dial() {
      dials += 1;
      const socket = connect(port, "127.0.0.1");
      await once(socket, "connect");
      return socket as TLSSocket;
    },
  });
  const serving = await live.serve((_request, response) => response.end());
  closers.push(
    () => serving.close(),
    () => new Promise((resolve) => refusing.close(resolve)),
  );

  await delay(3_000);

  // Three sessions retrying every 200 ms would dial 45 times; doubling waits keep it near 15.
  expect(dials).toBeLessThan(20);
});
