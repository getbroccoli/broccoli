import DataLoader from "dataloader";
import { ApplicationError } from "@getbroccoli/sdk";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { CustomFields } from "../../customFields";
import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type {
  ApproveTasksInput,
  ApproveTasksResult,
  TaskFieldsService,
  TaskResultFormView,
  TaskService,
} from "../app";
import { resultLabel } from "../domain";
import type { TaskDecisionItemsLoader } from "./taskDecisionItemsLoader";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"] as const;

export function createResolvers(
  tasks: TaskService,
  taskFields: TaskFieldsService,
  customFields: CustomFields,
  decisionItems: TaskDecisionItemsLoader,
  approveTasks: (ctx: SecurityContext, input: ApproveTasksInput) => Promise<ApproveTasksResult>,
): Resolvers {
  // The custom fields of every task a request asks about, in one read.
  const fields = perRequest(
    (context) =>
      new DataLoader(async (taskIds: readonly string[]) => {
        const read = await customFields.readValues(context.getActor(), "task", taskIds);
        return taskIds.map((id) => read.get(id) ?? []);
      }),
  );
  return {
    Query: {
      myTasks: (_parent, _args, context) => tasks.listMyTasks(context.getActor()),
      task: async (_parent, { id }, context) => {
        try {
          return await tasks.readTask(context.getActor(), id);
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
    },
    Mutation: {
      tasks: () => ({}),
    },
    TasksMutations: {
      markDone: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TaskPayload"]>(async () => {
          const change = await tasks.markDone(context.getActor(), input.id, {
            result: input.result && {
              code: input.result.code ?? null,
              comment: input.result.comment ?? null,
              items:
                input.result.items?.map((item) => ({
                  position: item.position,
                  code: item.code,
                  comment: item.comment ?? null,
                })) ?? null,
            },
            forAssignee: input.forAssignee ?? false,
            path: input.fromDialog ? "dialog" : "task_page",
          });
          const actorId = context.getActor().user?.employeeId ?? null;
          if (input.forAssignee && (!actorId || !change.task.isVisibleTo(actorId))) {
            return { task: null, historyLine: null };
          }
          return change;
        }, EXPECTED_ERRORS),
      approve: async (_parent, { input }, context) => {
        const {
          decided = [],
          decidedIds = [],
          failed = [],
          error,
        } = await mutationPayload<ResolversTypes["TaskApprovePayload"]>(
          () =>
            approveTasks(context.getActor(), {
              ids: input.ids,
              comment: input.comment ?? null,
              forAssignee: input.forAssignee ?? false,
            }),
          EXPECTED_ERRORS,
        );
        return { decided, decidedIds, failed, error };
      },
      updateFields: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TaskPayload"]>(
          () =>
            taskFields.updateFields(context.getActor(), {
              id: input.id,
              fields: input.fields,
              changeReason: input.changeReason,
            }),
          EXPECTED_ERRORS,
        ),
      delete: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TaskDeletePayload"]>(
          () => tasks.deleteTask(context.getActor(), input.id),
          EXPECTED_ERRORS,
        ),
    },
    Task: {
      type: ({ type }) => toEnum(type) as ResolversTypes["TaskType"],
      status: ({ status }) => toEnum(status),
      fields: ({ id }, _args, context) => fields(context).load(id),
      history: ({ id }, { first, after }, context) =>
        tasks.readTaskHistory(context.getActor(), id, { first: first ?? undefined, after }),
      resultForm: (task): TaskResultFormView | null => {
        const form = task.resultForm;
        if (!form) return null;
        if (form.kind === "choice") {
          return {
            kind: "choice",
            display: form.display,
            options: form.options,
            taskId: task.id,
          };
        }
        return {
          kind: "items",
          display: null,
          options: [],
          taskId: task.id,
        };
      },
      result: ({ result, resultForm }) =>
        result && { ...result, label: resultLabel(resultForm!, result.code) },
    },
    TaskResultForm: {
      kind: ({ kind }) => toEnum(kind),
      display: ({ display }) => (display === null ? null : toEnum(display)),
      items: async ({ kind, taskId }, _args, context) =>
        kind === "items" ? ((await decisionItems(context).rows.load(taskId))?.items ?? []) : [],
      requireRejectReason: async ({ kind, taskId }, _args, context) =>
        kind === "items" &&
        ((await decisionItems(context).policy.load(taskId))?.requireRejectReason ?? false),
    },
  };
}
