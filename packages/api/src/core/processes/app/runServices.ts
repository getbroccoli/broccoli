import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { parseProcessDefinition, type ProcessCatalog, type TriggeringEvents } from "../domain";
import { createDueRunService } from "./dueRunService";
import { createRunCauseReader } from "./runCauses";
import { createEventRunService } from "./eventRunService";
import type { RegisteredActions } from "../domain";
import { createProcessBuilderService } from "./processBuilderService";
import type { ProcessServiceDependencies } from "./processService";
import { createRunDeadlineService } from "./runDeadlineService";
import { createRunEndings } from "./runEndings";
import { createRunLifecycleService } from "./runLifecycleService";
import { createRunReader } from "./runReader";
import { createRunStarter, type DefinitionReader, type ProcessRecordTypes } from "./runStarter";
import { createStartFormService } from "./startFormService";
import { createStepStarter } from "./stepStarter";

/** The services that start, follow and read runs, wired once for the process service. */
export function createRunServices(
  dependencies: ProcessServiceDependencies,
  today: () => CalendarDate,
) {
  const { triggeringEvents, actions } = dependencies;
  const recordTypes = processRecordTypesOf(dependencies.recordTypes);
  const catalogOf = catalogReader({ recordTypes, triggeringEvents, actions });
  const definitionOf: DefinitionReader = ({ schemaVersion, definition }) =>
    parseProcessDefinition(schemaVersion, definition, catalogOf());
  const shared = { ...dependencies, recordTypes, definitionOf, today };
  const steps = createStepStarter(shared);
  const runEndings = createRunEndings(shared);
  const starter = createRunStarter({ ...shared, steps, runEndings });
  const reader = createRunReader({ ...shared, stepStarter: steps });
  const lifecycle = createRunLifecycleService({ ...shared, starter, steps, runEndings });
  const causes = createRunCauseReader({ ...shared, runEndings });
  const deadlines = createRunDeadlineService({ ...shared, reader, steps });
  const dueRuns = createDueRunService({ ...shared, starter, lifecycle, deadlines });
  const eventRuns = createEventRunService({ ...shared, starter });
  // The builder also reads the labels, which only the whole registrations have.
  const builder = createProcessBuilderService({
    ...shared,
    recordTypes: dependencies.recordTypes,
    catalogOf,
  });
  const forms = createStartFormService({ ...shared, starter, reader });
  return {
    definitionOf,
    starter,
    reader,
    lifecycle,
    causes,
    deadlines,
    dueRuns,
    eventRuns,
    builder,
    forms,
  };
}

/** The process capabilities of the record types that registered them, by type. */
function processRecordTypesOf(registry: RecordTypeRegistry): ProcessRecordTypes {
  return Object.fromEntries(
    Object.entries(registry).flatMap(([type, registration]) =>
      registration?.processes ? [[type, registration.processes]] : [],
    ),
  );
}

/** What definitions may name: the record types, events and actions the modules registered. */
function catalogReader({
  recordTypes,
  triggeringEvents,
  actions,
}: {
  recordTypes: ProcessRecordTypes;
  triggeringEvents: TriggeringEvents;
  actions: RegisteredActions;
}): () => ProcessCatalog {
  // Read on each parse: custom fields join the record types' fields once they are loaded.
  return () => ({
    recordTypes: Object.fromEntries(
      Object.entries(recordTypes).map(([type, { dateFields = [], employeeFields = [] }]) => [
        type,
        { dateFields, employeeFields },
      ]),
    ),
    triggeringEvents,
    actions,
  });
}
