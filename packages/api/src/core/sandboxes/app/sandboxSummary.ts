import type { ListedSandbox } from "../db";
import type {
  SandboxEndReason,
  SandboxRunState,
  SandboxSlot,
  SandboxSlotReadout,
  StartingData,
} from "../domain";

export interface SandboxesOverview {
  /** Live's release, which every new sandbox runs. */
  release: string;
  slots: { slot: SandboxSlot; url: string; readout: SandboxSlotReadout }[];
  items: SandboxSummary[];
}

/** A stored sandbox as the owner sees it; it holds no secret. */
export interface SandboxSummary {
  id: string;
  name: string;
  slot: SandboxSlot;
  startingData: StartingData;
  release: string;
  /** Who created it, themselves or through their agent: their name, or their email when they have none. */
  createdBy: string;
  createdByAgent: boolean;
  lastUsedAt: Date;
  run: {
    id: string;
    state: SandboxRunState;
    endReason: SandboxEndReason | null;
    startedAt: Date;
    endedAt: Date | null;
  } | null;
}

/** A listed sandbox without its secrets, as the owner sees it. */
export function summaryOf({
  sandbox,
  creatorName,
  creatorEmail,
  latestRun,
}: ListedSandbox): SandboxSummary {
  return {
    id: sandbox.id,
    name: sandbox.name,
    slot: sandbox.slot,
    startingData: sandbox.startingData,
    release: sandbox.build.release,
    createdBy: creatorName || (creatorEmail ?? ""),
    // Only agents start sandboxes in the agent slot.
    createdByAgent: sandbox.slot === "AGENT",
    lastUsedAt: sandbox.lastUsedAt,
    run: latestRun && {
      id: latestRun.id,
      state: latestRun.state,
      endReason: latestRun.endReason,
      startedAt: latestRun.startedAt,
      endedAt: latestRun.endedAt,
    },
  };
}
