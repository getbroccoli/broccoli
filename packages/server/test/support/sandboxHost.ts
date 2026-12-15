import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { onTestFinished } from "vitest";
import { createLiveSettingsExporter, selfHostedSlots } from "@getbroccoli/api";
import { timeOffSandboxSeed } from "@getbroccoli/module-time-off";
import {
  configuredCandidateAdmission,
  createProcessPrepareLauncher,
  createSandboxService,
  demoSandbox,
  sandboxAgentTest,
  sandboxTest,
  startTestBroccoliServer,
  SYSTEM,
  TEST_OWNER,
  waitForStartup,
  type Browser,
  type SandboxLive,
  type TestBroccoliServerOptions,
} from "@getbroccoli/api/testing";

export const sandboxCommand = sourceCommand("main");
export const sandboxPrepareCommand = sourceCommand("sandboxPrepare");
export const preparedSandboxTest = sandboxTest.extend<{
  prepared: Awaited<ReturnType<typeof prepare>>;
}>({
  prepared: async ({ live }, use) => {
    await use(await prepare(live));
  },
});

/** The run URL the in-process agent slot serves in these tests; nothing reaches the wildcard. */
export const sandboxRunUrl = "https://*.pages.dev";

/** Settings' signed-in owner behind a server that serves the agent slot in-process. */
export const sandboxSettingsTest = sandboxAgentTest.extend<{
  browser: Browser;
  runServing: (origin: string) => Promise<boolean>;
}>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  runServing: async ({}, use) => {
    await use(() => Promise.resolve(true));
  },
  browser: async ({ env, live, runServing }, use) => {
    const admission = configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: "https://live.test",
      agentSandboxRunUrl: sandboxRunUrl,
    });
    const composition = selfHostedSlots({
      slots: [],
      release: live.dependencies.release,
      admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    await env.restart({
      sandboxSlots: {
        readouts: composition.readouts,
        sandboxes: (core) =>
          createSandboxService({
            ...live.dependencies,
            transact: core.transact,
            admission,
            slotSites: { AGENT: { runUrl: sandboxRunUrl } },
            runServing,
          }),
        // The fixture runs preparation explicitly on the test database.
        slots: (core) => ({ ...composition.slots(core), jobs: {} }),
      },
    });
    await use((await env.signIn(TEST_OWNER)).browser);
  },
});

export async function tempSandboxFolder() {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-sbx-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

export async function sandboxHost(
  live: SandboxLive,
  prepared: Awaited<ReturnType<typeof prepare>>,
  options: {
    clock?: () => Date;
    resendApiUrl?: string;
    publicUrl?: string;
    modules?: TestBroccoliServerOptions["modules"];
  } = {},
) {
  const run = await live.control.claim(SYSTEM, "AGENT");
  assert(run);
  const secrets = await live.control.readRunSecrets(SYSTEM, run.credential);
  assert(secrets);
  const readoutToken = randomBytes(32).toString("base64url");
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "secrets"));
  await writeFile(join(dataDir, "secrets", "encryption-key"), secrets.sandboxKey, { mode: 0o600 });
  const server = await startTestBroccoliServer(secrets.databaseUrl, {
    dataDir,
    sandbox: {
      ...prepared,
      slot: "AGENT",
      readoutToken,
      name: demoSandbox.name,
      release: live.dependencies.release,
      clock: options.clock,
      publicUrl: options.publicUrl,
    },
    resendApiUrl: options.resendApiUrl,
    modules: options.modules,
  });
  onTestFinished(() => server.stop());
  assert.equal((await waitForStartup(server)).status, "ready");
  assert(await live.control.reportRunState(SYSTEM, run.credential, { state: "READY" }));
  return { ...server, ...secrets, readoutToken };
}

export function sandboxSignIn(url: string, ticket: string, origin = url) {
  return fetch(new URL("/api/auth/sandbox/sign-in", url), {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    redirect: "manual",
    body: JSON.stringify({ ticket }),
  });
}
export async function sandboxGraphql(url: string, query: string, cookie?: string) {
  const response = await fetch(new URL("/api/graphql", url), {
    method: "POST",
    headers: { "content-type": "application/json", origin: url, cookie: cookie ?? "" },
    body: JSON.stringify({ query }),
  });
  return response.json();
}

export async function prepare(
  live: SandboxLive,
  startingData: "DEMO_DATA" | "LIVE_SETTINGS_WITH_DEMO_PEOPLE" = "DEMO_DATA",
) {
  const ids = await live.service.start(live.agent, { ...demoSandbox, startingData });
  const service = createSandboxService({
    ...live.dependencies,
    exportLiveSettings: createLiveSettingsExporter(live.dependencies.orm, timeOffSandboxSeed),
    prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
  });
  await service.prepareRun(SYSTEM, ids.runId);
  const run = await service.readRun(live.owner, ids.runId, () =>
    Promise.resolve("http://localhost:8080"),
  );
  assert.equal(run.state, "RELEASING");
  return ids;
}
/** Claims the next Agent run, which must be `runId`, and returns its database URL. */
export async function claimedDatabase(live: SandboxLive, runId: string) {
  const claim = await live.control.claim(SYSTEM, "AGENT");
  assert.equal(claim?.id, runId);
  const secrets = await live.control.readRunSecrets(SYSTEM, claim.credential);
  return secrets!.databaseUrl;
}

function sourceCommand(entry: string) {
  return [
    process.execPath,
    "--conditions=development",
    "--import",
    createRequire(import.meta.url).resolve("tsx"),
    fileURLToPath(new URL(`../../src/${entry}.ts`, import.meta.url)),
  ];
}
