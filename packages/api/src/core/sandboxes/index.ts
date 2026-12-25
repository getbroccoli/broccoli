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
  SandboxReadoutRefused,
  sandboxJobs,
} from "./app";
export { captureMailFor, claimPackageDemo, sandboxRuns, sandboxes } from "./db";
export { buildManifestInstalled, recordReleaseFailure } from "./db";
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
  OWNER_RESTART_REFUSAL,
  requireBuildOwner,
  requireSandboxCaller,
  SandboxMigrationProofFailed,
  SandboxSlotBusy,
  SANDBOX_REVIEW_RECORD_TYPE,
  SANDBOX_ROLE_CONNECTION_LIMIT,
  SANDBOX_STARTING_DATABASES,
  SLOT_NAMES,
  sandboxLogLevel,
  sandboxLogModule,
  sandboxMailCursor,
  sandboxPersonName,
  signSandboxTicket,
  STARTING_DATA,
  SUPPORTED_STARTING_DATA,
} from "./domain";

// Public types.
export type {
  ClaimedRun,
  ReleaseCapability,
  ReleaseRevertPreview,
  SandboxReadoutService,
  SandboxService,
  SandboxesOverview,
  SandboxStatus,
  SandboxSummary,
  SlotControlService,
  StartedRun,
} from "./app";
export type { SandboxSlots } from "./selfHostedSlots";
export type {
  AppMenuWarning,
  BackupIdentity,
  SandboxBuild,
  SandboxSlot,
  SamplePerson,
  SupportedStartingData,
} from "./domain";
export type { ControlTransport } from "./http";
export type {
  CatalogPackage,
  ModulePackageCatalog,
  PrepareLauncher,
  SandboxDatabases,
} from "./ports";
export type { ChildLauncher } from "./runner";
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
export { activateRequestedRelease } from "./db";
export {
  REVIEW_PEOPLE_LIMIT,
  REVIEW_PERSON_JOB_TITLE_MAX_LENGTH,
  REVIEW_PERSON_LABEL_MAX_LENGTH,
  REVIEW_PERSON_NAME_MAX_LENGTH,
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
} from "./domain";
export { managedSlotPreparation, type SlotPreparation } from "./slotPreparation";
