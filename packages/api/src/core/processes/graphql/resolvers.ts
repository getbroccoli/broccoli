import DataLoader from "dataloader";
import { type GraphqlContext, mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";
import { publicRecordType } from "@getbroccoli/sdk/records";

import { perRequest, type Resolvers, type ResolversTypes } from "../../graphql";
import type { TaskDecisionItemsLoader, TaskService } from "../../tasks";
import {
  type ManualProcessService,
  type ProcessService,
  type ReadTaskApprovalRecords,
  type TaskApprovalRecord,
  type TaskApprovalSubjectKey,
  type TaskApprovalView,
} from "../app";
import { createBuilderResolvers } from "./builderResolvers";

export function createResolvers(
  processes: ProcessService,
  manualProcesses: ManualProcessService,
  tasks: TaskService,
  readTaskApprovalRecords: ReadTaskApprovalRecords,
  decisionItems: TaskDecisionItemsLoader,
): Resolvers {
  const builder = createBuilderResolvers(processes);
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
    approvalRecord: taskApprovalLoader(context, readTaskApprovalRecords),
  }));
  return {
    ...builder,
    Query: {
      ...builder.Query,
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
      ...builder.ProcessesMutations,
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
      approval: async ({ id, resultForm }, _args, context): Promise<TaskApprovalView | null> => {
        const subject = (await loaders(context).run.load(id))?.approval;
        return subject ? { taskId: id, subject, decidesItems: resultForm?.kind === "items" } : null;
      },
    },
    TaskApproval: {
      recordType: async ({ subject }, _args, context) =>
        (await loaders(context).approvalRecord.load(subject))
          ? publicRecordType(subject.recordType)
          : null,
      recordId: async ({ subject }, _args, context) =>
        (await loaders(context).approvalRecord.load(subject))?.recordId ?? null,
      descriptionMarkdown: async ({ subject }, _args, context) =>
        (await loaders(context).approvalRecord.load(subject))?.descriptionMarkdown ?? null,
      attachments: async ({ subject }, _args, context) =>
        (await loaders(context).approvalRecord.load(subject))?.attachments ?? null,
      openPage: async ({ subject }, _args, context) =>
        (await loaders(context).approvalRecord.load(subject))?.openPage ?? null,
      items: async ({ taskId, decidesItems }, _args, context) =>
        decidesItems ? ((await decisionItems(context).rows.load(taskId))?.items ?? []) : [],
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

/** The approval subject behind each of a request's records, read once per type and request. */
function taskApprovalLoader(
  context: GraphqlContext,
  readTaskApprovalRecords: ReadTaskApprovalRecords,
) {
  return new DataLoader<TaskApprovalSubjectKey, TaskApprovalRecord | null, string>(
    async (subjects) => {
      const found = new Map<string, TaskApprovalRecord>();
      for (const [recordType, keys] of Map.groupBy(subjects, ({ recordType }) => recordType)) {
        const read = await readTaskApprovalRecords(
          context.getActor(),
          recordType,
          keys.map(({ recordId }) => recordId),
        );
        for (const [recordId, record] of read) {
          found.set(subjectKey({ recordType, recordId }), record);
        }
      }
      return subjects.map((subject) => found.get(subjectKey(subject)) ?? null);
    },
    { cacheKeyFn: subjectKey },
  );
}

/** One approval subject as the loader caches and reads it: its type and id. */
function subjectKey({ recordType, recordId }: TaskApprovalSubjectKey): string {
  // A record type's id never holds a line break, so the two parts never run together.
  return `${recordType}\n${recordId}`;
}
