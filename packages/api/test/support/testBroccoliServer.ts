import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import type { Deployment } from "../../src/core/env";
import { createFileStorageService } from "../../src/core/files";
import { createLogger } from "../../src/core/logger";
import type { SandboxSlots } from "../../src/core/sandboxes";
import { startServer, type RunningServer, type StartOptions } from "../../src/core/server";
import { createModules, type OptionalModule } from "../../src/modules";
import { createModulePackageLoader, type BuildPackage } from "../../src/modules/modulePackages";

export interface Readiness {
  httpStatus: number;
  status: string;
}

const STARTUP_TIMEOUT_MS = 10_000;
const fileStorage = createFileStorageService();
let runModules: readonly OptionalModule[] = [];

/** Sets the optional modules a test server of this run starts with when its caller names none, as a composition package lists them. */
export function startServersWith(modules: readonly OptionalModule[]): void {
  runModules = modules;
}
const POLL_INTERVAL_MS = 25;

export interface TestBroccoliServerOptions {
  port?: number;
  sandboxSlots?: SandboxSlots;
  supervisedJobs?: StartOptions["supervisedJobs"];
  slots?: StartOptions["slots"];
  /** This build's Broccoli release; defaults to the sandbox release or "1.0". */
  release?: string;
  releaseIdentity?: string;
  /** The optional modules this build runs; those of `startServersWith` by default. */
  modules?: readonly OptionalModule[];
  /** Module packages from the server's file store, started after `modules`. */
  modulePackages?: readonly BuildPackage[];
  /** Captures application logs when a test checks what a failure exposes. */
  logger?: Logger;
  webDir?: string;
  /** Defaults to a new temporary folder, removed when the server stops. */
  dataDir?: string;
  /** Starts a managed instance; unset is self-hosted. */
  managed?: { instanceId: string; accountsUrl: string; mailRelayUrl?: string };
  /** Stands in for Google's Routes API. */
  googleRoutesUrl?: string;
  /** Stands in for the European Central Bank's rate history; without it no job fetches rates. */
  ecbHistoryUrl?: string | null;
  sandbox?: {
    slot?: "AGENT";
    sandboxId: string;
    runId: string;
    readoutToken: string;
    name: string;
    release: string;
    clock?: () => Date;
    /** The run's own HTTPS origin; unset serves it on the slot port. */
    publicUrl?: string;
  };
  publicUrl?: string;
  brandLookupUrl?: string | null;
  decisionsUrl?: string;
  openRouterKey?: string;
  broccoliAiUrl?: string;
  resendApiUrl?: string;
  slack?: { relayUrl: string; apiUrl: string };
}

/**
 * Starts Broccoli itself, the real API, on a free port and a test
 * database. End-to-end tests reach it through `TestEnv`.
 */
export async function startTestBroccoliServer(
  databaseUrl: string,
  {
    port = 0,
    sandboxSlots,
    supervisedJobs,
    slots,
    release: imageRelease,
    releaseIdentity,
    modules = runModules,
    modulePackages = [],
    logger = createLogger("silent"),
    webDir,
    dataDir,
    managed,
    sandbox,
    publicUrl,
    brandLookupUrl = null,
    decisionsUrl = "http://127.0.0.1:9",
    openRouterKey,
    broccoliAiUrl = "http://127.0.0.1:9",
    resendApiUrl = "http://127.0.0.1:9",
    googleRoutesUrl = "http://127.0.0.1:9",
    ecbHistoryUrl = null,
    slack = { relayUrl: "http://127.0.0.1:9", apiUrl: "http://127.0.0.1:9" },
  }: TestBroccoliServerOptions = {},
): Promise<RunningServer> {
  const ownsDataDir = dataDir === undefined;
  const folder = dataDir ?? (await mkdtemp(join(tmpdir(), "broccoli-data-")));
  const release = imageRelease ?? sandbox?.release ?? "1.0";
  const deployment: Deployment = sandbox
    ? {
        mode: "sandbox",
        sandboxId: sandbox.sandboxId,
        runId: sandbox.runId,
        readoutToken: sandbox.readoutToken,
        name: sandbox.name,
        release: sandbox.release,
        slot: sandbox.slot ?? "AGENT",
        publicUrl: sandbox.publicUrl,
      }
    : managed
      ? {
          mode: "managed",
          instanceId: managed.instanceId,
          accountsOrigin: managed.accountsUrl,
          mailRelayUrl: managed.mailRelayUrl ?? "http://127.0.0.1:9",
        }
      : { mode: "self_hosted", publicUrl };
  let removeStaging = async () => {};
  const startup = startServer(
    {
      databaseUrl,
      port,
      webDir,
      deployment,
      dataDir: folder,
    },
    logger,
    async (core) => {
      const loaded = await createModulePackageLoader({
        dataDir: folder,
        readFile: (id) => fileStorage.readFile(core.orm, id).then((file) => file?.content ?? null),
        logger,
      }).load(modulePackages);
      removeStaging = loaded.removeStaging;
      return createModules(core, {
        modules: [...modules, ...loaded.modules],
        deployment,
        release,
        releaseIdentity,
        sandboxes: sandboxSlots?.sandboxes(core),
        sandboxReadouts: sandboxSlots?.readouts(core),
        brandLookupUrl,
        broccoliAiUrl: sandbox ? null : broccoliAiUrl,
        resendApiUrl,
        googleRoutesUrl,
        ecbHistoryUrl,
        slack: sandbox ? null : slack,
        openRouter: {
          url: decisionsUrl,
          key: openRouterKey ?? null,
        },
      });
    },
    {
      clock: sandbox?.clock,
      release,
      slots: slots ?? (sandboxSlots && ((core) => sandboxSlots.slots(core))),
      supervisedJobs,
    },
  );
  // A refused start returns no `stop`, so the folder it made and any staging go now.
  const server = await startup.catch(async (error: unknown) => {
    await removeStaging();
    if (ownsDataDir) await rm(folder, { recursive: true, force: true });
    throw error;
  });
  return {
    url: server.url,
    stop: async () => {
      await server.stop();
      await removeStaging();
      if (ownsDataDir) {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}

/** Polls `/readyz` until the server has finished starting and returns its answer. */
export async function waitForStartup(server: RunningServer): Promise<Readiness> {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const readiness = await fetchReadiness(server, Math.max(0, deadline - Date.now()));
    if (readiness.status !== "starting") {
      return readiness;
    }
    await delay(POLL_INTERVAL_MS);
  }
  throw new Error(`Server did not finish starting within ${STARTUP_TIMEOUT_MS} ms`);
}

/** One `/readyz` answer. */
export async function fetchReadiness(
  server: RunningServer,
  timeoutMs = STARTUP_TIMEOUT_MS,
): Promise<Readiness> {
  const response = await fetch(`${server.url}/readyz`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = (await response.json()) as { status: string };
  return { httpStatus: response.status, status: body.status };
}
