import { mkdir, readFile } from "node:fs/promises";
import { randomInt } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { onTestFinished, expect } from "vitest";
import {
  callMcpTool,
  createLogger,
  sandboxAgentTest,
  sandboxRows,
  sandboxRuns,
  sessionCookieOf,
  signSandboxTicket,
  startSlotRunner,
  type ControlTransport,
  type SandboxLive,
  type ChildLauncher,
} from "@getbroccoli/api/testing";
import { sandboxControlSocket } from "./sandboxControlSocket";
import { sandboxCommand, sandboxGraphql, sandboxSignIn, tempSandboxFolder } from "./sandboxHost";
import { processGroupChildLauncher } from "./processGroupChildLauncher";

/** The import map hash the test runner's page policy allows. */
export const TEST_IMPORT_MAP_HASH = "dGVzdC1pbXBvcnQtbWFw";

export async function runnerSlot(live: SandboxLive, dedicated = false) {
  const root = await tempSandboxFolder();
  const channel = await sandboxControlSocket(live, root, dedicated);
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
    importMapHash: TEST_IMPORT_MAP_HASH,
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

/** The agent test with one READY run of the demo sandbox, for the sandbox tools about a ready run. */
export const readyAgentTest = sandboxAgentTest.extend<{ runId: string }>({
  runId: async ({ env, slotAgent, orm }, use) => {
    const started = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", {
      name: "Demo",
      startingData: "DEMO_DATA",
    });
    const { result } = (await started.json()) as {
      result: { structuredContent: { sandboxId: string; runId: string } };
    };
    const { sandboxId, runId } = result.structuredContent;
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    const status = await callMcpTool(env, slotAgent.accessToken, "sandbox_status", { sandboxId });
    expect(await status.json()).toMatchObject({
      result: { structuredContent: { sandboxes: [{ run: { runId, state: "READY" } }] } },
    });
    await use(runId);
  },
});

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

/**
 * A port nothing listens on, below the default ephemeral ports, so an outbound connection or
 * `listen(0)` doesn't take it before the caller's server binds it; another worker rarely picks it too.
 */
export async function freePort() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const port = randomInt(FIRST_FREE_PORT, FIRST_EPHEMERAL_PORT);
    // Checked after the probe, which a concurrent call may have overtaken.
    if ((await canListen(port)) && !handedOutPorts.has(port)) {
      handedOutPorts.add(port);
      return port;
    }
  }
  throw new Error("No free port found");
}

export async function demoPerson(
  running: { env: Record<string, string>; url: string },
  prepared: Awaited<ReturnType<SandboxLive["start"]>>,
  email: string,
) {
  const [person] = await sandboxRows<{ id: string; user_id: string }>(
    running.env.DATABASE_URL!,
    "select id,user_id from employees where email=$1",
    [email],
  );
  const key = (
    await readFile(join(running.env.DATA_DIR!, "secrets", "encryption-key"), "utf8")
  ).trim();
  const ticket = signSandboxTicket({ ...prepared, userId: person!.user_id }, key, new Date());
  const response = await sandboxSignIn(running.url, ticket);
  expect(response.status).toBe(303);
  const cookie = sessionCookieOf(response);
  expect(cookie).toBeDefined();
  async function query<T>(document: string) {
    const response = (await sandboxGraphql(running.url, document, cookie)) as {
      data: T;
      errors?: unknown;
    };
    expect(response.errors).toBeUndefined();
    return response.data;
  }
  return { id: person!.id, query };
}

/** Where Linux's default ephemeral ports start; macOS's start higher, at 49152. */
const FIRST_EPHEMERAL_PORT = 32_768;
/** The lowest port handed out, clear of the fixed ports of common development services. */
const FIRST_FREE_PORT = 20_000;
/** Ports this worker already gave out, which a test may not have bound yet. */
const handedOutPorts = new Set<number>();

/** Probes every interface, which also covers a server bound to loopback only. */
async function canListen(port: number) {
  const server = createServer();
  const listening = await new Promise<boolean>((resolve) =>
    server.once("error", () => resolve(false)).listen(port, () => resolve(true)),
  );
  if (listening) await new Promise((resolve) => server.close(resolve));
  return listening;
}
