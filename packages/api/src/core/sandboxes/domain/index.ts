// Public values.
export {
  SANDBOX_DATABASE_SIZE_LIMIT,
  SANDBOX_END_REASONS,
  SANDBOX_ROLE_CONNECTION_LIMIT,
  SANDBOX_RUN_FAILURES,
  SANDBOX_RUN_STATES,
  SANDBOX_SLOT_READOUTS,
  STARTING_DATA,
} from "./sandboxValues";
export { RUNNER_CONTACT_WITHIN_MS, slotReadout } from "./slotReadout";
export { parseSandboxName } from "./sandboxName";
export {
  requireSandboxAction,
  requireSandboxCaller,
  SANDBOX_ACTIONS,
  SANDBOX_NOT_FOUND,
} from "./sandboxAuthority";
export { guidanceOf, reportedMigrations } from "./runMigrations";
export { SandboxSlotBusy } from "./sandboxSlotBusy";
export {
  admitRequest,
  childAnswerHeaders,
  contentSecurityPolicy,
  importMapHash,
  policyHeaders,
} from "./browserAdmission";
export { earlierRunCookieExpiries, sandboxCookiePrefix } from "./sandboxCookies";
export { inertText } from "./inertText";
export {
  fitMailPage,
  itemsThatFit,
  LOG_LEVELS,
  logPageSchema,
  logQueryParams,
  mailCursor,
  mailPageAfter,
  mailPageSchema,
  mailQueryParams,
  MAX_CAPTURED_NAME_CHARS,
  MAX_CAPTURED_SUBJECT_BYTES,
  MAX_CAPTURED_TEXT_BYTES,
  MAX_LOG_ENTRIES_PER_READ,
  MAX_LOG_LINE_BYTES,
  MAX_MAILS_PER_READ,
  MAX_READOUT_PAGE_BYTES,
  readLogQuery,
  readMailCursor,
  readMailQuery,
  utf8Prefix,
} from "./sandboxReadout";
export {
  AGENT_SLOT_PORT,
  buildDigest,
  PEOPLE_SLOT_PORT,
  runOrigin,
  sandboxDatabaseName,
  SLOT_NAMES,
  SLOT_PORTS,
  slotOrigin,
} from "./sandboxNames";
// The slots and their run sites, shared with the environment.
export {
  isOwnSite,
  PUBLIC_SUFFIX_SITES,
  readRunUrl,
  runHostOrigin,
  runUrlsOverlap,
  SANDBOX_SLOTS,
} from "../../sandboxSites";
export {
  MAX_SANDBOX_TICKET_LENGTH,
  readSandboxTicket,
  SANDBOX_TICKET_LIFETIME_MS,
  signSandboxTicket,
} from "./sandboxTicket";

// Public types.
export type {
  SandboxBuild,
  SandboxEndReason,
  SandboxRunFailure,
  SandboxRunState,
  SandboxSlotReadout,
  StartingData,
} from "./sandboxValues";
export type {
  CapturedMail,
  LogEntry,
  LogLevelLabel,
  LogPage,
  LogQuery,
  MailPage,
  MailQuery,
} from "./sandboxReadout";
export type { SandboxTicket } from "./sandboxTicket";
export type { AdmissionDecision, BrowserAdmission, BrowserRequest } from "./browserAdmission";
export type { SandboxSlot, SitePolicy } from "../../sandboxSites";
export type { SandboxAction, SandboxOwnership } from "./sandboxAuthority";
export type { ReportedMigrations, RunMigrations } from "./runMigrations";
