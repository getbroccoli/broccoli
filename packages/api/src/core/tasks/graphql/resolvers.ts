import DataLoader from "dataloader";
import { ApplicationError } from "@getbroccoli/sdk";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { CustomFields } from "../../customFields";
import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import type { TaskFieldsService, TaskService } from "../app";
import { resultLabel } from "../domain";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"] as const;

export function createResolvers(
  tasks: TaskService,
  taskFields: TaskFieldsService,
  customFields: CustomFields,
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
        mutationPayload<ResolversTypes["TaskPayload"]>(
          () =>
            tasks.markDone(context.getActor(), input.id, {
              result: input.result && {
                code: input.result.code,
                comment: input.result.comment ?? null,
              },
            }),
          EXPECTED_ERRORS,
        ),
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
      result: ({ result, resultForm }) =>
        result && { ...result, label: resultLabel(resultForm!, result.code) },
    },
    TaskResultForm: {
      kind: ({ kind }) => toEnum(kind),
      display: ({ display }) => toEnum(display),
    },
  };
}
