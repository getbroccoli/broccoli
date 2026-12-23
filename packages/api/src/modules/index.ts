import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { Tx } from "@getbroccoli/sdk/db";
import type {
  ModuleCreateDependencies,
  ModuleDependencies,
  ModuleParts,
} from "@getbroccoli/sdk/module";
import {
  type ProfileDefinitions,
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
} from "@getbroccoli/sdk/security";
import type { RecordType, RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { createAiSettingsService, createOwnerService } from "../core/instance";
import { type CustomFields, customFieldsManifest } from "../core/customFields";
import { SANDBOX_JOURNAL } from "../core/db";
import { findPendingJobValues } from "../core/jobs";
import { createLabelService, labelsManifest, withLabels } from "../core/labels";
import { createListViewService, listViewsManifest } from "../core/listViews";
import type { BuiltInModuleManifest, Modules } from "../core/moduleManifest";
import {
  type CatalogueModule,
  createModuleOffService,
  moduleOffManifest,
  stoppedModuleEmailsJob,
} from "../core/moduleOff";
import { moduleOptionsManifest } from "../core/moduleOptions";
import { SANDBOX_REVIEW_RECORD_TYPE } from "../core/sandboxes";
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
import {
  appMenuOf,
  appMenuWarnings as appMenuWarningsOf,
  appPagesModule,
  checkAppPages,
  createAppPages,
} from "../core/appPages";
import { createExchangeRatesService } from "../core/exchangeRates";
import { perRequest } from "../core/graphql";
import { fetchBytes } from "../utils";
import {
  checkHistoryCauses,
  checkRecordPorts,
  createReceiptReadService,
  createRecordsHandle,
  historyCausesOf,
  readableAmong,
  recordProcessActions,
  registrationOf,
} from "../core/records";
import { bankAccountsHandle } from "./bankAccountsHandle";
import { createBankHolidayService, createStaticBankHolidaySource } from "./bankHolidays";
import { boundNotifications } from "./boundNotifications";
import { companyModule, createCompany } from "./company";
import { createInstanceMail } from "./instanceMail";
import { createModuleNotifications } from "./moduleNotifications";
import { moduleProfiles } from "./moduleProfiles";
import { attachmentDeps } from "./recordAttachments";
import { recordsModule } from "./recordsModule";
import { allRecordTypesOf } from "./allRecordTypesOf";
import { createAgentAccess } from "./agentAccess";
import { createOptionalModules, moduleDeclarationsOf } from "./createOptionalModules";
import { createDemoFillService, DEMO_OWNER_NAME, demoModule } from "./demo";
import {
  createBankAccountService,
  createEmployeeInviteService,
  createEmployeeReadService,
  createEmployeeSetupService,
  createEmployeesHandle,
  createRecordAuthorEmployees,
  createPeopleAdapter,
  createSandboxPeopleService,
  createWorkingCalendarsAdapter,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeDirectory,
  employeeRecordType,
  employeesModule,
  locationRecordType,
  securityForWrite,
} from "./employees";
import { externalAgentsModule } from "./externalAgents";
import { createImportServices, importsModule } from "./imports";
import { documentsModule, createDocumentSetupService } from "./documents";
import { mcpAgentsModule } from "./mcpAgents";
import { modulePackageCatalog } from "./modulePackages";
import { createCustomFieldsWithProfileHistory, permissionsModule } from "./permissions";
import {
  checkManualProcesses,
  createManualProcessService,
  publicProcessRouter,
  createProcessService,
  moduleProcessFieldUses,
  type ProcessActionRegistration,
  processesModule,
  type ReadTaskApprovalRecords,
  type TriggeringEventRegistration,
} from "../core/processes";
import { createSlack, slackModule } from "./slack";
import { liveBuildApprovals, sandboxesModule } from "./sandboxes";
import { createTaskApprovalRecords } from "./taskApprovalRecords";
import { createApprovalReadOrm } from "./approvalReadOrm";
import { systemModule } from "./system";
import { moduleFiles, orderOptionalModules, type OptionalModule } from "./optionalModule";
import {
  createTaskDecisionItemsLoader,
  createTaskService,
  type DecideApprovalTask,
  type ReadTaskDecisionItems,
  type ReadOutcomeLabels,
  type TaskDecisionItems,
  TASK_TRIGGERING_EVENTS,
  taskRecordType,
  tasksModule,
} from "../core/tasks";
import { checkEach, collectProblems, collectRegistrations } from "../utils";
import type { ModuleSettings } from "./moduleSettings";

export type { ModuleSettings } from "./moduleSettings";

export type { OptionalModule };
export { createOptionalModules };

// Both setup services hold no dependency; a workspace reset and the sandbox lookup use them.
/** Task subjects that are no module's record type, so turning a module off never hides them. */
const CORE_TASK_SUBJECTS = new Set([SANDBOX_REVIEW_RECORD_TYPE, "user", "public_visitor"]);

const setup = { employee: createEmployeeSetupService(), document: createDocumentSetupService() };

/** Every module of the API, each given only the dependencies it uses. */
/* eslint-disable max-lines -- the composition root: one line per module's wiring. */
// eslint-disable-next-line broccoli/max-lines-per-function -- the composition root: one line per module's wiring.
export function createModules(dependencies: ModuleDependencies, settings: ModuleSettings): Modules {
  const { orm, readIn } = createApprovalReadOrm(dependencies.orm);
  const core = { ...dependencies, orm };
  const { deployment, brandLookupUrl, slack, openRouter, broccoliAiUrl, resendApiUrl } = settings;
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
  const employeeNamesByUserIds = createEmployeeReadService({
    orm: core.orm,
  }).readEmployeeNamesByUserIds;
  // Processes are built below, so a task reads its run's outcome only once the start has made them.
  const outcomeLabels: ReadOutcomeLabels = (db, taskId) => processes.readOutcomeLabels(db, taskId);
  let decideApproval: DecideApprovalTask = () => Promise.resolve(null);
  const tasks = createTaskService({
    ...core,
    outcomeLabels,
    decideApproval: (ctx, tx, input) => decideApproval(ctx, tx, input),
    isRecordTypeComposed: (recordType) =>
      Object.hasOwn(allRecordTypes, recordType) || CORE_TASK_SUBJECTS.has(recordType),
    readableRecords: (ctx, recordType, ids) =>
      readableAmong(ctx, registrationOf(allRecordTypes, recordType as RecordType), ids),
  });
  // Built below, once the start has the app pages and the record types they open; a task reads it
  // only once the start finished.
  const taskApprovalRecords: ReadTaskApprovalRecords = (...args) =>
    approvalRecords.readRecords(...args);
  // Approvals cancel through processes, which first need the record types the modules register.
  const approvals = createApprovalService({
    processes: { cancelRunOfRecord: (tx, cancel) => processes.cancelRunOfRecord(tx, cancel) },
    // Items come from every record type approvals read, documents included.
    canonicalRecordId: (recordType, recordId) =>
      registrationOf(allRecordTypes, recordType as RecordType)?.canonicalId(recordId) ?? null,
  });
  // Built below; a call reaches it only once the start finished.
  const setFields: CustomFields["setFields"] = (...args) => customFields.setFields(...args);
  // Names a history line's author by the employee behind their user, for the handle and GraphQL.
  const recordAuthorEmployees = createRecordAuthorEmployees(core);
  const attachments = attachmentDeps(core);
  const receiptReads = createReceiptReadService({
    orm: core.orm,
    transact: core.transact,
    logger: core.logger,
    jobs: core.jobs,
    files: attachments.files,
    aiSettings,
  });
  // The record handle modules get and core's own GraphQL mutation saves through.
  const records = createRecordsHandle(
    core.orm,
    () => allRecordTypes,
    attachments,
    setFields,
    employees,
    () => labels,
    recordAuthorEmployees,
  );
  const companyCurrency = { read: company.readCurrency };
  // Mail and the company already exist, so bank details can be read while the modules start.
  const bankAccountService = createBankAccountService({
    ...core,
    mailSettings: mail.mailSettings,
    readCompany: company.readStoredCompany,
  });
  // Templates come from the modules, so the handle is filled once those templates are registered.
  const moduleNotifications = boundNotifications();
  const ECB_HISTORY_BYTES = 2 * 1024 * 1024;
  const exchangeRateService = createExchangeRatesService({
    orm: core.orm,
    logger: core.logger,
    fetchDailyRates: (url) => fetchBytes(url, { timeoutMs: 20_000, maxBytes: ECB_HISTORY_BYTES }),
  });
  // What every optional module gets, beside the built-in modules it may depend on by id.
  const shared: Omit<ModuleCreateDependencies, "options"> = {
    ...core,
    ...{ employees, bankHolidays, approvals, tasks, companyCurrency },
    records,
    bankAccounts: bankAccountsHandle(bankAccountService),
    notifications: moduleNotifications.handle,
    files: receiptReads,
    exchangeRates: exchangeRateService,
    decisions: aiSettings.decisions,
    perRequest,
    readSdl: (moduleUrl, path) => readSdl(moduleUrl, path, readFileSync),
  };
  const ordered = orderOptionalModules(settings.modules);
  // Assembled below; a package's demo part reads them when the sandbox starts its loadDeclarations.
  let buildProfiles: ProfileDefinitions = PERMISSION_PROFILES;
  const { created, moduleOptions, packageDemo } = createOptionalModules(
    core,
    ordered,
    shared,
    () => buildProfiles,
  );
  const agentAccess = createAgentAccess(core, ordered, created);
  const optionalModules = [...created.values()];
  // The definition's id and dependencies, which startup ordered by, whatever the contribution holds.
  const moduleDeclarations = moduleDeclarationsOf(ordered, created);
  // All run, so one start names the problems of each; registering record types and templates below
  // reads their ports and names, so all must pass first. The records manifest below reads the labels.
  checkEach(
    [
      (modules: typeof moduleDeclarations) =>
        checkRecordPorts(modules, { location: locationRecordType(core.orm) }),
      checkModuleEmailTemplates,
      checkHistoryCauses,
    ],
    (check) => check(moduleDeclarations),
  );
  // The words the modules give their own causes, which a record's History shows.
  const historyCauseLabels = historyCausesOf(moduleDeclarations);
  const pageDeclarations = moduleDeclarations.map((module) => ({
    ...module,
    recordTypes: module.recordTypes && withLabels(module.recordTypes, core.orm),
  }));
  // What the optional modules the build runs add to the modules they extend.
  const partsOf = <Key extends keyof ModuleParts>(key: Key): ModuleParts[Key][] =>
    optionalModules.flatMap(({ parts }) => parts?.[key] ?? []);
  const [resets, demoParts] = [partsOf("reset"), partsOf("demo")];
  // The record types a process may run on, registered by the modules that own them.
  const recordTypes = collectRegistrations<RecordTypeRegistration>("record type", [
    { employee: employeeRecordType(core.orm), task: taskRecordType(core.orm) },
    ...optionalModules.flatMap((module) => (module.recordTypes ? [module.recordTypes] : [])),
  ]);
  // Fails the start on a malformed declaration; `loadDeclarations` checks them against stored ones.
  // Built below, as processes read the record types with their custom fields.
  const fieldsInUse = async (tx: Tx) => [
    ...(await processes.fieldsInUse(tx)),
    ...moduleProcessFieldUses(checkedProcesses, actions),
  ];
  const customFields = createCustomFieldsWithProfileHistory({
    ...core,
    employees,
    securityForWrite,
    recordTypes,
    modules: [...created].map(([id, { fields }]) => ({ id, fields })),
    processes: { fieldsInUse },
  });
  // After the declarations parse, so a grant names fields already known to be well formed.
  const { profiles, operations } = moduleProfiles(
    created,
    customFields.grantableFields(),
    core.logger,
  );
  buildProfiles = profiles;
  // Processes and notifications read the custom date and person fields through these.
  const recordTypesWithFields = customFields.addTo(recordTypes);
  const system = PrincipalSecurityContext.system();
  let readTaskDecisionItems: ReadTaskDecisionItems = () =>
    Promise.resolve(new Map<string, TaskDecisionItems>());
  const { notifications, emailTemplates } = createModuleNotifications({
    core,
    profiles,
    modules: moduleDeclarations,
    recordTypes: recordTypesWithFields,
    allRecordTypes: () => allRecordTypes,
    readMailer: () => mail.mailSettings.readMailer(system),
    readCompanyName: async () => (await company.readStoredCompany(system)).name ?? "",
    readOutcomeLabels: outcomeLabels,
    readTaskDecisionItems: (...args) => readTaskDecisionItems(...args),
  });
  moduleNotifications.bind(notifications);
  // The actions process steps may run, registered by the modules that own them.
  const actions = collectRegistrations<ProcessActionRegistration<unknown>>("process action", [
    notifications.actions,
    recordProcessActions({ setFields, recordTypes: recordTypesWithFields }),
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
    readTaskApprovalRecords: taskApprovalRecords,
    readApprovalItemIds: (...args) => approvalRecords.readItemIds(...args),
    notifyDecidedForAssignee: async (tx, decision) => {
      await notifications.trusted(tx).notify({
        recipientEmployeeId: decision.assigneeEmployeeId,
        byEmployeeId: decision.deciderEmployeeId,
        emailTemplateKey: "tasks.task_decided_for",
        record: { recordType: "task", recordId: decision.taskId },
        key: `task_decided_for:${decision.taskId}`,
      });
    },
    workingCalendars: createWorkingCalendarsAdapter({ employees, bankHolidays }),
    recordTypes: recordTypesWithFields,
    triggeringEvents,
    findQueuedVersionIds: (tx) =>
      findPendingJobValues(tx, "processes.startRunsAfterCommit", "versionId"),
    actions,
  });
  decideApproval = (ctx, tx, input) => processes.decideApproval(ctx, tx, input);
  readTaskDecisionItems = processes.readTaskDecisionItems;
  const decisionItems = createTaskDecisionItemsLoader(readTaskDecisionItems);
  // After the ports, so a page's record list meets only well-formed ones; before the notify steps,
  // which read the process steps.
  const checkedProcesses = checkManualProcesses(pageDeclarations, actions, triggeringEvents);
  // Collects the problems of checks that do not need each other to pass, so one start names them all.
  const problems = collectProblems();
  problems.check(() => checkModuleNotifySteps(moduleDeclarations, emailTemplates));
  // Live's menu, which a preview's landing page must add to; empty until the pages check passes.
  const appMenu = problems.check(() => appMenuOf(checkAppPages(pageDeclarations))) ?? [];
  const appMenuPaths = appMenu.map(({ path }) => path);
  const menuWarnings = appMenuWarningsOf(appMenu);
  const buildApprovals = liveBuildApprovals(core, settings, modulePackageCatalog, appMenuPaths);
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
  const deleteAllEmployees: typeof setup.employee.deleteAllEmployees = async (ctx, tx) => {
    // Modules' locks first: turning time off on holds its policies while its allowances wait on employee rows.
    for (const reset of resets) await reset.lock?.(ctx, tx);
    // Then the processes: a run's start locks its process before it creates tasks.
    await processes.lockProcesses(ctx, tx);
    // Then the tasks: a task change can create tasks for employees before it commits.
    await tasks.lockTasks(ctx, tx);
    // Then the documents: one keeps its employee from going, and its bytes go with its row.
    await setup.document.deleteAll(ctx, tx);
    // Employees next: their assignments, allowances and ledger lines point at the policies.
    await setup.employee.deleteAllEmployees(ctx, tx);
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
      profiles,
      aiSettings,
      receiptReads,
      exchangeRates: exchangeRateService,
      mailSettings: mail.mailSettings,
      passwordResetEmail: mail.passwordResetEmail,
      addApprovedPeople: importServices.addApprovedPeople,
      deleteAllEmployees,
      deleteFinishedImport: importServices.deleteFinishedImport,
    }),
    permissionsModule({
      ...core,
      profiles,
      declaredOperations: operations,
      customFields,
      recordTypes: () => allRecordTypes,
    }),
    employeesModule({
      ...core,
      mode: deployment.mode,
      invites,
      bankAccounts: bankAccountService,
      termsParts: partsOf("termsPart"),
      customFields,
      profiles,
      recordTypes: () => allRecordTypes,
    }),
    documentsModule({ ...core, employees, profiles }),
    companyModule(company),
    demoModule({ orm: core.orm, transact: core.transact, deleteAllEmployees }),
    slackModule(slackConnection),
    importsModule(importServices),
    externalAgentsModule({ ...core, mode: deployment.mode, imports: importServices }),
    mcpAgentsModule({
      ...core,
      tasks,
      moduleOptions,
      toolParts: agentAccess.toolParts,
      agentTokens: agentAccess.tokens,
      sandboxSettings: settings,
      buildApprovals,
      demoOwnerName: DEMO_OWNER_NAME,
    }),
    sandboxesModule(settings, buildApprovals, appMenuPaths, employeeNamesByUserIds),
    ...optionalModules,
    tasksModule({
      ...core,
      tasks,
      customFields,
      decisionItems,
      approveTasks: (ctx, input) => processes.approveTasks(ctx, input),
    }),
    processesModule({
      logger: core.logger,
      processes,
      manualProcesses,
      tasks,
      readTaskApprovalRecords: taskApprovalRecords,
      decisionItems,
    }),
    notificationsModule({ logger: core.logger, notifications }),
    approvalsModule({ logger: core.logger, approvals }),
    customFieldsManifest(customFields),
    moduleOptionsManifest(core.orm, moduleOptions),
    // A sandbox runs every module its build has; only live turns them off.
    ...(deployment.mode === "sandbox"
      ? []
      : [
          moduleOffManifest(
            createModuleOffService({
              ...core,
              catalogue: catalogueOf(settings),
              processesUsingFieldsOf: async (tx, moduleId) => {
                const fields = new Set(
                  customFields
                    .grantableFields()
                    .flatMap(({ id, module }) => (module === moduleId ? [id] : [])),
                );
                return (await fieldsInUse(tx))
                  .filter((use) =>
                    [...use.dateFields, ...use.employeeFields, ...use.customFields].some((id) =>
                      fields.has(id),
                    ),
                  )
                  .map(({ processKey }) => processKey);
              },
            }),
            stoppedModuleEmailsJob({
              ...core,
              readOwnerEmail: async () =>
                (await createOwnerService().readOwner(core.orm))?.email ?? null,
              readMailer: () => mail.mailSettings.readMailer(system),
            }),
          ),
        ]),
  ];
  const allRecordTypes = allRecordTypesOf(manifests, customFields, core.orm);
  const labels = createLabelService({ ...core, recordTypes: allRecordTypes, securityForWrite });
  const listViews = createListViewService({ orm: core.orm, logger: core.logger });
  // One app-page service: the manifest opens records through it, and so does a task's approval link.
  const appPages = problems.need(() => createAppPages(core, pageDeclarations, allRecordTypes));
  const approvalRecords = createTaskApprovalRecords({
    orm: core.orm,
    readIn,
    logger: core.logger,
    registry: allRecordTypes,
    records,
    pages: appPages,
  });
  const pages = appPagesModule(appPages);
  problems.throwIfAny();
  const sandboxPeople = createSandboxPeopleService(core.orm, profiles);
  return {
    manifests: [
      ...manifests,
      labelsManifest(labels, core.logger),
      listViewsManifest(listViews),
      recordsModule(
        core,
        allRecordTypes,
        recordAuthorEmployees,
        labels.list,
        (ctx, tx, change) => records.saveField(ctx, tx, change),
        historyCauseLabels,
        companyCurrency,
        {
          decisions: aiSettings.decisions,
          setFields,
          customFieldIds: (recordType) => customFields.activeFields(recordType).map(({ id }) => id),
          employees,
        },
      ),
      pages,
    ],
    recordTypes: allRecordTypes,
    sandboxPeople: (query) => sandboxPeople.readPeople(system, query),
    sandboxAppMenu: () => ({
      paths: appMenuPaths,
      entries: appMenu.map(({ label, moduleId, path }) => ({ label, moduleId, path })),
    }),
    appMenuWarnings: menuWarnings,
    setupDemo: { prepareStart: importServices.prepareDemoStart, deleteAllEmployees },
    addApprovedPeople: importServices.addApprovedPeople,
    agentAccess: { connections: agentAccess.connections, tokens: agentAccess.tokens },
    employeeDirectory: employeeDirectory(core.orm),
    findSandboxSampleUserId: (tx, name) => setup.employee.findSandboxSampleUserId(system, tx, name),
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

/** The catalogue `settings` names, or one built from the modules it runs. */
function catalogueOf({ catalogue, modules }: ModuleSettings): readonly CatalogueModule[] {
  return (
    catalogue ??
    modules.map(({ definition, web }) => ({
      moduleId: definition.id,
      origin: web ? "agent_built_module" : "built_in_module",
      dependsOn: definition.dependsOn,
    }))
  );
}
