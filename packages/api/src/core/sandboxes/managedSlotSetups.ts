import { join } from "node:path";
import type { Logger } from "@getbroccoli/sdk";

import type { ManagedSandboxEnv } from "../env";
import { managedSandboxDatabases, slotReadoutTransport } from "./adapters";
import { SANDBOX_SLOTS, SLOT_NAMES } from "./domain";
import type { SandboxDatabases } from "./ports";
import {
  liveSessionControlTransport,
  slotSessionDialer,
  SLOT_BROWSER_PORT,
  SLOT_READOUT_ALPN,
} from "./http";
import { readSlotCredential, type SlotSetup } from "./selfHostedSlots";

export const SANDBOX_SLOT_FOLDER = "/run/broccoli/slots";
const LIVE_TLS_FOLDER = "/run/broccoli/slot-tls";

/** Provides endpoints only for slots with an assigned HTTPS origin. */
export function managedSlotsConfiguration(
  { origins, volumeBytes }: ManagedSandboxEnv,
  logger: Logger,
): { slots: SlotSetup[]; databases: SandboxDatabases } {
  const slots = SANDBOX_SLOTS.flatMap((slot) => {
    const fixedOrigin = origins[slot];
    if (!fixedOrigin) return [];
    const name = SLOT_NAMES[slot];
    const slotFolder = join(SANDBOX_SLOT_FOLDER, name);
    const host = `sandbox-${name}`;
    const readCredential = (signal: AbortSignal) => readSlotCredential(slotFolder, signal);
    const dial = slotSessionDialer({ slot, host, tlsFolder: join(LIVE_TLS_FOLDER, name) });
    const control = liveSessionControlTransport({
      slot,
      logger,
      async dial(purpose, signal) {
        if (!(await readCredential(signal))) throw new Error("The slot has no credential yet");
        return dial(purpose, signal);
      },
    });
    return [
      {
        slot,
        slotFolder,
        site: { fixedOrigin },
        reach: {
          control,
          ingress: { host, port: SLOT_BROWSER_PORT },
          readout: slotReadoutTransport(
            { createConnection: (signal) => dial(SLOT_READOUT_ALPN, signal) },
            readCredential,
          ),
        },
      },
    ];
  });
  return { slots, databases: managedSandboxDatabases(volumeBytes) };
}
