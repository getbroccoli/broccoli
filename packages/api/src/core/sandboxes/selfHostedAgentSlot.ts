import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import { selfHostedSandboxDatabases, createProcessPrepareLauncher } from "./adapters";
import { createSandboxService, createSlotControlService, sandboxJobs } from "./app";
import { AGENT_SLOT_PORT } from "./domain";
import { startSlotControl, startSlotIngress, unixSocketControlTransport } from "./http";

/**
 * Live's agent slot on a self-hosted install: the sandbox jobs, the control server on the slot
 * folder's `control.sock` and the browser port piped to the runner's `ingress.sock`.
 */
export function selfHostedAgentSlot({
  slotFolder,
  release,
  prepareCommand,
}: {
  slotFolder: string;
  /** Live's release, which every new sandbox runs. */
  release: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
}) {
  return (
    core: ModuleDependencies,
  ): { jobs: JobHandlers; listen(): Promise<{ close(): Promise<void> }> } => {
    const databases = selfHostedSandboxDatabases();
    const sandboxes = createSandboxService({
      ...core,
      release,
      databases,
      prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
    });
    const control = createSlotControlService({ ...core, databases, sandboxes });
    return {
      jobs: sandboxJobs({ sandboxes, logger: core.logger }),
      async listen() {
        const controlServer = await startSlotControl({
          transport: unixSocketControlTransport(join(slotFolder, "control.sock")),
          control,
          readSlotCredential: () => readSlotCredential(slotFolder),
          logger: core.logger,
        });
        const ingress = await startSlotIngress({
          port: AGENT_SLOT_PORT,
          socketPath: join(slotFolder, "ingress.sock"),
        });
        return {
          close: async () => {
            await ingress.close();
            await controlServer.close();
          },
        };
      },
    };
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
