import { ApplicationError } from "@getbroccoli/sdk";

import type { SandboxSlot } from "../../sandboxSites";
import { slotLabel } from "./sandboxNames";

/**
 * A start found the slot taken by another run. It names that run only to a caller who may stop
 * it, so the caller can confirm replacing exactly that run.
 */
export class SandboxSlotBusy extends ApplicationError {
  readonly runningRunId: string | null;

  constructor(slot: SandboxSlot, runningRunId: string | null) {
    super("CONFLICT", `The ${slotLabel(slot)} slot is busy; stop its sandbox first.`);
    this.name = "SandboxSlotBusy";
    this.runningRunId = runningRunId;
  }
}
