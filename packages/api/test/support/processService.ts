import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { BeforeCommitHandler, Orm, Transact } from "@getbroccoli/sdk/db";
import type { JobQueue, Jobs } from "@getbroccoli/sdk/jobs";
import type { RecordTypeRegistration, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import {
  APPROVAL_TRIGGERING_EVENTS,
  approvalsModule,
  createApprovalService,
} from "../../src/core/approvals";
import { createBeforeCommitBus, transactor } from "../../src/core/db";
import { createEventBus } from "../../src/core/events";
import { findPendingJobValues } from "../../src/core/jobs";
import { createLogger } from "../../src/core/logger";
import {
  createManualProcessService,
  createProcessService,
  type ProcessService,
  processesModule,
  type ProcessActionRegistrations,
  type ReadTaskApprovalRecords,
  type TriggeringEventRegistration,
} from "../../src/core/processes";
import { TASK_TRIGGERING_EVENTS, taskRecordType } from "../../src/core/tasks";
import {
  createPeopleAdapter,
  createWorkingCalendarsAdapter,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeRecordType,
} from "../../src/modules/employees";
import { collectRegistrations } from "../../src/utils";
import { employeesHandle } from "./employeesHandle";
import { bankHolidayService } from "./bankHolidayService";
import { taskService } from "./services";
import { testTransactor } from "./testTransactor";

/**
 * The process service with real tasks, people, record types and triggering events, offline bank
 * holidays and an injectable day, at noon.
 */
export function processService(
  orm: Orm,
  {
    today = todayInLondon,
    actions = {},
    recordTypes = {},
    triggeringEvents = {},
    transact = testTransactor(orm),
    jobs = { send: () => Promise.reject(new Error("Unexpected job")) },
    readTaskApprovalRecords = readEveryApprovalRecord,
    notifyDecidedForAssignee,
    notifyOverdueAssignee,
  }: {
    today?: () => CalendarDate;
    actions?: ProcessActionRegistrations;
    recordTypes?: RecordTypeRegistry;
    /** A module's own events, besides core's. */
    triggeringEvents?: TriggeringEventRegistrations;
    transact?: Transact;
    jobs?: JobQueue;
    readTaskApprovalRecords?: ReadTaskApprovalRecords;
    notifyDecidedForAssignee?: ProcessServiceDependencies["notifyDecidedForAssignee"];
    notifyOverdueAssignee?: ProcessServiceDependencies["notifyOverdueAssignee"];
  } = {},
): ProcessService {
  const processes: ProcessService = createProcessService({
    orm,
    actions,
    transact,
    jobs,
    logger: createLogger("silent"),
    tasks: taskService(orm, {
      transact,
      decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
    }),
    readTaskApprovalRecords,
    readApprovalItemIds: async (ctx, _tx, recordType, ids) =>
      new Set((await readTaskApprovalRecords(ctx, recordType, ids)).keys()),
    notifyDecidedForAssignee,
    notifyOverdueAssignee,
    people: createPeopleAdapter({ employees: employeesHandle(orm) }),
    workingCalendars: createWorkingCalendarsAdapter({
      employees: employeesHandle(orm),
      bankHolidays: bankHolidayService(),
    }),
    recordTypes: {
      employee: employeeRecordType(orm),
      task: taskRecordType(orm),
      ...recordTypes,
    },
    triggeringEvents: collectRegistrations<TriggeringEventRegistration>("triggering event", [
      APPROVAL_TRIGGERING_EVENTS,
      EMPLOYEE_TRIGGERING_EVENTS,
      TASK_TRIGGERING_EVENTS,
      triggeringEvents,
    ]),
    findQueuedVersionIds: (tx) =>
      findPendingJobValues(tx, "processes.startRunsAfterCommit", "versionId"),
    now: () => new Date(`${today()}T12:00:00Z`),
  });
  return processes;
}

type TriggeringEventRegistrations = Record<string, TriggeringEventRegistration>;
type ProcessServiceDependencies = Parameters<typeof createProcessService>[0];

/** Every approval record readable to everyone, so item tests choose only what they hide. */
const readEveryApprovalRecord: ReadTaskApprovalRecords = (_ctx, recordType, ids) =>
  Promise.resolve(
    new Map(
      ids.map((recordId) => [
        recordId,
        { recordType, recordId, descriptionMarkdown: null, attachments: null, openPage: null },
      ]),
    ),
  );

/**
 * Transactions whose events move processes on before the commit, as in the server: a done step's
 * run, and the runs events start, on the supplied day.
 */
export function transactWithProcesses(
  orm: Orm,
  {
    today,
    jobs,
    actions = {},
    recordTypes,
    triggeringEvents,
  }: {
    today: () => CalendarDate;
    jobs?: JobQueue;
    actions?: ProcessActionRegistrations;
    recordTypes?: RecordTypeRegistry;
    triggeringEvents?: TriggeringEventRegistrations;
  },
  ...handlers: BeforeCommitHandler[]
): Transact {
  const logger = createLogger("silent");
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const processes = processService(orm, {
    today,
    transact,
    jobs,
    actions,
    recordTypes,
    triggeringEvents,
  });
  beforeCommit.subscribe(processesManifest(processes, orm).eventsBeforeCommit!);
  for (const handler of handlers) beforeCommit.subscribe(handler);
  return transact;
}

/** Delivers approval events before commit, including to the feature that requested the approval. */
export function transactWithApprovals(
  orm: Orm,
  options: { today: () => CalendarDate; recordTypes?: RecordTypeRegistry },
  ...handlers: BeforeCommitHandler[]
): Transact {
  const approvals = approvalsModule({
    logger: createLogger("silent"),
    approvals: approvalService(orm),
  });
  return transactWithProcesses(orm, options, approvals.eventsBeforeCommit!, ...handlers);
}

/** The approval service on `orm`, withdrawing approvals through the process service built with these options. */
export function approvalService(orm: Orm, options: Parameters<typeof processService>[1] = {}) {
  const recordTypes: Record<string, RecordTypeRegistration | undefined> = {
    employee: employeeRecordType(orm),
    task: taskRecordType(orm),
    ...options.recordTypes,
  };
  return createApprovalService({
    processes: processService(orm, options),
    canonicalRecordId: (recordType, recordId) =>
      Object.hasOwn(recordTypes, recordType)
        ? recordTypes[recordType]!.canonicalId(recordId)
        : null,
  });
}

/** Collects after-commit jobs and delivers them through the real handler and before-commit bus. */
export function afterCommitProcesses(
  orm: Orm,
  { today, actions = {} }: { today: () => CalendarDate; actions?: ProcessActionRegistrations },
) {
  const queuedJobs: Jobs["processes.startRunsAfterCommit"][] = [];
  const jobs: JobQueue = {
    send: (_tx, name, payload) => {
      if (name !== "processes.startRunsAfterCommit") {
        return Promise.reject(new Error("Unexpected job"));
      }
      queuedJobs.push(payload as Jobs["processes.startRunsAfterCommit"]);
      return Promise.resolve();
    },
  };
  const transact = transactWithProcesses(orm, { today, jobs, actions });
  const processes = processService(orm, { today, transact, jobs, actions });
  const module = processesManifest(processes, orm);
  return {
    transact,
    queuedJobs,
    runJob: (payload: Jobs["processes.startRunsAfterCommit"]) =>
      module.jobs!["processes.startRunsAfterCommit"]!.run(payload),
  };
}

/** The processes module's manifest over `processes`, with no manual processes, for its jobs and events. */
export function processesManifest(processes: ProcessService, orm: Orm) {
  return processesModule({ processes, ...processServicesWithoutModules(orm) });
}

/** Services for a build without module-declared processes, actions or record types. */
export function processServicesWithoutModules(orm: Orm, transact = testTransactor(orm)) {
  const logger = createLogger("silent");
  const employees = employeesHandle(orm);
  const tasks = taskService(orm, { transact });
  const manualProcesses = createManualProcessService({
    orm,
    transact,
    actions: {},
    employees,
    people: createPeopleAdapter({ employees }),
    tasks,
    triggeringEvents: {},
    processes: [],
    recordTypes: () => ({}),
    logger,
  });
  return {
    logger,
    manualProcesses,
    tasks,
    // A build without modules has no record types, so no approval has a record to show.
    readTaskApprovalRecords: () => Promise.resolve(new Map()),
  };
}
