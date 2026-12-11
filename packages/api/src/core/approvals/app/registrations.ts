// What this module adds to core's shared registries.

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** Requests whose run must have started by the next round before the commit, by event id. */
    "approvals.approval_start_expected": { eventIds: string[] };
  }
}

export {};
