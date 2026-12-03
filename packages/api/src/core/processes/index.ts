import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import { type ProcessService, startDueRunsJob, startRunsAfterCommitJob } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createProcessService, PROCESS_STEP_TO_DO } from "./app";
export { FROM_EVENT, type IsWorkingDay, MAX_SEARCH_DAYS, workingDaysOf } from "./domain";

// Public types.
export type {
  ProcessActionRegistration,
  ProcessActionRegistrations,
  ProcessActions,
  ProcessService,
} from "./app";
import type { BuiltInModuleManifest } from "../moduleManifest";
export type { PeoplePort, RunSubject, WorkingCalendarsPort } from "./ports";
export type { TriggeringEventRegistration, TriggeringEvents } from "./domain";

/** Processes that give people tasks when something happens to a record, and their runs. */
export function processesModule({
  logger,
  processes,
}: Pick<ModuleDependencies, "logger"> & { processes: ProcessService }): BuiltInModuleManifest {
  return {
    name: "processes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(processes),
    jobs: {
      ...startDueRunsJob({ processes, logger }),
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
      await processes.completeStepsOfDoneTasks(tx, events);
      await processes.startRunsOnEvents(PrincipalSecurityContext.system(), tx, events);
    },
  };
}
