// What sandboxes add to core's shared registries.

import type { SandboxSlot } from "../domain";

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** Live recorded the run's child as ready; the slot's browser port opens. */
    "sandboxes.run_ready": { runId: string; slot: SandboxSlot };
    /** A fresh exact claim waits for its own Ready report before the slot opens again. */
    "sandboxes.run_claimed": { runId: string; slot: SandboxSlot };
    /** The run ended; the slot's browser port closes its connections. */
    "sandboxes.run_ended": { runId: string; slot: SandboxSlot };
    /** The owner, or the agent they let publish by itself, requested a release of a preview's version. */
    "sandboxes.version_publish_requested": {
      buildId: string;
      sandboxId: string;
      sandboxName: string;
      approvedBy: string;
      module: string;
      version: string;
      byAgent: boolean;
    };
  }
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    /** Builds or reopens the run's sandbox database, then hands the run to its slot's runner. */
    "sandboxes.prepareRun": { runId: string };
    /** Stops the sandbox's role from logging in once no run of it is live. */
    "sandboxes.endLogin": { sandboxId: string };
    /** Ends each released run whose sandbox database is above the size limit. */
    "sandboxes.checkSizes": Record<never, never>;
    /** Every minute: restarts agent previews on live's new baseline with the same packages. */
    "sandboxes.followLive": Record<never, never>;
    /** Every five minutes: ends live runs of sandboxes nobody used for two hours. */
    "sandboxes.stopIdleRuns": Record<never, never>;
    /** Every night: deletes agent sandboxes nobody used for seven days, with their databases. */
    "sandboxes.deleteUnusedAgentSandboxes": Record<never, never>;
  }
}

export {};
