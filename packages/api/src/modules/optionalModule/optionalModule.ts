import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Decisions } from "@getbroccoli/sdk/ai";
import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees, TermsPartPort } from "@getbroccoli/sdk/employees";
import type { PerRequest } from "@getbroccoli/sdk/graphql";
import type {
  AppPageDeclaration,
  ModuleDefinition,
  ModuleDependencies,
  ModuleManifest,
  ModuleOptionsReader,
  PageActionRegistration,
} from "@getbroccoli/sdk/module";
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";
import type {
  ProcessDeclaration,
  TriggeringEventRegistration,
  PageDeclaration,
  ProcessActionRegistrations,
} from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistry, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Tasks } from "@getbroccoli/sdk/tasks";

import type { MigrationJournal } from "../../core/db";
import type { PackageWeb } from "../../core/moduleManifest";
import type { DemoPart } from "../demo";
import type { SetupPart } from "../imports";

/** A module a build may leave out, as the server lists it. */
export interface OptionalModule {
  definition: ModuleDefinition<OptionalModuleDependencies, OptionalModuleContribution>;
  /** Its own migrations, applied after core's; a module without tables has none. */
  migrations?: MigrationJournal;
  /** A module package's browser side; built-in modules have none. */
  web?: PackageWeb;
}

/** What an optional module's `create` may take: the core's services and its hosts' handles. */
export type OptionalModuleDependencies = ModuleDependencies & {
  employees: Employees;
  bankHolidays: BankHolidays;
  approvals: Approvals;
  tasks: Tasks;
  records: Records;
  decisions: Decisions;
  perRequest: PerRequest;
  /** Its own options, which admins change in Settings. */
  options: ModuleOptionsReader;
  /** Reads an SDL file next to the module's code, such as its GraphQL schema. */
  readSdl: (moduleUrl: string, path: string) => string;
};

/** What an optional module adds: its manifest, its record types and its parts of the modules it extends. */
export interface OptionalModuleContribution extends ModuleManifest {
  recordTypes?: RecordTypeRegistry;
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
  /** The emails its notify steps may send, by key, each starting with its module id. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each key has its own values.
  emailTemplates?: Readonly<Record<string, NotificationEmailTemplate<any>>>;
}

export interface ModuleParts {
  setup: SetupPart;
  demo: DemoPart;
  reset: ResetPart;
  termsPart: TermsPartPort;
  agentTools: AgentToolPart;
}

/** A module's part of a workspace reset: what it locks first, if anything, and how it clears its data once the people are gone. */
export interface ResetPart {
  lock?(ctx: SecurityContext, tx: Tx): Promise<void>;
  reset(ctx: SecurityContext, tx: Tx): Promise<void>;
}
