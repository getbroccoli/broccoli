/** The slots a sandbox runs in: one only agents start sandboxes in, one only people do. */
export const SANDBOX_SLOTS = ["AGENT", "PEOPLE"] as const;
export type SandboxSlot = (typeof SANDBOX_SLOTS)[number];

/** What a new sandbox's database starts with; only demo data exists so far. */
export const STARTING_DATA = [
  "DEMO_DATA",
  "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
  "MASKED_SNAPSHOT",
  "FULL_SNAPSHOT",
] as const;
export type StartingData = (typeof STARTING_DATA)[number];

/** A run's life: live prepares its database, hands it to the runner, the child serves it, then it ends. */
export const SANDBOX_RUN_STATES = ["PREPARING", "RELEASING", "READY", "ENDED", "FAILED"] as const;
export type SandboxRunState = (typeof SANDBOX_RUN_STATES)[number];

export const SANDBOX_END_REASONS = [
  "STOPPED_BY_PERSON",
  "IDLE",
  "RESET",
  "SLOT_TAKEN",
  "FAILED",
] as const;
export type SandboxEndReason = (typeof SANDBOX_END_REASONS)[number];

/** Why a runner reports its child failed: differing migrations, or any other start failure. */
export const SANDBOX_RUN_FAILURES = ["APPLIED_MIGRATION_DIFFERS", "START_FAILED"] as const;
export type SandboxRunFailure = (typeof SANDBOX_RUN_FAILURES)[number];

/** What a sandbox runs: live's release and, later, module packages by digest. */
export interface SandboxBuild {
  release: string;
  packages: readonly string[];
}

/** Why a slot can or can't take a new sandbox now, as live sees it. */
export const SANDBOX_SLOT_READOUTS = [
  "SLOT_NOT_SET_UP",
  "RUNNER_NOT_CONNECTED",
  "SLOT_BUSY",
  "SLOT_FREE",
] as const;
export type SandboxSlotReadout = (typeof SANDBOX_SLOT_READOUTS)[number];
