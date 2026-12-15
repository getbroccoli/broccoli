// Public values.
export {
  configuredCandidateAdmission,
  createPostgresSandboxDatabases,
  createProcessPrepareLauncher,
  loadPackagedReleaseIdentity,
  managedRemoteBackups,
  selfHostedSandboxDatabases,
  liveDatabaseCopy,
  stockReleaseBackup,
  unixSocketReadoutTransport,
} from "./adapters";
export {
  createSandboxReadoutService,
  createBuildApprovals,
  type BuildApprovals,
  backupBeforeUpdate,
  markUpdateServed,
  prepareSupervisedBuild,
  retainInstallationBackups,
  retainReleaseBackups,
  rollbackPendingUpdate,
  createSandboxService,
  createSlotControlService,
  LiveBuildStartupError,
  readStartupLiveBuild,
  SANDBOX_READOUT_REFUSALS,
  SandboxReadoutRefused,
  sandboxJobs,
} from "./app";
export {
  captureMailFor,
  claimPackageDemo,
  ONE_LIVE_RUN_PER_SLOT,
  sandboxRuns,
  sandboxes,
} from "./db";
export { buildManifestInstalled, readReleaseBackupRows, recordReleaseFailure } from "./db";
export {
  startSlotControl,
  startSlotIngress,
  type LiveSandboxReviewContext,
  unixSocketControlTransport,
} from "./http";
export {
  ManagedCleanupFailed,
  MANAGED_RUNS_FOLDER,
  readRunnerHealth,
  recordRefusedPackage,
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
  APP_MENU_WARNING_CODES,
  buildDigest,
  DEFAULT_LOG_ENTRIES_PER_READ,
  failedMigration,
  RELEASE_FAILURES,
  PreviewChangedError,
  previewStateOf,
  PUBLISH_OUTCOMES,
  publishOutcomeOf,
  releaseFailureOf,
  releaseRevert,
  graphqlOperation,
  graphqlRelayReply,
  importMapHash,
  logPageSchema,
  mailPageSchema,
  MAX_LOG_ENTRIES_PER_READ,
  MAX_MAILS_PER_READ,
  requireSandboxAction,
  OWNER_RESTART_REFUSAL,
  requireBuildOwner,
  requireSandboxCaller,
  SandboxMigrationProofFailed,
  SandboxSlotBusy,
  MAX_SANDBOX_TICKET_LENGTH,
  readSandboxTicket,
  SANDBOX_END_REASONS,
  SANDBOX_REVIEW_RECORD_TYPE,
  SANDBOX_ROLE_CONNECTION_LIMIT,
  SANDBOX_RUN_FAILURES,
  SANDBOX_RUN_STATES,
  SANDBOX_STARTING_DATABASES,
  SANDBOX_SLOTS,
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
  SUPPORTED_STARTING_DATA,
} from "./domain";

// Public types.
export type {
  ClaimedRun,
  ReleaseCapability,
  ReleaseRevertPreview,
  RunHosts,
  SandboxPackage,
  SandboxReadoutRefusal,
  SandboxReadoutService,
  SandboxService,
  SandboxesOverview,
  SandboxStatus,
  SandboxSummary,
  SlotControlService,
  SlotRunners,
  StartedRun,
} from "./app";
export type { SandboxSlots, SlotSetup } from "./selfHostedSlots";
export type {
  AppMenuWarning,
  BackupIdentity,
  CapturedMail,
  LogEntry,
  LogLevelLabel,
  LogPage,
  MailPage,
  PreviewState,
  PublishOutcome,
  SandboxBuild,
  SandboxEndReason,
  SandboxRunFailure,
  SandboxPersonRefusal,
  SandboxRunState,
  SandboxSlot,
  SandboxTicket,
  SamplePerson,
  StartingData,
  SupportedStartingData,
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
export {
  encodePrepareSeed,
  MAX_PREPARE_SEED_BYTES,
  prepareSeedError,
  readPrepareSeed,
  type LiveSettingsSeed,
  type PrepareSeed,
} from "./ports";
export { type ModuleBuild } from "./db";
export { reconcileReleaseForJobAdmission, type JobAdmissionRelease } from "./db";
export {
  activateRequestedRelease,
  type ReleaseActivationSelection,
  type ReleaseActivationWriter,
} from "./db";
export {
  REVIEW_PEOPLE_LIMIT,
  REVIEW_PERSON_JOB_TITLE_MAX_LENGTH,
  REVIEW_PERSON_LABEL_MAX_LENGTH,
  REVIEW_PERSON_NAME_MAX_LENGTH,
  REVIEW_RETURN_PATH_DEFAULT,
  safeReviewReturnPath,
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
} from "./domain";
export {
  createSlotPreparation,
  managedSlotPreparation,
  type SlotPreparation,
} from "./slotPreparation";
