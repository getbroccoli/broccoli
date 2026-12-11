import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { CustomFields } from "../customFields";
import { createTaskFieldsService, taskRecordType, type TaskService } from "./app";
import { createResolvers } from "./graphql";
import type { BuiltInModuleManifest } from "../moduleManifest";

// Public values.
export {
  createTaskFieldsService,
  createTaskService,
  TASK_TRIGGERING_EVENTS,
  taskEmailTemplates,
  taskRecordType,
} from "./app";

// Public types.
export type {
  NewTask,
  ReadEmployeeNames,
  ReadOutcomeLabels,
  TaskFieldsService,
  TaskService,
} from "./app";
export { MANUAL_TO_DO, resultLabel, TASK_RESULT_FORM_SCHEMA } from "./domain";
export type { Task } from "./domain";

/** Work asked of people, and each person's My tasks. */
export function tasksModule({
  orm,
  transact,
  logger,
  tasks,
  customFields,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  tasks: TaskService;
  customFields: CustomFields;
}): BuiltInModuleManifest {
  const fields = createTaskFieldsService({ transact, logger, customFields });
  return {
    name: "tasks",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(tasks, fields, customFields),
    recordTypes: { task: taskRecordType(orm) },
  };
}
