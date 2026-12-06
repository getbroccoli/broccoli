import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { Orm } from "@broccoli/sdk/db";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import type { Router } from "express";
import {
  createProcessPrepareLauncher,
  selfHostedSandboxDatabases,
  unixSocketReadoutTransport,
} from "./adapters";
import {
  createSandboxReadoutService,
  createSandboxService,
  createSlotControlService,
  type SandboxReadoutService,
  sandboxJobs,
  type SandboxService,
} from "./app";
import { PUBLIC_SUFFIX_SITES, type SandboxSlot, SLOT_PORTS } from "./domain";
import {
  type LiveSandboxReviewContext,
  liveSandboxReviewRouter,
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";
import type {
  CandidateAdmission,
  LiveSettingsSeed,
  ModulePackageCatalog,
  SlotReadouts,
} from "./ports";

/** Live's sandbox slots: the one sandbox service of a composition, and the slots' jobs and servers. */
export interface SandboxSlots {
  /** The same service for the same `core`, so modules and the slots share it. */
  sandboxes: (core: ModuleDependencies) => SandboxService;
  /** Reads of each served slot's logs and mail; the same instance for the same `core`. */
  readouts: (core: ModuleDependencies) => SandboxReadoutService;
  slots: (core: ModuleDependencies) => {
    jobs: JobHandlers;
    events: EventHandlers;
    listen(signal?: AbortSignal): Promise<{ close(): Promise<void> }>;
    readouts: SandboxReadoutService;
    /** Live's trusted review surface, served beside the app when live serves sandbox slots. */
    reviewRouter?(context: LiveSandboxReviewContext): Router;
  };
}

/** One slot live serves: its folder, shared with its runner, and where its runs open. */
export interface SlotSetup {
  slot: SandboxSlot;
  slotFolder: string;
  /** `https://*.<parent>`: each run's own host; unset opens runs on the slot port. */
  runUrl?: string;
  /** The slot's runs share one site under the run URL's registrable domain. */
  sharedSite?: boolean;
  /** The browser port; the slot's own by default, tests pass a free one. */
  port?: number;
}

interface SelfHostedSlotOptions {
  slots: readonly SlotSetup[];
  /** Live's release, which every new sandbox runs. */
  release: string;
  releaseIdentity?: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
  /** Reads live's allowed settings for a fresh live-settings sandbox. */
  exportLiveSettings?: (orm: Orm) => () => Promise<LiveSettingsSeed>;
  /** Live's configured address, which a run URL needs. */
  publicUrl?: string;
  /** Whether a build may name module packages. */
  admission: CandidateAdmission;
  /** The stored module packages builds name. */
  packages: ModulePackageCatalog;
}

/**
 * Live's slots on a self-hosted install: the sandbox service and jobs, and per slot the control
 * server on its folder's `control.sock`, the browser port piped to its runner's `ingress.sock`, and
 * reads of its run's logs and mail through the runner's `readout.sock`. A port is open only while
 * live has the slot's run as ready, so an end closes it at once.
 */
export function selfHostedSlots({
  slots,
  release,
  releaseIdentity,
  prepareCommand,
  exportLiveSettings,
  publicUrl,
  admission,
  packages,
}: SelfHostedSlotOptions): SandboxSlots {
  const databases = selfHostedSandboxDatabases();
  const transports = slotTransports(slots);
  const services = new WeakMap<ModuleDependencies, SandboxService>();
  // When each slot's runner last called live; a restart forgets it until the next call.
  const contacts = new Map<SandboxSlot, Date>();
  const sandboxesOf = (core: ModuleDependencies) => {
    const built =
      services.get(core) ??
      createSandboxService({
        ...core,
        release,
        releaseIdentity,
        databases,
        prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
        exportLiveSettings: exportLiveSettings?.(core.orm),
        runUrls: Object.fromEntries(slots.map(({ slot, runUrl }) => [slot, runUrl])),
        sharedSiteSlots: slots.filter(({ sharedSite }) => sharedSite).map(({ slot }) => slot),
        runners: {
          composed: slots.map(({ slot }) => slot),
          lastContactAt: (slot) => contacts.get(slot) ?? null,
        },
        admission,
        packages,
        readouts: transports,
      });
    services.set(core, built);
    return built;
  };
  const readouts = new WeakMap<ModuleDependencies, SandboxReadoutService>();
  const readoutsOf = (core: ModuleDependencies) => {
    const built =
      readouts.get(core) ?? createSandboxReadoutService({ ...core, readouts: transports });
    readouts.set(core, built);
    return built;
  };
  return {
    sandboxes: sandboxesOf,
    readouts: readoutsOf,
    slots: (core) => {
      const sandboxes = sandboxesOf(core);
      const ingresses = new Map<SandboxSlot, SlotIngress>();
      let startup: AbortSignal | undefined;
      return {
        readouts: readoutsOf(core),
        reviewRouter: (context: LiveSandboxReviewContext) =>
          liveSandboxReviewRouter(sandboxes.reviews, context, core.logger),
        jobs: slots.length === 0 ? {} : sandboxJobs({ sandboxes, logger: core.logger }),
        events: {
          // Events may arrive late or out of order: ready rereads live's state, and an end wins.
          "sandboxes.run_ready": async ({ slot }) => {
            await ingresses.get(slot)?.refresh(startup);
          },
          "sandboxes.run_claimed": async ({ slot }) => {
            await ingresses.get(slot)?.refresh(startup);
          },
          "sandboxes.run_ended": ({ slot, runId }) => {
            sandboxes.reviews.revokeRun(runId);
            ingresses.get(slot)?.close();
            return Promise.resolve();
          },
        },
        async listen(signal) {
          startup = signal;
          const live = {
            publicUrl,
            releaseIdentity,
            databases,
            packages,
            sandboxes,
            contacts,
          };
          const servers: { close(): Promise<void> }[] = [];
          const close = async () => {
            ingresses.clear();
            await Promise.all(servers.map((server) => server.close()));
          };
          const abort = () => {
            void close().catch(() => core.logger.error("Sandbox slots failed to close"));
          };
          signal?.addEventListener("abort", abort, { once: true });
          try {
            for (const setup of slots) {
              signal?.throwIfAborted();
              const server = await listenSlot(core, setup, live, signal);
              servers.push(server);
              signal?.throwIfAborted();
              // Registered before its first read, so a ready event meanwhile still opens it.
              ingresses.set(setup.slot, server.ingress);
              await server.ingress.refresh(signal);
              signal?.throwIfAborted();
            }
          } catch (error) {
            await close();
            throw error;
          } finally {
            startup = undefined;
            signal?.removeEventListener("abort", abort);
          }
          return { close };
        },
      };
    },
  };
}

/** The slot's control server and browser port, still closed; closing stops both. */
async function listenSlot(
  core: ModuleDependencies,
  { slot, slotFolder, runUrl, sharedSite = false, port = SLOT_PORTS[slot] }: SlotSetup,
  live: {
    publicUrl?: string;
    releaseIdentity?: string;
    databases: ReturnType<typeof selfHostedSandboxDatabases>;
    packages: ModulePackageCatalog;
    sandboxes: SandboxService;
    contacts: Map<SandboxSlot, Date>;
  },
  signal?: AbortSignal,
): Promise<{ ingress: SlotIngress; close(): Promise<void> }> {
  const control = createSlotControlService({
    ...core,
    databases: live.databases,
    packages: live.packages,
    releaseIdentity: live.releaseIdentity,
    // Startup refuses a run URL without live's address.
    runHosts:
      runUrl === undefined
        ? undefined
        : { runUrl, liveUrl: live.publicUrl!, sites: PUBLIC_SUFFIX_SITES, sharedSite },
  });
  const controlServer = await startSlotControl({
    transport: unixSocketControlTransport(join(slotFolder, "control.sock"), signal),
    control,
    reviews: live.sandboxes.reviews,
    slot,
    readSlotCredential: () => readSlotCredential(slotFolder),
    onContact: () => live.contacts.set(slot, new Date()),
    logger: core.logger,
  });
  const system = PrincipalSecurityContext.system();
  let ingress: SlotIngress | undefined;
  try {
    signal?.throwIfAborted();
    ingress = await startSlotIngress({
      port,
      socketPath: join(slotFolder, "ingress.sock"),
      isReady: (signal) => control.isSlotReady(system, slot, signal),
      onActivity: () =>
        live.sandboxes.touchSlot(system, slot).catch((error: unknown) => {
          core.logger.warn({ slot, err: (error as Error).name }, "Sandbox slot activity not noted");
        }),
    });
    signal?.throwIfAborted();
  } catch (error) {
    await Promise.all([ingress?.stop(), controlServer.close()]);
    throw error;
  }
  let closing: Promise<void> | undefined;
  return {
    ingress,
    close: () => (closing ??= ingress.stop().finally(() => controlServer.close())),
  };
}

/** Reads of each slot's logs and mail through its runner's `readout.sock`. */
function slotTransports(slots: readonly SlotSetup[]): SlotReadouts {
  // Opens a runner's socket only per read, so live starts and serves without a runner.
  const transports = new Map(
    slots.map(({ slot, slotFolder }) => [
      slot,
      unixSocketReadoutTransport(join(slotFolder, "readout.sock"), () =>
        readSlotCredential(slotFolder),
      ),
    ]),
  );
  return { transportFor: (slot) => transports.get(slot) ?? null };
}

/** The runner creates the slot credential; until it has, nothing can claim. */
async function readSlotCredential(slotFolder: string): Promise<string | null> {
  try {
    return (await readFile(join(slotFolder, "slot-credential"), "utf8")).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
