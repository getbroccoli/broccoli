// What sandboxes add to core's shared registries.

declare module "@broccoli/sdk/jobs" {
  interface Jobs {
    /** Builds or reopens the run's sandbox database, then hands the run to its slot's runner. */
    "sandboxes.prepareRun": { runId: string };
    /** Stops the sandbox's role from logging in once no run of it is live. */
    "sandboxes.endLogin": { sandboxId: string };
  }
}

export {};
