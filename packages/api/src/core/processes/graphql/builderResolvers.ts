import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { ProcessService } from "../app";

/** Writing processes, starting them from their forms and following their runs. */
export function createBuilderResolvers(processes: ProcessService) {
  const { builder, forms } = processes;
  return {
    Query: {
      processes: (_parent, _args, context) => builder.listProcesses(context.getActor()),
      process: (_parent, { key }, context) => builder.readProcess(context.getActor(), key),
      processCatalog: (_parent, _args, context) => builder.readCatalog(context.getActor()),
      processDefinitionProblems: (_parent, { definitionJson }, context) =>
        builder.checkDefinition(context.getActor(), definitionJson),
      processPreview: (_parent, { input }, context) =>
        builder.preview(context.getActor(), {
          definition: input.definitionJson,
          day: input.day,
          subjectFirstName: input.subjectFirstName,
          managerId: input.managerId ?? null,
          recordDates: input.recordDatesJson,
          values: input.valuesJson,
          answers: input.answersJson,
        }),
      processRuns: (_parent, { processKey }, context) =>
        processes.listRuns(context.getActor(), processKey),
      processRun: (_parent, { id }, context) => processes.readRun(context.getActor(), id),
      processRunDeadlineChanges: (_parent, { runId }, context) =>
        processes.readDeadlineChanges(context.getActor(), runId),
      processStartForms: (_parent, _args, context) => forms.listForms(context.getActor()),
    },
    ProcessesMutations: {
      createProcess: (_parent, { input }, context) =>
        processPayload(() => builder.createProcess(context.getActor(), input.name)),
      saveProcessDraft: (_parent, { input }, context) =>
        processPayload(() =>
          builder.saveDraft(context.getActor(), {
            processKey: input.processKey,
            name: input.name,
            description: input.description,
            definition: input.definitionJson,
          }),
        ),
      publishProcess: (_parent, { input }, context) =>
        processPayload(() => builder.publishDraft(context.getActor(), input.processKey)),
      discardProcessDraft: (_parent, { input }, context) =>
        processPayload(() => builder.discardDraft(context.getActor(), input.processKey)),
      turnProcessOn: (_parent, { input }, context) =>
        processPayload(async () => {
          await processes.turnOn(context.getActor(), input.processKey);
          return builder.readProcess(context.getActor(), input.processKey);
        }),
      turnProcessOff: (_parent, { input }, context) =>
        processPayload(async () => {
          await processes.turnOff(context.getActor(), input.processKey);
          return builder.readProcess(context.getActor(), input.processKey);
        }),
      sendProcessStartForm: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ProcessStartFormSendPayload"]>(
          () =>
            forms.sendForm(context.getActor(), {
              processKey: input.processKey,
              employeeId: input.employeeId ?? null,
              answers: input.answersJson,
            }),
          ["NOT_FOUND", "CONFLICT", "INVALID_INPUT"],
        ),
      changeProcessRunDeadlines: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ProcessRunDeadlinesPayload"]>(async () => {
          const { runId, changes } = input;
          await processes.changeDeadlines(
            context.getActor(),
            runId,
            changes.map(({ taskId, to }) => ({ taskId, to: to ?? null })),
          );
          return { run: await processes.readRun(context.getActor(), runId) };
        }, ["NOT_FOUND", "CONFLICT"]),
    },
    Process: {
      isOn: ({ turnedOnAt }) => turnedOnAt !== null,
      isBuiltIn: ({ builtIn }) => builtIn,
      publishedVersion: ({ activeVersion }) => activeVersion?.version ?? null,
      draftVersion: ({ draft }) => draft?.version ?? null,
      definitionJson: ({ draft, activeVersion }) => (draft ?? activeVersion)!.definition,
    },
    ProcessPreviewTask: {
      assigneeId: ({ assignee }) => assignee.employeeId,
      assignedByJson: ({ assignedBy }) => assignedBy,
    },
    ProcessPreviewStep: {
      status: ({ status }) => toEnum(status),
      skipReason: ({ skipReason }) => (skipReason ? toEnum(skipReason) : null),
    },
    ProcessApprovalState: {
      status: ({ status }) => toEnum(status),
    },
    ProcessRepeatedDecider: {
      personId: ({ employeeId }) => employeeId,
    },
    ProcessRun: {
      status: ({ status }) => toEnum(status),
    },
    ProcessRunStep: {
      status: ({ status }) => toEnum(status),
      skipReason: ({ skipReason }) => (skipReason ? toEnum(skipReason) : null),
    },
    ProcessRunTask: {
      isOpen: ({ status }) => status === "to_do",
    },
    ProcessStartForm: {
      about: ({ about }) => toEnum(about),
    },
    ProcessStartFormField: {
      kind: ({ kind }) => toEnum(kind),
      options: ({ options }) => options ?? null,
    },
  } satisfies Resolvers;
}

function processPayload(
  change: () => Promise<Awaited<ReturnType<ProcessService["builder"]["discardDraft"]>>>,
) {
  return mutationPayload<ResolversTypes["ProcessPayload"]>(
    async () => ({ process: await change() }),
    ["NOT_FOUND", "CONFLICT", "INVALID_INPUT"],
  );
}
