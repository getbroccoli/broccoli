import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import { createInstanceService } from "../instance";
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
import {
  configuredSlotUrl,
  PUBLIC_SUFFIX_SITES,
  type SandboxSlot,
  SLOT_PORTS,
  type SlotSite,
  type SlotSites,
} from "./domain";
import {
  type ControlTransport,
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";
import type {
  CandidateAdmission,
  ModulePackageCatalog,
  ReadoutTransport,
  SandboxDatabases,
} from "./ports";

const instances = createInstanceService();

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
  };
}

/** One slot live serves: its folder, shared with its runner, and where its runs open. */
export interface SlotSetup {
  slot: SandboxSlot;
  slotFolder: string;
  site?: SlotSite;
  /** The browser port; the slot's own by default, tests pass a free one. */
  port?: number;
  /** Managed endpoints. Unset uses the slot folder's Unix sockets. */
  reach?: {
    control: Pick<ControlTransport, "serve">;
    ingress: { host: string; port: number };
    readout: ReadoutTransport;
  };
}

interface SelfHostedSlotOptions {
  slots: readonly SlotSetup[];
  /** Live's release, which every new sandbox runs. */
  release: string;
  releaseIdentity?: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
  /** Live's configured address, which a run URL needs. */
  publicUrl?: string;
  /** Whether a build may name module packages. */
  admission: CandidateAdmission;
  /** The stored module packages builds name. */
  packages: ModulePackageCatalog;
  databases?: SandboxDatabases;
}

/**
 * Live's sandbox service, jobs and per-slot connections. A browser port opens only while its
 * run is ready, so an end closes it at once.
 */
export function selfHostedSlots({
  slots,
  release,
  releaseIdentity,
  prepareCommand,
  publicUrl,
  admission,
  packages,
  databases = selfHostedSandboxDatabases(),
}: SelfHostedSlotOptions): SandboxSlots {
  const slotSites: SlotSites = Object.fromEntries(slots.map(({ slot, site }) => [slot, site]));
  const managedOriginOf = createManagedOriginReader(slotSites);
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
        slotSites,
        managedOrigin: managedOriginOf && (() => managedOriginOf(core)),
        runners: {
          composed: slots.map(({ slot }) => slot),
          lastContactAt: (slot) => contacts.get(slot) ?? null,
        },
        admission,
        packages,
      });
    services.set(core, built);
    return built;
  };
  const readoutsOf = readoutsFor(slots);
  return {
    sandboxes: sandboxesOf,
    readouts: readoutsOf,
    slots: (core) => {
      const sandboxes = sandboxesOf(core);
      const ingresses = new Map<SandboxSlot, SlotIngress>();
      let startup: AbortSignal | undefined;
      return {
        readouts: readoutsOf(core),
        jobs: slots.length === 0 ? {} : sandboxJobs({ sandboxes, logger: core.logger }),
        events: {
          // Events may arrive late or out of order: ready rereads live's state, and an end wins.
          "sandboxes.run_ready": async ({ slot }) => {
            await ingresses.get(slot)?.refresh(startup);
          },
          "sandboxes.run_claimed": async ({ slot }) => {
            await ingresses.get(slot)?.refresh(startup);
          },
          "sandboxes.run_ended": ({ slot }) => {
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
            slotSites,
            managedOrigin: managedOriginOf && (() => managedOriginOf(core)),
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

function createManagedOriginReader(
  sites: SlotSites,
): ((core: ModuleDependencies) => Promise<string | null>) | undefined {
  if (!Object.values(sites).some((site) => site && "fixedOrigin" in site)) return undefined;
  const origins = new WeakMap<ModuleDependencies, string>();
  return async (core) => {
    const saved = origins.get(core);
    if (saved) return saved;
    const assigned = (await instances.readInstance(core.orm)).assignment?.publicOrigin;
    // Managed init can repeat but cannot change a committed assignment.
    if (assigned) origins.set(core, assigned);
    return assigned ?? null;
  };
}

function readoutsFor(slots: readonly SlotSetup[]): SandboxSlots["readouts"] {
  const readouts = new WeakMap<ModuleDependencies, SandboxReadoutService>();
  return (core) => {
    const built = readouts.get(core) ?? slotReadouts(core, slots);
    readouts.set(core, built);
    return built;
  };
}

/** The slot's control server and browser port, still closed; closing stops both. */
async function listenSlot(
  core: ModuleDependencies,
  { slot, slotFolder, site, reach, port = SLOT_PORTS[slot] }: SlotSetup,
  live: {
    publicUrl?: string;
    releaseIdentity?: string;
    databases: SandboxDatabases;
    packages: ModulePackageCatalog;
    sandboxes: SandboxService;
    contacts: Map<SandboxSlot, Date>;
    slotSites: SlotSites;
    managedOrigin?: () => Promise<string | null>;
  },
  signal?: AbortSignal,
): Promise<{ ingress: SlotIngress; close(): Promise<void> }> {
  const control = createSlotControlService({
    ...core,
    databases: live.databases,
    packages: live.packages,
    releaseIdentity: live.releaseIdentity,
    ...controlSiteOf(slot, site, live),
  });
  const controlServer = await startSlotControl({
    transport:
      reach?.control ?? unixSocketControlTransport(join(slotFolder, "control.sock"), signal),
    control,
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
      ...(reach ? { target: reach.ingress } : { socketPath: join(slotFolder, "ingress.sock") }),
      isReady: (signal) => control.isSlotReady(system, slot, signal),
      onActivity: live.managedOrigin
        ? undefined
        : () =>
            live.sandboxes.touchSlot(system, slot).catch((error: unknown) => {
              core.logger.warn(
                { slot, err: (error as Error).name },
                "Sandbox slot activity not noted",
              );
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

function controlSiteOf(
  slot: SandboxSlot,
  site: SlotSite | undefined,
  live: { publicUrl?: string; managedOrigin?: () => Promise<string | null>; slotSites: SlotSites },
) {
  if (!site) return {};
  if ("runUrl" in site)
    return {
      runHosts: { runUrl: site.runUrl, liveUrl: live.publicUrl!, sites: PUBLIC_SUFFIX_SITES },
    };
  return {
    fixedOrigin: async () => {
      const origin = await live.managedOrigin?.();
      return origin ? configuredSlotUrl(slot, origin, live.slotSites) : null;
    },
  };
}

/** Reads of each slot's logs, mail and sandbox API. */
function slotReadouts(
  core: ModuleDependencies,
  slots: readonly SlotSetup[],
): SandboxReadoutService {
  // Opens a runner's socket only per read, so live starts and serves without a runner.
  const transports = new Map(
    slots.map(({ slot, slotFolder, reach }) => [
      slot,
      reach?.readout ??
        unixSocketReadoutTransport(join(slotFolder, "readout.sock"), (signal) =>
          readSlotCredential(slotFolder, signal),
        ),
    ]),
  );
  return createSandboxReadoutService({
    ...core,
    readouts: { transportFor: (slot) => transports.get(slot) ?? null },
  });
}

/** The runner creates the slot credential; until it has, nothing can claim. */
export async function readSlotCredential(
  slotFolder: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    return (
      await readFile(join(slotFolder, "slot-credential"), { encoding: "utf8", signal })
    ).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
