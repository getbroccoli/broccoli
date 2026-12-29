import { ApplicationError } from "@getbroccoli/sdk";
import type { Connection, Orm, PageArgs, Transact } from "@getbroccoli/sdk/db";
import { paginate } from "@getbroccoli/sdk/db";
import type {
  RecordExportContent,
  RecordExportFact,
  RecordExportInputValues,
  RecordExportProblem,
  RecordExportRegistration,
  RecordType,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type PastRecordExport, RECORD_EXPORT_SORT_VALUES, recordExportRepository } from "../db";
import {
  EXPORT_MAX_ROWS,
  exportFileNameOf,
  ExportTooManyRowsError,
  parseRecordExportInputs,
  recordExportCsvOf,
  type RecordExportFormats,
  type RecordExportSheet,
  recordExportSheetOf,
} from "../domain";
import { loggedRecordExport, type RecordExportLogger } from "./loggedRecordExport";
import {
  readableRecordIds,
  type RecordExportSelection,
  selectedRecords,
} from "./selectedExportRecords";
import {
  type RecordExportSources,
  usableFormat,
  usableFormatsOf,
} from "./usableRecordExportFormats";

/** A format as the type's lists offer it. */
export type RecordExportFormat = { name: string } & Pick<
  RecordExportRegistration,
  "label" | "summary" | "inputs" | "note" | "plain"
>;

/** What an export would hold, before anyone downloads it. */
export interface RecordExportPreview {
  /** The records it holds, in the file's order; a download of these holds nothing else. */
  recordIds: string[];
  recordCount: number;
  /** How many of the asked for records an earlier export in this format held. */
  exportedCount: number;
  headers: string[];
  /** The first rows; `rowCount` counts all of them. */
  rows: (string | null)[][];
  rowCount: number;
  emptyColumns: RecordExportSheet["emptyColumns"];
  problems: readonly RecordExportProblem[];
  facts: readonly RecordExportFact[];
}

/** One downloaded file, with how many records and rows it holds. */
export interface RecordExportFile {
  name: string;
  text: string;
  recordCount: number;
  rowCount: number;
}

/** An export made earlier, by whoever made it. */
export interface PastExport extends PastRecordExport {
  label: string;
}

/** Exports records in the formats modules register, and remembers what went out. */
export interface RecordExportFormatService {
  /** The formats of this type the caller may use. */
  readFormats: (ctx: SecurityContext, recordType: RecordType) => Promise<RecordExportFormat[]>;
  preview: (ctx: SecurityContext, selection: RecordExportSelection) => Promise<RecordExportPreview>;
  /** Makes the file and remembers its records; refuses with CONFLICT what a problem blocks. */
  download: (ctx: SecurityContext, selection: RecordExportSelection) => Promise<RecordExportFile>;
  /** This type's exports in formats the caller may use, newest first, whoever made them. */
  readPastExports: (
    ctx: SecurityContext,
    recordType: RecordType,
    page: PageArgs,
  ) => Promise<Connection<PastExport>>;
  /**
   * Makes a past export's file anew from today's records and remembers nothing;
   * `missingCount` counts its records that are gone or that the caller may not read.
   */
  downloadAgain: (
    ctx: SecurityContext,
    exportId: string,
  ) => Promise<RecordExportFile & { missingCount: number }>;
}

export interface RecordExportFormatDependencies extends RecordExportSources {
  orm: Orm;
  transact: Transact;
  logger: RecordExportLogger;
}

/** The rows a preview shows; the whole file can hold 10,000. */
const PREVIEW_ROWS = 50;

export function createRecordExportFormatService(
  dependencies: RecordExportFormatDependencies,
): RecordExportFormatService {
  const { formats, orm, transact, logger } = dependencies;
  return {
    readFormats: async (ctx, recordType) =>
      (await usableFormatsOf(ctx, dependencies, recordType)).map(
        ([name, { label, summary, inputs, note, plain }]) => ({
          name,
          label,
          summary,
          inputs,
          note,
          plain,
        }),
      ),
    preview: async (ctx, selection) => {
      const format = await usableFormat(ctx, dependencies, selection.format);
      const inputs = parseRecordExportInputs(format, selection.inputsJson);
      const { recordIds, exportedCount } = await selectedRecords(ctx, dependencies, selection);
      const made = await contentOf(ctx, format, recordIds, inputs);
      return {
        recordIds,
        recordCount: recordIds.length,
        exportedCount,
        headers: made.sheet.headers,
        rows: made.sheet.cells.slice(0, PREVIEW_ROWS),
        rowCount: made.sheet.cells.length,
        emptyColumns: made.sheet.emptyColumns,
        problems: made.content.problems ?? [],
        facts: made.content.facts ?? [],
      };
    },
    download: (ctx, selection) =>
      loggedRecordExport(logger, ctx, namesOf(formats, selection.format), async () => {
        const format = await usableFormat(ctx, dependencies, selection.format);
        const inputs = parseRecordExportInputs(format, selection.inputsJson);
        const { recordIds } = await selectedRecords(ctx, dependencies, selection);
        const file = await fileOf(ctx, format, recordIds, inputs);
        if (!format.plain) {
          const exported = { format: selection.format, inputs, createdBy: userIdOf(ctx) };
          await transact((tx) => recordExportRepository(tx).insert(exported, recordIds));
        }
        return file;
      }),
    readPastExports: async (ctx, recordType, page) => {
      const usable = await usableFormatsOf(ctx, dependencies, recordType);
      const labels = new Map(usable.map(([name, { label }]) => [name, label]));
      return paginate(page, {
        order: { field: "NEWEST", direction: "DESC" },
        keysetValues: { NEWEST: RECORD_EXPORT_SORT_VALUES },
        fetch: async ({ after, limit }) => {
          const rows = await recordExportRepository(orm).findPage([...labels.keys()], {
            after,
            limit,
          });
          return rows.map(({ node, values }) => ({
            node: { ...node, label: labels.get(node.format)! },
            values,
          }));
        },
      });
    },
    downloadAgain: async (ctx, exportId) => {
      const past = await recordExportRepository(orm).find(exportId);
      const names = { exportId, ...(past ? namesOf(formats, past.format) : {}) };
      return loggedRecordExport(logger, ctx, names, async () => {
        if (!past) throw new ApplicationError("NOT_FOUND", "This export is gone.");
        const format = await usableFormat(ctx, dependencies, past.format);
        const recordIds = await recordExportRepository(orm).findRecordIds(exportId);
        const readable = await readableRecordIds(ctx, dependencies.registry, format, recordIds);
        const inputs = pastInputsOf(format, past.inputs);
        const file = await fileOf(ctx, format, readable, inputs);
        return { ...file, missingCount: recordIds.length - readable.length };
      });
    },
  };
}

/** The file to download; refuses an export of nothing and one a problem blocks, in its words. */
async function fileOf(
  ctx: SecurityContext,
  format: RecordExportRegistration,
  recordIds: readonly string[],
  inputs: RecordExportInputValues,
): Promise<RecordExportFile> {
  if (recordIds.length === 0) {
    throw new ApplicationError("CONFLICT", "There is nothing to export.");
  }
  const { content, sheet } = await contentOf(ctx, format, recordIds, inputs);
  const blocking = (content.problems ?? []).filter(({ blocks }) => blocks);
  if (blocking.length > 0) {
    throw new ApplicationError("CONFLICT", blocking.map(({ message }) => message).join(" "));
  }
  const file = content.file ?? {
    name: exportFileNameOf(format.label),
    text: recordExportCsvOf(sheet),
  };
  return { ...file, recordCount: recordIds.length, rowCount: sheet.cells.length };
}

async function contentOf(
  ctx: SecurityContext,
  format: RecordExportRegistration,
  recordIds: readonly string[],
  inputs: RecordExportInputValues,
): Promise<{ content: RecordExportContent; sheet: RecordExportSheet }> {
  // Nothing to write is no question for the format.
  const content = recordIds.length > 0 ? await format.write(ctx, recordIds, inputs) : { rows: [] };
  if (content.rows.length > EXPORT_MAX_ROWS) throw new ExportTooManyRowsError();
  return { content, sheet: recordExportSheetOf(content.rows) };
}

/** A past export's answers to what its format asks now; refuses when it asks for more. */
function pastInputsOf(
  { inputs = [] }: RecordExportRegistration,
  past: RecordExportInputValues,
): RecordExportInputValues {
  if (inputs.some(({ name }) => !past[name])) {
    throw new ApplicationError(
      "CONFLICT",
      "This format asks for more than it did then. Make a new export.",
    );
  }
  return Object.fromEntries(inputs.map(({ name }) => [name, past[name]!]));
}

function namesOf(formats: RecordExportFormats, name: string) {
  return { format: name, recordType: formats[name]?.recordType };
}

/** Who makes the export; only a signed-in person or their agent can. */
function userIdOf(ctx: SecurityContext): string {
  if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to continue.");
  return ctx.user.userId;
}
