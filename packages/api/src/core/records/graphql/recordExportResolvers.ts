import type { Resolvers } from "../../graphql";
import type { RecordExportFormatService } from "../app";
import { readableType } from "./readableType";

/** These resolvers and the exports': the formats, what an export would hold, and the ones already made. */
export function withRecordExports(
  resolvers: Resolvers,
  exportFormats: RecordExportFormatService,
): Resolvers {
  return {
    ...resolvers,
    ...recordExportTypes,
    Query: { ...resolvers.Query, ...recordExportQueries(exportFormats) },
  };
}

function recordExportQueries(
  exportFormats: RecordExportFormatService,
): Pick<
  NonNullable<Resolvers["Query"]>,
  "recordExportFormats" | "recordExportPreview" | "pastRecordExports"
> {
  return {
    recordExportFormats: (_parent, { recordType }, context) =>
      exportFormats.readFormats(context.getActor(), readableType(recordType)),
    recordExportPreview: (_parent, { selection }, context) =>
      exportFormats.preview(context.getActor(), selection),
    pastRecordExports: (_parent, { recordType, first, after }, context) =>
      exportFormats.readPastExports(context.getActor(), readableType(recordType), {
        first: first ?? undefined,
        after,
      }),
  };
}

const recordExportTypes: Pick<
  Resolvers,
  "RecordExportFormat" | "RecordExportInput" | "RecordExportProblem" | "PastRecordExport"
> = {
  RecordExportFormat: {
    inputs: ({ inputs }) => [...(inputs ?? [])],
    plain: ({ plain }) => plain ?? false,
  },
  RecordExportInput: { kind: () => "DATE" },
  RecordExportProblem: { recordIds: ({ recordIds }) => [...(recordIds ?? [])] },
  PastRecordExport: {
    exportedBy: ({ createdBy }) => ({ kind: "SIGNED_IN_USER", id: createdBy }),
    exportedAt: ({ createdAt }) => createdAt,
  },
};
