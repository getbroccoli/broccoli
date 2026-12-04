import { readFileSync } from "node:fs";
import type { AgentToolPart } from "@broccoli/sdk/agents";
import type { Decisions } from "@broccoli/sdk/ai";
import type { Approvals } from "@broccoli/sdk/approvals";
import type { BankHolidays } from "@broccoli/sdk/bankHolidays";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees, TermsPartPort } from "@broccoli/sdk/employees";
import { type PerRequest, readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDefinition, ModuleDependencies, ModuleManifest } from "@broccoli/sdk/module";
import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";
import { PrincipalSecurityContext, type SecurityContext } from "@broccoli/sdk/security";
import type { RecordTypeRegistration, RecordTypeRegistry, Records } from "@broccoli/sdk/records";
import type { Tasks } from "@broccoli/sdk/tasks";

import {
  createAiSettingsService,
  createMailSettingsService,
  createPasswordResetEmailService,
} from "../core/instance";
import { createCustomFields, customFieldsManifest } from "../core/customFields";
import { findPendingJobValues } from "../core/jobs";
import type { MigrationJournal } from "../core/db";
import type { Deployment } from "../core/env";
import { type BuiltInModuleManifest, type Modules, startOrder } from "../core/moduleManifest";
import {
  APPROVAL_TRIGGERING_EVENTS,
  approvalsModule,
  createApprovalService,
} from "../core/approvals";
import { createNotifications, notificationsModule } from "../core/notifications";
import { perRequest } from "../core/graphql";
import {
  checkRecordPorts,
  createRecordsHandle,
  recordsManifest,
  withPortReferences,
} from "../core/records";
import { createBankHolidayService, createStaticBankHolidaySource } from "./bankHolidays";
import { companyModule, createCompany } from "./company";
import { moduleProfiles } from "./moduleProfiles";
import { createDemoFillService, type DemoPart, demoModule } from "./demo";
import {
  createEmployeeInviteService,
  createEmployeeSetupService,
  createEmployeesHandle,
  createNotificationPeopleAdapter,
  createPeopleAdapter,
  createWorkingCalendarsAdapter,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeDirectory,
  employeeRecordType,
  employeesModule,
} from "./employees";
import { externalAgentsModule } from "./externalAgents";
import { createImportServices, importsModule, type SetupPart } from "./imports";
import { mcpAgentsModule } from "./mcpAgents";
import {
  checkManualProcesses,
  createManualProcessService,
  createProcessService,
  type ProcessActionRegistration,
  processesModule,
  type TriggeringEventRegistration,
} from "../core/processes";
import { createSlack, slackModule, type SlackUrls } from "./slack";
import { systemModule } from "./system";
import {
  createTaskService,
  TASK_TRIGGERING_EVENTS,
  taskEmailTemplates,
  taskRecordType,
  tasksModule,
} from "../core/tasks";
import { collectRegistrations } from "../utils";

/** A module a build may leave out, as the server lists it. */
export interface OptionalModule {
  definition: ModuleDefinition<OptionalModuleDependencies, OptionalModuleContribution>;
  /** Its own migrations, applied after core's; a module without tables has none. */
  migrations?: MigrationJournal;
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
  /** The processes people start themselves, inside the app, each showing its module's pages. */
  processes?: readonly ManualProcessDeclaration[];
  /** The pages its processes' page steps show. */
  pages?: readonly PageDeclaration[];
}

interface ModuleParts {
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

const employeeSetup = createEmployeeSetupService();

/** Settings that only some modules need, given by the server's `main.ts`. */
export interface ModuleSettings {
  deployment: Deployment;
  brandLookupUrl: string | null;
  slack: SlackUrls;
  /** OpenRouter's API, and `OPENROUTER_API_KEY` or null. */
  openRouter: { url: string; key: string | null };
  broccoliAiUrl: string;
  /** Resend's API, for an owner who chose to send email with their Resend key. */
  resendApiUrl: string;
  /** The modules this build runs, of those it may leave out. */
  modules: readonly OptionalModule[];
}

/** Every module of the API, each given only the dependencies it uses. */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per module's wiring.
export function createModules(
  core: ModuleDependencies,
  {
    deployment,
    brandLookupUrl,
    slack,
    openRouter,
    broccoliAiUrl,
    resendApiUrl,
    modules,
  }: ModuleSettings,
): Modules {
  // Built once: the Slack module serves it and the import reads Slack through it.
  const slackConnection = createSlack({ ...core, slack });
  const aiSettings = createAiSettingsService({ ...core, deployment, openRouter, broccoliAiUrl });
  const mailSettings = createMailSettingsService({ ...core, deployment, resendApiUrl });
  const passwordResetEmail = createPasswordResetEmailService({ ...core, mailSettings });
  const company = createCompany({ ...core, brandLookupUrl });
  const bankHolidays = createBankHolidayService({
    bankHolidaySource: createStaticBankHolidaySource(),
  });
  // Other modules read, set up and lock employees through this handle.
  const employees = createEmployeesHandle(core);
  const records = createRecordsHandle(core.orm, () => allRecordTypes);
  const tasks = createTaskService(core);
  // Approvals cancel through processes, which first need the record types the modules register.
  const approvals = createApprovalService({
    processes: { cancelRunOfRecord: (tx, cancel) => processes.cancelRunOfRecord(tx, cancel) },
  });
  // The modules built into the API that an optional module may depend on, by id.
  const builtIns = { employees, bankHolidays, approvals, tasks, records };
  // What every optional module gets, beside the exports of the modules it depends on.
  const shared: OptionalModuleDependencies = {
    ...core,
    ...builtIns,
    decisions: aiSettings.decisions,
    perRequest,
    readSdl: (moduleUrl, path) => readSdl(moduleUrl, path, readFileSync),
  };
  const ordered = startOrder(modules, Object.keys(shared), Object.keys(builtIns));
  const created = new Map<string, OptionalModuleContribution>();
  for (const { definition } of ordered) {
    const providers = definition.dependsOn.flatMap((id) => {
      const provider = created.get(id);
      return provider ? [[id, provider.exports] as const] : [];
    });
    created.set(definition.id, definition.create({ ...shared, ...Object.fromEntries(providers) }));
  }
  const optionalModules = [...created.values()];
  const moduleDeclarations = ordered.map(({ definition: { id, dependsOn } }) => ({
    id,
    dependsOn,
    ...created.get(id)!,
  }));
  checkRecordPorts(moduleDeclarations);
  // After the ports, so a page's record list meets only well-formed ones.
  const manualProcesses = createManualProcessService({
    processes: checkManualProcesses(moduleDeclarations),
    recordTypes: () => allRecordTypes,
    logger: core.logger,
  });
  // What the optional modules the build runs add to the modules they extend.
  const partsOf = <Key extends keyof ModuleParts>(key: Key): ModuleParts[Key][] =>
    optionalModules.flatMap(({ parts }) => parts?.[key] ?? []);
  const resets = partsOf("reset");
  // The record types a process may run on, registered by the modules that own them.
  const recordTypes = collectRegistrations<RecordTypeRegistration>("record type", [
    { employee: employeeRecordType(core.orm), task: taskRecordType(core.orm) },
    ...optionalModules.flatMap((module) => (module.recordTypes ? [module.recordTypes] : [])),
  ]);
  // Fails the start on a malformed declaration; `loadCustomFields` checks them against stored ones.
  const customFields = createCustomFields({
    ...core,
    employees,
    recordTypes,
    modules: [...created].map(([id, { fields }]) => ({ id, fields })),
    // Built below, as processes read the record types with their custom fields.
    processes: { fieldsInUse: (tx) => processes.fieldsInUse(tx) },
  });
  // After the declarations parse, so a grant names fields already known to be well formed.
  const profiles = moduleProfiles(created, customFields.grantableFields());
  // Processes and notifications read the custom date and person fields through these.
  const recordTypesWithFields = customFields.addTo(recordTypes);
  const notificationPeople = createNotificationPeopleAdapter(core);
  const system = PrincipalSecurityContext.system();
  const notifications = createNotifications({
    ...core,
    recordTypes: recordTypesWithFields,
    // The emails notify steps may name, registered by the modules that own their records.
    emailTemplates: collectRegistrations("notification email template", [
      taskEmailTemplates({
        orm: core.orm,
        readEmployeeNames: notificationPeople.readEmployeeNames,
      }),
    ]),
    people: notificationPeople,
    readMailer: () => mailSettings.readMailer(system),
    readCompanyName: async () => (await company.readStoredCompany(system)).name ?? "",
  });
  const processes = createProcessService({
    ...core,
    tasks,
    people: createPeopleAdapter({ employees }),
    workingCalendars: createWorkingCalendarsAdapter({ employees, bankHolidays }),
    recordTypes: recordTypesWithFields,
    triggeringEvents: collectRegistrations<TriggeringEventRegistration>("triggering event", [
      EMPLOYEE_TRIGGERING_EVENTS,
      TASK_TRIGGERING_EVENTS,
      APPROVAL_TRIGGERING_EVENTS,
    ]),
    findQueuedVersionIds: (tx) =>
      findPendingJobValues(tx, "processes.startRunsAfterCommit", "versionId"),
    // The actions process steps may run, registered by the modules that own them.
    actions: collectRegistrations<ProcessActionRegistration<unknown>>("process action", [
      notifications.actions,
    ]),
  });
  // Every path that clears the people resets modules, processes and tasks too, back to a fresh workspace.
  const deleteAllEmployees: typeof employeeSetup.deleteAllEmployees = async (ctx, tx) => {
    // Modules' locks first: turning time off on holds its policies while its allowances wait on employee rows.
    for (const reset of resets) await reset.lock?.(ctx, tx);
    // Then the processes: a run's start locks its process before it creates tasks.
    await processes.lockProcesses(ctx, tx);
    // Then the tasks: a task change can create tasks for employees before it commits.
    await tasks.lockTasks(ctx, tx);
    // Employees next: their assignments, allowances and ledger lines point at the policies.
    await employeeSetup.deleteAllEmployees(ctx, tx);
    for (const reset of resets) await reset.reset(ctx, tx);
    await processes.resetProcesses(ctx, tx);
    await tasks.resetTasks(ctx, tx);
  };
  // Built once: the employees module serves it and setup's last step invites through it.
  const invites = createEmployeeInviteService({
    ...core,
    mailSettings,
    readCompany: company.readStoredCompany,
    profiles,
  });
  // Built once: the import serves them and the external agent puts its files through them.
  const importServices = createImportServices({
    ...core,
    slack: slackConnection,
    decisions: aiSettings.decisions,
    originalFileReader: aiSettings.originalFileReader,
    prepareDemoFill: createDemoFillService({
      demoParts: partsOf("demo"),
      tasks,
    }).prepareDemoFill,
    invites,
    setupParts: partsOf("setup"),
    deleteAllEmployees,
  });
  const manifests: BuiltInModuleManifest[] = [
    systemModule({
      ...core,
      mode: deployment.mode,
      aiSettings,
      mailSettings,
      passwordResetEmail,
      addApprovedPeople: importServices.addApprovedPeople,
      deleteAllEmployees,
      deleteFinishedImport: importServices.deleteFinishedImport,
    }),
    employeesModule({
      ...core,
      mode: deployment.mode,
      invites,
      termsParts: partsOf("termsPart"),
      customFields,
      profiles,
      recordTypes: () => allRecordTypes,
    }),
    companyModule(company),
    demoModule({ orm: core.orm, transact: core.transact, deleteAllEmployees }),
    slackModule(slackConnection),
    importsModule(importServices),
    externalAgentsModule({ ...core, mode: deployment.mode, imports: importServices }),
    mcpAgentsModule({
      ...core,
      tasks,
      toolParts: partsOf("agentTools"),
    }),
    ...optionalModules,
    tasksModule({ ...core, tasks, customFields }),
    processesModule({ logger: core.logger, processes, manualProcesses }),
    notificationsModule({ logger: core.logger, notifications }),
    approvalsModule({ logger: core.logger, approvals }),
    customFieldsManifest(customFields),
  ];
  // Every record type the modules register, for history, cloning and the records handle.
  const allRecordTypes = customFields.addTo(
    withPortReferences(
      collectRegistrations(
        "record type",
        manifests.flatMap(({ recordTypes }) => (recordTypes ? [recordTypes] : [])),
      ),
    ),
  );
  return {
    manifests: [...manifests, recordsManifest(core, allRecordTypes)],
    setupDemo: {
      prepareStart: importServices.prepareDemoStart,
      deleteAllEmployees,
    },
    addApprovedPeople: importServices.addApprovedPeople,
    employeeDirectory: employeeDirectory(core.orm),
    profiles,
    passwordResetEmail,
    migrations: ordered.flatMap(({ migrations }) => (migrations ? [migrations] : [])),
    loadCustomFields: customFields.load,
  };
}
