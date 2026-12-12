import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";
import { parseRecordType, type Label, type LabelColour } from "@getbroccoli/sdk/records";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { LabelService } from "../app";

export function createResolvers(labels: LabelService, transact: Transact): Resolvers {
  return {
    Query: {
      labels: async (_parent, { includeArchived }, context) =>
        (await labels.list(context.getActor(), { includeArchived: includeArchived === true })).map(
          presentLabel,
        ),
      recordLabels: async (_parent, args, context) => {
        const ctx = context.getActor();
        const view = await labels.readRecord(ctx, {
          ...args,
          recordType: recordTypeOf(args.recordType, "You cannot read these labels."),
        });
        return { ...view, labels: view.labels.map(presentLabel) };
      },
      labelRecordCounts: async (_parent, _args, context) =>
        [...(await labels.countByLabel(context.getActor()))].map(([labelId, count]) => ({
          labelId,
          count,
        })),
    },
    Mutation: {
      createLabel: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["LabelPayload"]>(async () => {
          const ctx = context.getActor();
          const { colour, recordId, recordType, ...details } = input;
          if ((recordId == null) !== (recordType == null)) {
            throw invalidInput([
              { field: recordId == null ? "recordId" : "recordType", code: "required" },
            ]);
          }
          const label = await labels.create(ctx, {
            ...details,
            colour: colourOf(colour),
            record:
              recordType == null
                ? undefined
                : {
                    recordId: recordId!,
                    recordType: recordTypeOf(
                      recordType,
                      "You cannot change labels on this record.",
                    ),
                  },
          });
          return { label: presentLabel(label) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      updateLabel: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["LabelPayload"]>(async () => {
          const { colour, name, archived, ...details } = input;
          const label = await labels.update(context.getActor(), {
            ...details,
            name: name ?? undefined,
            colour: colourOf(colour),
            archived: archived ?? undefined,
          });
          return { label: presentLabel(label) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      setRecordLabels: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["RecordLabelsPayload"]>(async () => {
          const ctx = context.getActor();
          const recordType = recordTypeOf(
            input.recordType,
            "You cannot change labels on this record.",
          );
          const assigned = await transact((tx) =>
            labels.setLabels(ctx, tx, recordType, input.recordId, input.labelIds),
          );
          return { recordLabels: { canChange: true, labels: assigned.map(presentLabel) } };
        }, ["INVALID_INPUT"]),
    },
  };
}

function recordTypeOf(value: string, refusal: string) {
  const recordType = parseRecordType(value);
  if (!recordType) throw new ApplicationError("FORBIDDEN", refusal);
  return recordType;
}

function presentLabel(label: Label) {
  return { ...label, colour: toEnum(label.colour) };
}

function colourOf(colour: Uppercase<LabelColour> | null | undefined): LabelColour | undefined {
  return colour?.toLowerCase() as LabelColour | undefined;
}
