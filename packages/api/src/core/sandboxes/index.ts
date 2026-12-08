// Public values.
export {
  configuredCandidateAdmission,
  createPostgresSandboxDatabases,
  createProcessPrepareLauncher,
  loadPackagedReleaseIdentity,
  selfHostedSandboxDatabases,
  unixSocketReadoutTransport,
} from "./adapters";
export {
  createSandboxReadoutService,
  createBuildApprovals,
  type BuildApprovals,
  canStartReleaseAttempt,
  createSandboxService,
  createSlotControlService,
  SANDBOX_READOUT_REFUSALS,
  SandboxReadoutRefused,
  sandboxJobs,
} from "./app";
export { captureMailFor, ONE_LIVE_RUN_PER_SLOT, sandboxRuns, sandboxes } from "./db";
export { startSlotControl, startSlotIngress, unixSocketControlTransport } from "./http";
export {
  ManagedCleanupFailed,
  MANAGED_RUNS_FOLDER,
  readRunnerHealth,
  recordReleaseStep,
  removeSandboxUidResidue,
  SANDBOX_CHILD_UID,
  startSlotRunner,
  uidChildLauncher,
} from "./runner";
export { sandboxServer } from "./sandboxServer";
export { managedSlotsConfiguration, SANDBOX_SLOT_FOLDER } from "./managedSlotSetups";
export { selfHostedSlots } from "./selfHostedSlots";
export {
  buildDigest,
  isPeopleSlot,
  DEFAULT_LOG_ENTRIES_PER_READ,
  graphqlOperation,
  graphqlRelayReply,
  importMapHash,
  logPageSchema,
  mailPageSchema,
  MAX_LOG_ENTRIES_PER_READ,
  MAX_MAILS_PER_READ,
  requireSandboxAction,
  requireSandboxCaller,
  SandboxMigrationProofFailed,
  SandboxSlotBusy,
  MAX_SANDBOX_TICKET_LENGTH,
  readSandboxTicket,
  SANDBOX_END_REASONS,
  SANDBOX_ROLE_CONNECTION_LIMIT,
  SANDBOX_RUN_FAILURES,
  SANDBOX_RUN_STATES,
  SANDBOX_SLOT_READOUTS,
  SANDBOX_SLOTS,
  SELF_HOSTED_SANDBOX_SLOTS,
  SLOT_NAMES,
  SANDBOX_TICKET_LIFETIME_MS,
  sandboxDatabaseName,
  sandboxLogLevel,
  sandboxLogModule,
  sandboxMailCursor,
  sandboxPersonName,
  signSandboxTicket,
  slotOrigin,
  STARTING_DATA,
} from "./domain";

// Public types.
export type {
  ClaimedRun,
  RunHosts,
  SandboxPackage,
  SandboxReadoutRefusal,
  SandboxReadoutService,
  SandboxService,
  SandboxesOverview,
  SandboxSlotStatus,
  SandboxStatus,
  SandboxSummary,
  SlotControlService,
  SlotRunners,
  StartedRun,
} from "./app";
export type { SandboxSlots, SlotSetup } from "./selfHostedSlots";
export type {
  CapturedMail,
  LogEntry,
  LogLevelLabel,
  LogPage,
  MailPage,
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
  ReadoutTransport,
  SandboxDatabases,
  SlotReadouts,
} from "./ports";
export type { ChildExit, ChildLauncher, SlotRunnerOptions } from "./runner";
export type { ModuleBuild } from "./db";
export { reconcileReleaseForJobAdmission, type JobAdmissionRelease } from "./db";
