import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  fileDownload,
  type FileOperation,
  fileUpload,
  MAX_UPLOADED_FILE_BYTES,
  parseUploadedFileName,
} from "../files";
import type { RecordAttachmentService, RecordImportService } from "./app";
import type { ImportRowReview } from "./domain";
import {
  attachmentAnswerOf,
  exportBodySchema,
  exportedFile,
  IMPORT_REQUESTS_PER_MINUTE,
  importMappingSchema,
  MAX_IMPORT_FILE_BYTES,
  type RecordExportServices,
} from "./http";

export interface RecordFileServices extends RecordExportServices {
  /** Complete, so an operation can name the record types it works with. */
  registry: RecordTypeRegistry;
  attachments: RecordAttachmentService;
  imports: RecordImportService;
}

/** What a person does with files on any record, as their agent runs it. */
export function recordFileOperations(services: RecordFileServices): FileOperation[] {
  return [
    ...attachmentOperations(services),
    ...importOperations(services.imports),
    exportOperation(services),
  ];
}

function attachmentOperations({ registry, attachments }: RecordFileServices): FileOperation[] {
  const recordTypes = Object.entries(registry).flatMap(([recordType, registration]) =>
    registration.attachments === true ? [recordType] : [],
  );
  return [
    fileUpload({
      name: "recordAttachments.add",
      kind: "write",
      description: `Attaches a file to a record, such as a receipt or a photo. Record types with attachments: ${recordTypes.join(", ") || "none"}.`,
      values: z.strictObject({ recordType: recordTypeSchema, recordId: z.string().min(1) }),
      returns: "attachment { id name sizeBytes mimeType url addedAt }",
      maxBytes: MAX_UPLOADED_FILE_BYTES,
      authorize: async (ctx, { recordType, recordId }, fileName) => {
        parseUploadedFileName(fileName);
        await attachments.authorizeAdd(ctx, recordType, recordId);
      },
      run: async (ctx, values, file) => {
        const { name } = parseUploadedFileName(file.name);
        const added = await attachments.add(ctx, { ...values, name, bytes: file.bytes });
        return { attachment: attachmentAnswerOf(added) };
      },
    }),
    fileDownload({
      name: "recordAttachments.download",
      description: "Downloads a file attached to a record. recordAttachments lists their ids.",
      values: z.strictObject({ attachmentId: z.string().min(1) }),
      run: async (ctx, { attachmentId }) => {
        const file = await attachments.readDownload(ctx, attachmentId);
        if (!file) throw new ApplicationError("NOT_FOUND", "Attachment not found.");
        return file;
      },
    }),
  ];
}

function importOperations(imports: RecordImportService): FileOperation[] {
  const file = {
    maxBytes: MAX_IMPORT_FILE_BYTES,
    runsPerMinute: IMPORT_REQUESTS_PER_MINUTE,
  };
  const rowsValues = z.strictObject({
    recordType: recordTypeSchema,
    mapping: importMappingSchema.describe("Each field's column, counted from 0."),
  });
  return [
    fileUpload({
      ...file,
      name: "recordImports.readFile",
      kind: "read",
      description:
        "Step 1 of importing records from a spreadsheet, a CSV or Excel file: reads its columns and suggests a mapping. recordTypes says which types take imports. Remove blank rows from the file first, or the row numbers in later answers are too low.",
      values: z.strictObject({ recordType: recordTypeSchema }),
      returns: "sheet rowCount columns { header samples } fields labels mapping mappedBy",
      run: async (ctx, { recordType }, { bytes }) => {
        const { rows, ...read } = await imports.readFile(ctx, recordType, bytes);
        return { ...read, rowCount: rows.length };
      },
    }),
    fileUpload({
      ...file,
      name: "recordImports.review",
      kind: "read",
      description:
        "Step 2 of an import: checks every row of the spreadsheet with your mapping and creates nothing. Send the same file again.",
      values: rowsValues,
      returns:
        "readyCount firstRows { row values } rowsWithProblems problems { row field code text } newRecords { field title values }",
      run: async (ctx, { recordType, mapping }, { bytes }) => {
        const rows = await imports.readRows(ctx, recordType, bytes);
        const review = await imports.review(ctx, recordType, { mapping, rows });
        const ready = review.rows.filter(({ problems }) => problems.length === 0);
        const withProblems = review.rows.filter(({ problems }) => problems.length > 0);
        return {
          readyCount: ready.length,
          firstRows: ready.slice(0, SHOWN_ROWS).map(({ row, values }) => ({ row, values })),
          rowsWithProblems: withProblems.map(({ row }) => row),
          problems: shownProblemsOf(withProblems),
          newRecords: review.newRecords.slice(0, SHOWN_ENTRIES),
        };
      },
    }),
    fileUpload({
      ...file,
      name: "recordImports.create",
      kind: "write",
      description:
        "Step 3 of an import: creates the spreadsheet's rows without problems and leaves the rest. Then send a file with only the corrected rows: sending every row again creates duplicates. After a lost answer, look at the records before you repeat it.",
      values: rowsValues,
      returns: "created rowsNotCreated problems { row field code text }",
      run: async (ctx, { recordType, mapping }, { bytes }) => {
        const rows = await imports.readRows(ctx, recordType, bytes);
        const { created, problems } = await imports.create(ctx, recordType, { mapping, rows });
        return {
          created,
          rowsNotCreated: problems.map(({ row }) => row),
          problems: shownProblemsOf(problems),
        };
      },
    }),
  ];
}

function exportOperation(services: RecordExportServices): FileOperation {
  return fileDownload({
    name: "recordExports.download",
    description:
      "Downloads records you may read, at most 10,000, as a file: give recordType for a CSV spreadsheet of a list, where filter, search, order and fields work as in a list of records, or format for one that recordExportFormats names, such as the file an accounting app imports. Look at recordExportPreview before you download a format: the download remembers its records as exported, and later exports in that format leave them out unless includeExported is true.",
    values: exportBodySchema,
    run: (ctx: SecurityContext, values) => exportedFile(services, ctx, values),
  });
}

const recordTypeSchema = z
  .string()
  .min(1)
  .transform((recordType) => recordType as RecordType);

/** The agent has the file, so an answer shows only some rows; the row numbers are complete. */
const SHOWN_ROWS = 5;
const SHOWN_ENTRIES = 100;

function shownProblemsOf(rows: readonly ImportRowReview[]) {
  return rows
    .flatMap(({ row, problems }) => problems.map((problem) => ({ row, ...problem })))
    .slice(0, SHOWN_ENTRIES);
}
