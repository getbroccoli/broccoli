import DataLoader from "dataloader";
import { mutationPayload, toEnum } from "@broccoli/sdk/graphql";

import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import type { ManualProcessService, ProcessService } from "../app";

export function createResolvers(
  processes: ProcessService,
  manualProcesses: ManualProcessService,
): Resolvers {
  // The process runs behind a list of tasks, read together.
  const loaders = perRequest((context) => ({
    run: new DataLoader(async (taskIds: readonly string[]) => {
      const runs = await processes.readStepProgress(context.getActor(), taskIds);
      return taskIds.map((id) => runs.get(id) ?? null);
    }),
  }));
  return {
    Query: {
      manualProcesses: (_parent, _args, context) =>
        manualProcesses.listManualProcesses(context.getActor()),
      manualProcessRun: (_parent, { id }, context) =>
        manualProcesses.readManualProcessRun(context.getActor(), id),
    },
    Mutation: {
      processes: () => ({}),
    },
    ProcessesMutations: {
      startScreenRun: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ScreenRunStartPayload"]>(
          async () => ({
            screenRun: await manualProcesses.startScreenRun(context.getActor(), {
              moduleId: input.moduleId,
              processKey: input.processKey,
              recordId: input.recordId ?? null,
            }),
          }),
          ["NOT_FOUND"],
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
          ["NOT_FOUND", "CONFLICT", "INVALID_INPUT"],
        ),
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
    ProcessRunOutcome: {
      decidedAt: ({ at }) => at,
    },
  };
}
