import { get } from "node:http";
import { buffer } from "node:stream/consumers";
import { access, mkdir } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { join } from "node:path";
import { onTestFinished, expect } from "vitest";
import {
  createLogger,
  startSlotRunner,
  type ControlTransport,
  type SandboxLive,
  type ChildLauncher,
} from "@broccoli/api/testing";
import { sandboxControlSocket } from "./sandboxControlSocket";
import { sandboxCommand, tempSandboxFolder } from "./sandboxHost";
import { processGroupChildLauncher } from "./processGroupChildLauncher";

export async function runnerSlot(live: SandboxLive) {
  const root = await tempSandboxFolder();
  const channel = await sandboxControlSocket(live, root);
  const runsFolder = join(root, "runs"),
    statusFile = join(root, "status");
  await mkdir(runsFolder);
  const launcher = processGroupChildLauncher(sandboxCommand);
  onTestFinished(async () => {
    await launcher.killAll();
    await expect.poll(() => launcher.remaining()).toBe(0);
  });
  const childPort = await freePort();
  const options = {
    slot: "AGENT" as const,
    slotFolder: root,
    runsFolder,
    statusFile,
    launcher,
    control: channel.transport,
    childPort,
    logger: createLogger("silent"),
    childCommandEnv: { NODE_ENV: "test", LOG_LEVEL: "silent" },
  };
  return {
    ...options,
    channel,
    ingress: join(root, "ingress.sock"),
    start: async (
      overrides: {
        slot?: "AGENT" | "PEOPLE";
        launcher?: ChildLauncher;
        control?: ControlTransport;
        childCommandEnv?: Record<string, string>;
      } = {},
      abandon?: AbortSignal,
    ) => {
      const runner = await startSlotRunner({ ...options, ...overrides }, abandon);
      let stopped = false;
      async function stop() {
        if (!stopped && !abandon?.aborted) {
          stopped = true;
          await runner.stop();
        }
      }
      onTestFinished(stop);
      return { stop, retired: runner.retired };
    },
  };
}

export async function waitForRun(live: SandboxLive, runId: string, state: "READY" | "FAILED") {
  await expect
    .poll(
      async () =>
        (
          await live.service.readRun(live.owner, runId, () =>
            Promise.resolve("http://localhost:8080"),
          )
        ).state,
      { timeout: 30_000 },
    )
    .toBe(state);
}

export async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

export async function exists(path: string) {
  return access(path).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return false;
      throw err;
    },
  );
}
export async function ingressResponse(socketPath: string, path: string) {
  const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) =>
    get({ socketPath, path }, resolve).once("error", reject),
  );
  return { status: response.statusCode, body: await buffer(response) };
}
