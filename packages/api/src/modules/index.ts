import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import type { RecordTypeRegistration } from "@broccoli/sdk/records";

import { createAiSettingsService } from "../core/instance";
import { createAgentTokenService } from "../core/agentAccess";
import { createCustomFields, customFieldsManifest } from "../core/customFields";
import { SANDBOX_JOURNAL } from "../core/db";
import { findPendingJobValues } from "../core/jobs";
import type { BuiltInModuleManifest, Modules } from "../core/moduleManifest";
import { moduleOptionsManifest } from "../core/moduleOptions";
import {
  APPROVAL_TRIGGERING_EVENTS,
  approvalsModule,
  createApprovalService,
} from "../core/approvals";
import {
  checkModuleEmailTemplates,
  checkModuleNotifySteps,
  notificationsModule,
} from "../core/notifications";
import { appPagesModule } from "../core/appPages";
import { perRequest } from "../core/graphql";
import {
  checkRecordPorts,
  createRecordsHandle,
  recordsManifest,
  withPortReferences,
} from "../core/records";
import { createBankHolidayService, createStaticBankHolidaySource } from "./bankHolidays";
import { companyModule, createCompany } from "./company";
import { createInstanceMail } from "./instanceMail";
import { createModuleNotifications } from "./moduleNotifications";
import { moduleProfiles } from "./moduleProfiles";
import { moduleAreaName } from "./moduleAreaName";
import { attachmentDeps } from "./recordAttachments";
import { createOptionalModules } from "./createOptionalModules";
import { createDemoFillService, demoModule } from "./demo";
import {
  createEmployeeInviteService,
  createEmployeeSetupService,
  createEmployeesHandle,
  createPeopleAdapter,
  createWorkingCalendarsAdapter,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeDirectory,
  employeeRecordType,
  employeesModule,
} from "./employees";
import { externalAgentsModule } from "./externalAgents";
import { createImportServices, importsModule } from "./imports";
import { mcpAgentsModule } from "./mcpAgents";
import { modulePackageCatalog } from "./modulePackages";
import { permissionsModule } from "./permissions";
import {
  checkManualProcesses,
  createManualProcessService,
  publicProcessRouter,
  createProcessService,
  type ProcessActionRegistration,
  processesModule,
  type TriggeringEventRegistration,
} from "../core/processes";
import { createSlack, slackModule } from "./slack";
import { sandboxesModule } from "./sandboxes";
import { systemModule } from "./system";
import {
  moduleFiles,
  orderOptionalModules,
  type ModuleParts,
  type OptionalModule,
  type OptionalModuleContribution,
  type OptionalModuleDependencies,
} from "./optionalModule";
import {
  createTaskService,
  TASK_TRIGGERING_EVENTS,
  taskRecordType,
  tasksModule,
} from "../core/tasks";
import { collectRegistrations } from "../utils";
import type { ModuleSettings } from "./moduleSettings";

export type { ModuleSettings } from "./moduleSettings";

export type { OptionalModule, OptionalModuleContribution, OptionalModuleDependencies };
export { createOptionalModules };
export type { ResetPart } from "./optionalModule";

const employeeSetup = createEmployeeSetupService();

/** Every module of the API, each given only the dependencies it uses. */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per module's wiring.
export function createModules(core: ModuleDependencies, settings: ModuleSettings): Modules {
  const {
    deployment,
    brandLookupUrl,
    slack,
    openRouter,
    broccoliAiUrl,
    resendApiUrl,
    modules,
    sandboxes,
    sandboxReadouts,
  } = settings;
  // Built once: the Slack module serves it and the import reads Slack through it.
  const slackConnection = createSlack({ ...core, slack });
  const aiSettings = createAiSettingsService({ ...core, deployment, openRouter, broccoliAiUrl });
  const mail = createInstanceMail(core, { deployment, resendApiUrl });
  const company = createCompany({ ...core, brandLookupUrl });
  const bankHolidays = createBankHolidayService({
    bankHolidaySource: createStaticBankHolidaySource(),
  });
  // Other modules read, set up and lock employees through this handle.
  const employees = createEmployeesHandle(core);
  const tasks = createTaskService(core);
  // Approvals cancel through processes, which first need the record types the modules register.
  const approvals = createApprovalService({
    processes: { cancelRunOfRecord: (tx, cancel) => processes.cancelRunOfRecord(tx, cancel) },
  });
  // The modules built into the API that an optional module may depend on, by id.
  const builtIns = {
    employees,
    bankHolidays,
    approvals,
    tasks,
    records: createRecordsHandle(core.orm, () => allRecordTypes, attachmentDeps(core)),
  };
  // What every optional module gets, beside the exports of the modules it depends on.
  const shared: Omit<OptionalModuleDependencies, "options"> = {
    ...core,
    ...builtIns,
    decisions: aiSettings.decisions,
    perRequest,
    readSdl: (moduleUrl, path) => readSdl(moduleUrl, path, readFileSync),
  };
  const ordered = orderOptionalModules(modules);
  const { created, moduleOptions, packageDemo } = createOptionalModules(core, ordered, shared);
  const optionalModules = [...created.values()];
  // The definition's id and dependencies, which startup ordered by, whatever the contribution holds.
  const moduleDeclarations = ordered.map(({ definition: { id, dependsOn } }) => ({
    ...created.get(id)!,
    id,
    dependsOn,
  }));
  checkRecordPorts(moduleDeclarations);
  checkModuleEmailTemplates(moduleDeclarations);
  // What the optional modules the build runs add to the modules they extend.
  const partsOf = <Key extends keyof ModuleParts>(key: Key): ModuleParts[Key][] =>
    optionalModules.flatMap(({ parts }) => parts?.[key] ?? []);
  const [resets, demoParts] = [partsOf("reset"), partsOf("demo")];
  // Agent tools arrive with the optional module that offers them, so a token reaches that module.
  const toolParts = ordered.flatMap(({ definition: { id } }) => {
    const part = created.get(id)?.parts?.agentTools;
    return part ? [{ module: id, part }] : [];
  });
  // The areas a token reaches follow the modules that contribute agent tools, beside Broccoli's own.
  const agentTokens = createAgentTokenService({
    orm: core.orm,
    transact: core.transact,
    logger: core.logger,
    areas: [
      ...toolParts.map(({ module }) => ({
        id: module,
        name: moduleAreaName(
          module,
          created.get(module)?.options?.label ?? created.get(module)?.name,
        ),
      })),
      { id: "employees", name: "People" },
      { id: "tasks", name: "Tasks" },
      { id: "moduleOptions", name: "Module options" },
      { id: "sandboxes", name: "Sandboxes" },
    ],
  });
  // The record types a process may run on, registered by the modules that own them.
  const recordTypes = collectRegistrations<RecordTypeRegistration>("record type", [
    { employee: employeeRecordType(core.orm), task: taskRecordType(core.orm) },
    ...optionalModules.flatMap((module) => (module.recordTypes ? [module.recordTypes] : [])),
  ]);
  // Fails the start on a malformed declaration; `loadDeclarations` checks them against stored ones.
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
  const system = PrincipalSecurityContext.system();
  const { notifications, emailTemplates } = createModuleNotifications({
    core,
    profiles,
    modules: moduleDeclarations,
    recordTypes: recordTypesWithFields,
    allRecordTypes: () => allRecordTypes,
    readMailer: () => mail.mailSettings.readMailer(system),
    readCompanyName: async () => (await company.readStoredCompany(system)).name ?? "",
  });
  // The actions process steps may run, registered by the modules that own them.
  const actions = collectRegistrations<ProcessActionRegistration<unknown>>("process action", [
    notifications.actions,
    ...optionalModules.flatMap((module) => (module.processActions ? [module.processActions] : [])),
  ]);
  // The events that may start a process, registered by the modules that publish them.
  const triggeringEvents = collectRegistrations<TriggeringEventRegistration>("triggering event", [
    EMPLOYEE_TRIGGERING_EVENTS,
    TASK_TRIGGERING_EVENTS,
    APPROVAL_TRIGGERING_EVENTS,
    ...optionalModules.flatMap((module) =>
      module.triggeringEvents ? [module.triggeringEvents] : [],
    ),
  ]);
  const people = createPeopleAdapter({ employees });
  const processes = createProcessService({
    ...core,
    tasks,
    people,
    workingCalendars: createWorkingCalendarsAdapter({ employees, bankHolidays }),
    recordTypes: recordTypesWithFields,
    triggeringEvents,
    findQueuedVersionIds: (tx) =>
      findPendingJobValues(tx, "processes.startRunsAfterCommit", "versionId"),
    actions,
  });
  // After the ports, so a page's record list meets only well-formed ones.
  const checkedProcesses = checkManualProcesses(moduleDeclarations, actions, triggeringEvents);
  checkModuleNotifySteps(moduleDeclarations, emailTemplates);
  const manualProcesses = createManualProcessService({
    ...core,
    processes: checkedProcesses,
    actions,
    employees,
    tasks,
    people,
    triggeringEvents,
    recordTypes: () => allRecordTypes,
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
    mailSettings: mail.mailSettings,
    readCompany: company.readStoredCompany,
    profiles,
  });
  // Built once: the import serves them and the external agent puts its files through them.
  const importServices = createImportServices({
    ...core,
    slack: slackConnection,
    decisions: aiSettings.decisions,
    originalFileReader: aiSettings.originalFileReader,
    prepareDemoFill: createDemoFillService({ demoParts, tasks, employees }).prepareDemoFill,
    invites,
    setupParts: partsOf("setup"),
    deleteAllEmployees,
  });
  const manifests: BuiltInModuleManifest[] = [
    systemModule({
      ...core,
      mode: deployment.mode,
      sandbox: deployment.mode === "sandbox" ? deployment : null,
      aiSettings,
      mailSettings: mail.mailSettings,
      passwordResetEmail: mail.passwordResetEmail,
      addApprovedPeople: importServices.addApprovedPeople,
      deleteAllEmployees,
      deleteFinishedImport: importServices.deleteFinishedImport,
    }),
    permissionsModule({ ...core, profiles, customFields, recordTypes: () => allRecordTypes }),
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
      moduleOptions,
      toolParts,
      agentTokens,
      sandboxes: sandboxes?.composedSlots.includes("AGENT") ? sandboxes : undefined,
      sandboxReadouts,
    }),
    sandboxesModule(core, settings, modulePackageCatalog),
    ...optionalModules,
    tasksModule({ ...core, tasks, customFields }),
    processesModule({ logger: core.logger, processes, manualProcesses, tasks }),
    notificationsModule({ logger: core.logger, notifications }),
    approvalsModule({ logger: core.logger, approvals }),
    customFieldsManifest(customFields),
    moduleOptionsManifest(core.orm, moduleOptions),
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
  const pages = appPagesModule(core, moduleDeclarations, allRecordTypes);
  return {
    manifests: [...manifests, recordsManifest(core, allRecordTypes, attachmentDeps(core)), pages],
    setupDemo: { prepareStart: importServices.prepareDemoStart, deleteAllEmployees },
    addApprovedPeople: importServices.addApprovedPeople,
    agentTokens,
    employeeDirectory: employeeDirectory(core.orm),
    findSandboxSampleUserId: (tx, name) => employeeSetup.findSandboxSampleUserId(system, tx, name),
    profiles,
    passwordResetEmail: mail.passwordResetEmail,
    // Only a sandbox database holds the sandbox's own tables, right after core's.
    ...moduleFiles(ordered, deployment.mode === "sandbox" ? [SANDBOX_JOURNAL] : []),
    loadDeclarations: async (signal) => {
      await customFields.load(signal);
      await moduleOptions.createMissingRows();
      if (deployment.mode === "sandbox") await packageDemo.fillOnce();
    },
    publicProcesses: publicProcessRouter({
      manualProcesses,
      processes: checkedProcesses,
      mode: deployment.mode,
      logger: core.logger,
      company: {
        frame: () => company.readStoredCompany(system),
        readLogo: (fileId) => company.readLogo(system, fileId),
      },
    }),
  };
}
