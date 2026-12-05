// Public values.
export {
  createPostgresSandboxDatabases,
  createProcessPrepareLauncher,
  selfHostedSandboxDatabases,
} from "./adapters";
export { createSandboxService, createSlotControlService, sandboxJobs } from "./app";
export { ONE_LIVE_RUN_PER_SLOT, sandboxRuns, sandboxes } from "./db";
export { startSlotControl, startSlotIngress, unixSocketControlTransport } from "./http";
export { readRunnerHealth, SANDBOX_CHILD_UID, startSlotRunner, uidChildLauncher } from "./runner";
export { sandboxServer } from "./sandboxServer";
export { selfHostedAgentSlot } from "./selfHostedAgentSlot";
export { closedCandidateAdmission } from "./adapters";
export {
  AGENT_SLOT_PORT,
  buildDigest,
  requireSandboxAction,
  SandboxSlotBusy,
  MAX_SANDBOX_TICKET_LENGTH,
  readSandboxTicket,
  SANDBOX_END_REASONS,
  SANDBOX_RUN_FAILURES,
  SANDBOX_RUN_STATES,
  SANDBOX_SLOTS,
  SANDBOX_TICKET_LIFETIME_MS,
  sandboxDatabaseName,
  signSandboxTicket,
  slotOrigin,
  STARTING_DATA,
} from "./domain";

// Public types.
export type {
  ClaimedRun,
  SandboxPackage,
  SandboxService,
  SandboxStatus,
  SlotControlService,
  StartedRun,
} from "./app";
export type { AgentSlot } from "./selfHostedAgentSlot";
export type {
  SandboxBuild,
  SandboxEndReason,
  SandboxRunFailure,
  SandboxRunState,
  SandboxSlot,
  SandboxTicket,
  StartingData,
} from "./domain";
export type { ControlRequest, ControlTransport } from "./http";
export type {
  CandidateAdmission,
  CatalogPackage,
  ModulePackageCatalog,
  PrepareExit,
  PrepareLauncher,
  SandboxDatabases,
} from "./ports";
export type { ChildExit, ChildLauncher, SlotRunnerOptions } from "./runner";
