import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import { selfHostedSandboxDatabases, createProcessPrepareLauncher } from "./adapters";
import {
  createSandboxService,
  createSlotControlService,
  type SandboxService,
  sandboxJobs,
} from "./app";
import { type SandboxSlot, type SandboxUrls, SLOT_PORTS } from "./domain";
import {
  type SlotIngress,
  startSlotControl,
  startSlotIngress,
  unixSocketControlTransport,
} from "./http";

/** One slot live serves: the socket folder Compose shares with its runner, and its browser port. */
export interface SelfHostedSlot {
  slot: SandboxSlot;
  slotFolder: string;
  /** The browser port; the slot's own by default, tests pass a free one. */
  port?: number;
}

/**
 * Live's sandbox slots on a self-hosted install: one sandbox service and one set of jobs, and per
 * slot a control server on its folder's `control.sock` and a browser port piped to its runner's
 * `ingress.sock`. A port is open only while live has its slot's run as ready, so an end closes it
 * at once. With no slot, live still lists its sandboxes and reads both slots as not set up.
 */
export function selfHostedSlots({
  slots,
  release,
  prepareCommand,
  sandboxUrls,
  publicUrl,
}: {
  slots: readonly SelfHostedSlot[];
  /** Live's release, which every new sandbox runs. */
  release: string;
  /** Runs prepare, the release's own entry, in a process of its own. */
  prepareCommand: readonly string[];
  sandboxUrls: SandboxUrls;
  /** `SELF_HOSTED_PUBLIC_URL`, which fixes each slot's origin when the slot has no address of its own. */
  publicUrl?: string;
}) {
  return (
    core: ModuleDependencies,
  ): {
    sandboxes: SandboxService;
    jobs: JobHandlers;
    events: EventHandlers;
    listen(): Promise<{ close(): Promise<void> }>;
  } => {
    // In memory: a restart reads every runner as not connected until its next call, seconds later.
    const lastContacts = new Map<SandboxSlot, Date>();
    const databases = selfHostedSandboxDatabases();
    const sandboxes = createSandboxService({
      ...core,
      release,
      databases,
      prepareLauncher: createProcessPrepareLauncher({ command: prepareCommand }),
      sandboxUrls,
      runners: {
        composed: slots.map(({ slot }) => slot),
        lastContactAt: (slot) => lastContacts.get(slot) ?? null,
      },
    });
    const control = createSlotControlService({
      ...core,
      databases,
      sandboxes,
      sandboxUrls,
      publicUrl,
    });
    const ingresses = new Map<SandboxSlot, SlotIngress>();
    return {
      sandboxes,
      // With no slot no sandbox can start, so there is no job to run.
      jobs: slots.length > 0 ? sandboxJobs({ sandboxes, logger: core.logger }) : {},
      events: {
        // Events may arrive late or out of order: ready rereads live's state, and an end wins.
        "sandboxes.run_ready": async ({ slot }) => {
          await ingresses.get(slot)?.refresh();
        },
        "sandboxes.run_ended": ({ slot }) => {
          ingresses.get(slot)?.close();
          return Promise.resolve();
        },
      },
      async listen() {
        const listening: { relay: SlotIngress; controlServer: { close(): Promise<void> } }[] = [];
        for (const { slot, slotFolder, port = SLOT_PORTS[slot] } of slots) {
          const controlServer = await startSlotControl({
            transport: unixSocketControlTransport(join(slotFolder, "control.sock")),
            control,
            slot,
            readSlotCredential: () => readSlotCredential(slotFolder),
            onContact: () => lastContacts.set(slot, new Date()),
            logger: core.logger,
          });
          const relay = await startSlotIngress({
            port,
            socketPath: join(slotFolder, "ingress.sock"),
            isReady: () => control.isSlotReady(PrincipalSecurityContext.system(), slot),
          });
          ingresses.set(slot, relay);
          await relay.refresh();
          listening.push({ relay, controlServer });
        }
        return {
          close: async () => {
            for (const { relay, controlServer } of listening) {
              await relay.stop();
              await controlServer.close();
            }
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
