// What sandboxes add to core's shared registries.

import type { SandboxSlot } from "../domain";

declare module "@broccoli/sdk/events" {
  interface DomainEvents {
    /** Live recorded the run's child as ready; the slot's browser port opens. */
    "sandboxes.run_ready": { runId: string; slot: SandboxSlot };
    /** The run ended; the slot's browser port closes its connections. */
    "sandboxes.run_ended": { runId: string; slot: SandboxSlot };
  }
}

declare module "@broccoli/sdk/jobs" {
  interface Jobs {
    /** Builds or reopens the run's sandbox database, then hands the run to its slot's runner. */
    "sandboxes.prepareRun": { runId: string };
    /** Stops the sandbox's role from logging in once no run of it is live. */
    "sandboxes.endLogin": { sandboxId: string };
    /** Ends each released run whose sandbox database is above the size limit. */
    "sandboxes.checkSizes": Record<never, never>;
  }
}

export {};
