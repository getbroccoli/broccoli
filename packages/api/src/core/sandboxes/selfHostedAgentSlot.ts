import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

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
} from "./app";
import { AGENT_SLOT_PORT, PUBLIC_SUFFIX_SITES } from "./domain";
import {
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";

/**
 * Live's agent slot on a self-hosted install: the sandbox jobs, the control server on the slot
 * folder's `control.sock`, the browser port piped to the runner's `ingress.sock`, and reads of the
 * run's logs and mail through the runner's `readout.sock`. The port is open only while live has
 * the slot's run as ready, so an end closes it at once.
 */
export function selfHostedAgentSlot({
  slotFolder,
  release,
  prepareCommand,
  runUrl,
  publicUrl,
  port = AGENT_SLOT_PORT,
}: {
  slotFolder: string;
  /** `https://*.<parent>`: each run's own host; unset opens runs on the slot port. */
  runUrl?: string;
  /** Live's configured address, which a run URL needs. */
  publicUrl?: string;
  /** Live's release, which every new sandbox runs. */
  release: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
  /** The browser port; tests pass a free one. */
  port?: number;
}) {
  return (
    core: ModuleDependencies,
  ): {
    jobs: JobHandlers;
    events: EventHandlers;
    listen(): Promise<{ close(): Promise<void> }>;
    readouts: SandboxReadoutService;
  } => {
    const databases = selfHostedSandboxDatabases();
    const sandboxes = createSandboxService({
      ...core,
      release,
      databases,
      prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
      runUrl,
    });
    const control = createSlotControlService({
      ...core,
      databases,
      sandboxes,
      // Startup refuses a run URL without live's address.
      runHosts:
        runUrl === undefined
          ? undefined
          : { runUrl, liveUrl: publicUrl!, sites: PUBLIC_SUFFIX_SITES },
    });
    const readouts = agentSlotReadouts(core, slotFolder);
    let ingress: SlotIngress | undefined;
    return {
      readouts,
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
        const relay = await startSlotIngress({
          port,
          socketPath: join(slotFolder, "ingress.sock"),
          isReady: () => control.isSlotReady(PrincipalSecurityContext.system(), "AGENT"),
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
  };
}

/** Reads of the agent slot's logs and mail through the runner's `readout.sock`. */
function agentSlotReadouts(core: ModuleDependencies, slotFolder: string): SandboxReadoutService {
  // Opens the runner's socket only per read, so live starts and serves without a runner.
  const agentReadout = unixSocketReadoutTransport(join(slotFolder, "readout.sock"), () =>
    readSlotCredential(slotFolder),
  );
  return createSandboxReadoutService({
    ...core,
    readouts: { transportFor: (slot) => (slot === "AGENT" ? agentReadout : null) },
  });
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
