import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import { taskRecordType, type TaskService } from "./app";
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
export type { NewTask, ReadEmployeeNames, TaskFieldsService, TaskService } from "./app";
export { MANUAL_TO_DO, resultLabel, TASK_RESULT_FORM_SCHEMA } from "./domain";
export type { Task } from "./domain";

/** Work asked of people, and each person's My tasks. */
export function tasksModule({
  orm,
  tasks,
}: Pick<ModuleDependencies, "orm"> & { tasks: TaskService }): BuiltInModuleManifest {
  return {
    name: "tasks",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(tasks),
    recordTypes: { task: taskRecordType(orm) },
  };
}
