import DataLoader from "dataloader";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import type { TaskService } from "../../tasks";
import type { ManualProcessService, ProcessService } from "../app";

export function createResolvers(
  processes: ProcessService,
  manualProcesses: ManualProcessService,
  tasks: TaskService,
): Resolvers {
  // The process runs behind a list of tasks, read together; a manual run read once per request, however often a query names it.
  const loaders = perRequest((context) => ({
    run: new DataLoader(async (taskIds: readonly string[]) => {
      const runs = await processes.readStepProgress(context.getActor(), taskIds);
      return taskIds.map((id) => runs.get(id) ?? null);
    }),
    manualRun: new DataLoader((ids: readonly string[]) =>
      Promise.all(ids.map((id) => manualProcesses.readManualProcessRun(context.getActor(), id))),
    ),
    runCause: new DataLoader(async (runIds: readonly string[]) => {
      const causes = await processes.readRunCauses(runIds);
      return runIds.map((id) => causes.get(id) ?? null);
    }),
  }));
  return {
    Query: {
      manualProcesses: (_parent, _args, context) =>
        manualProcesses.listManualProcesses(context.getActor()),
      manualProcessRun: (_parent, { id }, context) => loaders(context).manualRun.load(id),
      taskPage: (_parent, { taskId }, context) =>
        manualProcesses.readTaskPage(context.getActor(), taskId),
    },
    Mutation: {
      processes: () => ({}),
    },
    ProcessesMutations: {
      startScreenRun: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ScreenRunStartPayload"]>(
          () =>
            manualProcesses.startScreenRun(context.getActor(), {
              moduleId: input.moduleId,
              processKey: input.processKey,
              recordId: input.recordId ?? null,
            }),
          ["NOT_FOUND", "CONFLICT", "UNAVAILABLE"],
        ),
      submitScreenRunResult: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ScreenRunResultPayload"]>(
          () =>
            manualProcesses.submitScreenRunResult(context.getActor(), {
              screenRunId: input.screenRunId,
              visit: input.visit,
              result: input.result,
              state: input.stateJson,
            }),
          ["NOT_FOUND", "CONFLICT", "INVALID_INPUT", "UNAVAILABLE"],
        ),
      resumeScreenRun: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ScreenRunResumePayload"]>(
          () => manualProcesses.resumeScreenRun(context.getActor(), input),
          ["NOT_FOUND", "UNAVAILABLE"],
        ),
      submitTaskPageResult: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TaskPageResultPayload"]>(async () => {
          const actor = context.getActor();
          const { taskId, nextTaskId } = await manualProcesses.submitTaskPageResult(actor, {
            taskId: input.taskId,
            visit: input.visit,
            result: input.result,
            state: input.stateJson,
          });
          return { task: await tasks.readTask(actor, taskId), nextTaskId };
        }, ["NOT_FOUND", "CONFLICT", "INVALID_INPUT", "UNAVAILABLE"]),
      closeScreenRun: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ScreenRunClosePayload"]>(
          () => manualProcesses.closeScreenRun(context.getActor(), input.id),
          ["NOT_FOUND"],
        ),
    },
    Task: {
      processRun: ({ id }, _args, context) => loaders(context).run.load(id),
    },
    ManualProcess: {
      layout: ({ layout }) => toEnum(layout),
    },
    ManualProcessRun: {
      status: ({ status }) => toEnum(status),
    },
    ManualProcessRunVisit: {
      valuesJson: ({ values }) => values,
    },
    TaskProcessRun: {
      status: ({ status }) => toEnum(status),
    },
    RecordChangeCause: {
      processRun: (cause, _args, context) =>
        cause.kind === "PROCESS_RUN" && cause.ref
          ? loaders(context).runCause.load(cause.ref)
          : null,
    },
    ProcessRunOutcome: {
      decidedAt: ({ at }) => at,
    },
  };
}
