import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { CustomFields } from "../customFields";
import { createTaskFieldsService, taskRecordType, type TaskService } from "./app";
import type { ApproveTasksInput, ApproveTasksResult } from "./app";
import { createResolvers, type TaskDecisionItemsLoader } from "./graphql";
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
  ApproveTasksInput,
  ApproveTasksResult,
  ApprovalDecisionLog,
  ApprovalDecisionOutcome,
  DecideApprovalTask,
  MarkDoneInput,
  NewTask,
  ReadTaskDecisionItems,
  ReadEmployeeNames,
  ReadOutcomeLabels,
  TaskDecisionItemRow,
  TaskDecisionItems,
  TaskDecisionItemsRead,
  TaskDecisionPath,
  TaskDecisionResultInput,
  TaskFieldsService,
  TaskItemDecisionInput,
  TaskResultFormView,
  TaskService,
} from "./app";
export {
  acceptResult,
  CHOICE_RESULT_FORM_SCHEMA,
  MANUAL_TO_DO,
  refuseItemAnswers,
  resultLabel,
} from "./domain";
export type { Task } from "./domain";
export { createTaskDecisionItemsLoader, type TaskDecisionItemsLoader } from "./graphql";

/** Work asked of people, and each person's My tasks. */
export function tasksModule({
  orm,
  transact,
  logger,
  tasks,
  customFields,
  decisionItems,
  approveTasks,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  tasks: TaskService;
  customFields: CustomFields;
  decisionItems: TaskDecisionItemsLoader;
  approveTasks: (ctx: SecurityContext, input: ApproveTasksInput) => Promise<ApproveTasksResult>;
}): BuiltInModuleManifest {
  const fields = createTaskFieldsService({ transact, logger, customFields });
  return {
    name: "tasks",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(tasks, fields, customFields, decisionItems, approveTasks),
    recordTypes: { task: taskRecordType(orm) },
  };
}
