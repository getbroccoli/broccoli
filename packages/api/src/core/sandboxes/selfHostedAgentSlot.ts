import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import {
  closedCandidateAdmission,
  createProcessPrepareLauncher,
  selfHostedSandboxDatabases,
} from "./adapters";
import {
  createSandboxService,
  createSlotControlService,
  sandboxJobs,
  type SandboxService,
} from "./app";
import { AGENT_SLOT_PORT } from "./domain";
import {
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";
import type { ModulePackageCatalog } from "./ports";

/** Live's agent slot: the one sandbox service of a composition, and the slot's jobs and servers. */
export interface AgentSlot {
  /** The same service for the same `core`, so modules and the slot share it. */
  sandboxes: (core: ModuleDependencies) => SandboxService;
  slots: (core: ModuleDependencies) => {
    jobs: JobHandlers;
    events: EventHandlers;
    listen(): Promise<{ close(): Promise<void> }>;
  };
}

/**
 * Live's agent slot on a self-hosted install: the sandbox service and jobs, the control server on
 * the slot folder's `control.sock` and the browser port piped to the runner's `ingress.sock`. The
 * port is open only while live has the slot's run as ready, so an end closes it at once. No build
 * with module packages is admitted.
 */
export function selfHostedAgentSlot({
  slotFolder,
  release,
  prepareCommand,
  packages,
  port = AGENT_SLOT_PORT,
}: {
  slotFolder: string;
  /** Live's release, which every new sandbox runs. */
  release: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
  /** The stored module packages builds name. */
  packages: ModulePackageCatalog;
  /** The browser port; tests pass a free one. */
  port?: number;
}): AgentSlot {
  const databases = selfHostedSandboxDatabases();
  const services = new WeakMap<ModuleDependencies, SandboxService>();
  const sandboxesOf = (core: ModuleDependencies) => {
    const built =
      services.get(core) ??
      createSandboxService({
        ...core,
        release,
        databases,
        prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
        admission: closedCandidateAdmission,
        packages,
      });
    services.set(core, built);
    return built;
  };
  return {
    sandboxes: sandboxesOf,
    slots: (core) => {
      const sandboxes = sandboxesOf(core);
      const control = createSlotControlService({ ...core, databases });
      let ingress: SlotIngress | undefined;
      return {
        jobs: sandboxJobs({ sandboxes, logger: core.logger }),
        events: {
          // Events may arrive late or out of order: ready rereads live's state, and an end wins.
          "sandboxes.run_ready": async ({ slot }) => {
            if (slot === "AGENT") await ingress?.refresh();
          },
          "sandboxes.run_ended": ({ slot }) => {
            if (slot === "AGENT") ingress?.close();
            return Promise.resolve();
          },
        },
        async listen() {
          const controlServer = await startSlotControl({
            transport: unixSocketControlTransport(join(slotFolder, "control.sock")),
            control,
            readSlotCredential: () => readSlotCredential(slotFolder),
            logger: core.logger,
          });
          const system = PrincipalSecurityContext.system();
          const relay = await startSlotIngress({
            port,
            socketPath: join(slotFolder, "ingress.sock"),
            isReady: () => control.isSlotReady(system, "AGENT"),
            onActivity: () =>
              sandboxes.touchSlot(system, "AGENT").catch((error: unknown) => {
                core.logger.warn({ err: (error as Error).name }, "Sandbox slot activity not noted");
              }),
          });
          ingress = relay;
          await relay.refresh();
          return {
            close: async () => {
              await relay.stop();
              await controlServer.close();
            },
          };
        },
      };
    },
  };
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
