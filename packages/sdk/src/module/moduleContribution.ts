import type { AgentToolPart } from "../agents";
import type { Tx } from "../db";
import type { Employee, TermsPartPort } from "../employees";
import type { NotificationEmailTemplate } from "../notifications";
import type {
  PageDeclaration,
  ProcessActionRegistrations,
  ProcessDeclaration,
  TriggeringEventRegistration,
} from "../processes";
import type { RecordExportRegistration, RecordTypeRegistry } from "../records";
import type { PermissionProfile, SecurityContext } from "../security";
import type { AppPageDeclaration, PageActionRegistration } from "./appPages";
import type { ModuleManifest } from "./moduleManifest";

/**
 * Everything a module's `create` may return: its manifest, its record types, its pages and
 * processes, and its parts of the modules it extends. `defineModule` checks these keys.
 */
export interface ModuleContribution extends ModuleManifest {
  recordTypes?: RecordTypeRegistry;
  /**
   * The words its own causes show in History, by a lowercase namespaced key such as
   * `acme.expenses.submitted`; startup refuses another module's key or a duplicate.
   */
  historyCauses?: Readonly<Record<string, string>>;
  /** The handles it offers the modules that depend on it, which get them under its id. */
  exports?: object;
  /** Each part it has; a module may offer only some, such as a reset for its own tables. */
  parts?: Partial<ModuleParts>;
  /** The processes people start themselves inside the app, or events start, each showing its module's pages. */
  processes?: readonly ProcessDeclaration[];
  /** The pages its processes' page steps show. */
  pages?: readonly PageDeclaration[];
  /** The actions its process steps may run, by name. */
  processActions?: ProcessActionRegistrations;
  /** Its events that may start a process, by type. */
  triggeringEvents?: Readonly<Record<string, TriggeringEventRegistration>>;
  /** The pages it shows in the main layout at their own addresses. */
  appPages?: readonly AppPageDeclaration[];
  /** The actions its app pages' buttons call, by name, each starting with its module id. */
  pageActions?: Readonly<Record<string, PageActionRegistration<unknown>>>;
  /** The formats people can export records in, by name, each starting with its module id. */
  recordExports?: Readonly<Record<string, RecordExportRegistration>>;
  /** The emails its notify steps may send, by key, each starting with its module id. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each key has its own values.
  emailTemplates?: Readonly<Record<string, NotificationEmailTemplate<any>>>;
}

/** A module's parts of the modules it extends. */
export interface ModuleParts {
  setup: SetupPart;
  demo: DemoPart;
  reset: ResetPart;
  termsPart: TermsPartPort;
  agentTools: AgentToolPart;
}

/** A module's part of finishing setup: the choice its own setup page made. */
export interface SetupPart {
  /** The key of its choice in what finishing setup sends, such as the module's id. */
  key: string;
  /** Checks the choice, refusing it as invalid input, and returns how to apply it in setup's transaction. */
  prepare(choice: unknown): (ctx: SecurityContext, tx: Tx) => Promise<void>;
}

/** A module's part of the demo company, written once its people exist. */
export interface DemoPart {
  /**
   * Fills it in the caller's transaction, as the system; a package's part also runs once per sandbox
   * database on server start, with the same people. A package's part may return sample people to
   * give its own profiles to, which only a sandbox grants.
   */
  fill: (
    ctx: SecurityContext,
    tx: Tx,
    people: readonly Employee[],
  ) => Promise<void | readonly { employeeId: string; profile: PermissionProfile }[]>;
}

/** A module's part of a workspace reset: what it locks first, if anything, and how it clears its data once the people are gone. */
export interface ResetPart {
  lock?(ctx: SecurityContext, tx: Tx): Promise<void>;
  reset(ctx: SecurityContext, tx: Tx): Promise<void>;
}
