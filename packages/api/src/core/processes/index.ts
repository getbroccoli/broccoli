import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import {
  type ManualProcessService,
  type ProcessService,
  cancelIdleRunsJob,
  startDueRunsJob,
  startRunsAfterCommitJob,
} from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createManualProcessService, createProcessService, PROCESS_STEP_TO_DO } from "./app";
export { publicProcessRouter } from "./http";
export {
  actionProblem,
  checkManualProcesses,
  checkPageSpec,
  menuProblem,
  moduleProcessFieldUses,
  pageRecordChecks,
  stateFieldProblem,
  UNREACHED,
  withToday,
  FROM_EVENT,
  type IsWorkingDay,
  MAX_SEARCH_DAYS,
  workingDaysOf,
} from "./domain";

// Public types.
export type {
  ApprovalDecisionService,
  ApprovalTaskDecision,
  ProcessActionRegistration,
  ProcessActionRegistrations,
  ProcessActions,
  ProcessRunDetails,
  ProcessService,
} from "./app";
import {
  createTaskDecisionItemsLoader,
  type TaskDecisionItemsLoader,
  type TaskService,
} from "../tasks";
import type { BuiltInModuleManifest } from "../moduleManifest";
import type { ReadTaskApprovalRecords } from "./ports";
export type {
  PeoplePort,
  ReadApprovalItemIds,
  ReadTaskApprovalRecords,
  RunSubject,
  TaskApprovalRecord,
  TaskApprovalRecordView,
  WorkingCalendarsPort,
} from "./ports";
export type {
  PageModule,
  PageRecordChecks,
  PortOf,
  TriggeringEventRegistration,
  TriggeringEvents,
} from "./domain";

/**
 * Processes that give people tasks when something happens to a record, and their runs; and the
 * manual processes people open themselves.
 */
export function processesModule({
  logger,
  processes,
  manualProcesses,
  tasks,
  readTaskApprovalRecords,
  decisionItems = createTaskDecisionItemsLoader(processes.readTaskDecisionItems),
}: Pick<ModuleDependencies, "logger"> & {
  processes: ProcessService;
  manualProcesses: ManualProcessService;
  tasks: TaskService;
  readTaskApprovalRecords: ReadTaskApprovalRecords;
  decisionItems?: TaskDecisionItemsLoader;
}): BuiltInModuleManifest {
  return {
    name: "processes",
    typeDefs: ["schema", "builder"]
      .map((file) => readSdl(import.meta.url, `./graphql/${file}.graphql`, readFileSync))
      .join("\n"),
    resolvers: createResolvers(
      processes,
      manualProcesses,
      tasks,
      readTaskApprovalRecords,
      decisionItems,
    ),
    jobs: {
      ...startDueRunsJob({ processes, logger }),
      ...cancelIdleRunsJob({ manualProcesses, logger }),
      ...startRunsAfterCommitJob({ processes, logger }),
    },
    events: {
      // Logged once the change commits, never for runs a rollback dropped.
      "processes.runs_started_on_event": (started) =>
        Promise.resolve(logger.info(started, "Process runs started on an event")),
      "processes.runs_queued_after_commit": (queued) =>
        Promise.resolve(logger.info(queued, "Process runs queued to start after the change")),
      "processes.steps_completed": (completed) =>
        Promise.resolve(logger.info(completed, "Process step done")),
    },
    // A run follows its done tasks first, so the events that start runs see it settled.
    eventsBeforeCommit: async (tx, events) => {
      // A page task is done only through its page, which answers its visit first.
      await manualProcesses.refuseDonePageTasks(tx, events);
      await processes.completeStepsOfDoneTasks(tx, events);
      await processes.startRunsOnEvents(PrincipalSecurityContext.system(), tx, events);
      await manualProcesses.startRunsOnEvents(PrincipalSecurityContext.system(), tx, events);
    },
  };
}
