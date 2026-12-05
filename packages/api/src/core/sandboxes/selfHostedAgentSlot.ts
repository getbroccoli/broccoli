import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import { selfHostedSandboxDatabases, createProcessPrepareLauncher } from "./adapters";
import { createSandboxService, createSlotControlService, sandboxJobs } from "./app";
import { AGENT_SLOT_PORT } from "./domain";
import {
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";

/**
 * Live's agent slot on a self-hosted install: the sandbox jobs, the control server on the slot
 * folder's `control.sock` and the browser port piped to the runner's `ingress.sock`. The port is
 * open only while live has the slot's run as ready, so an end closes it at once.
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
  ): {
    jobs: JobHandlers;
    events: EventHandlers;
    listen(): Promise<{ close(): Promise<void> }>;
  } => {
    const databases = selfHostedSandboxDatabases();
    const sandboxes = createSandboxService({
      ...core,
      release,
      databases,
      prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
    });
    const control = createSlotControlService({ ...core, databases, sandboxes });
    let ingress: SlotIngress | undefined;
    /** Counts the slot's events, so a state read at listen never overrides a later event. */
    let eventsSeen = 0;
    return {
      jobs: sandboxJobs({ sandboxes, logger: core.logger }),
      events: {
        "sandboxes.run_ready": ({ slot }) => {
          if (slot === "AGENT") {
            eventsSeen++;
            ingress?.open();
          }
          return Promise.resolve();
        },
        "sandboxes.run_ended": ({ slot }) => {
          if (slot === "AGENT") {
            eventsSeen++;
            ingress?.close();
          }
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
          port: AGENT_SLOT_PORT,
          socketPath: join(slotFolder, "ingress.sock"),
        });
        ingress = relay;
        const seenBefore = eventsSeen;
        const ready = await control.isSlotReady(PrincipalSecurityContext.system(), "AGENT");
        if (ready && eventsSeen === seenBefore) relay.open();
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

/** The runner creates the slot credential; until it has, nothing can claim. */
async function readSlotCredential(slotFolder: string): Promise<string | null> {
  try {
    return (await readFile(join(slotFolder, "slot-credential"), "utf8")).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
