import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import { DecisionsError, type Decisions } from "@getbroccoli/sdk/ai";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type {
  FieldDescription,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
  Records,
} from "@getbroccoli/sdk/records";
import { requireSignedIn, type SecurityContext } from "@getbroccoli/sdk/security";

import { readSpreadsheet } from "../../../utils";
import {
  columnsByHeader,
  IMPORT_UNMASKED_KEYS,
  importColumnsOf,
  importQuestions,
  newLinkedRecords,
  newRecordKey,
  readImportAnswers,
  registrationOf,
  reviewImportRows,
  type ImportColumn,
  type ImportColumns,
  type ImportField,
  type ImportRowReview,
  type NewLinkedRecord,
} from "../domain";
import {
  createImportedRecordCreator,
  type ImportedRecordCreatorDependencies,
  type ImportTarget,
} from "./importedRecordCreator";
import { createImportLinkService } from "./importLinkService";
import type { RecordCreateService } from "./recordCreateService";
import { portGranted, takesImports } from "./recordPortService";

/**
 * Creates records of a type from a spreadsheet, for callers whose grants let them create its
 * records: read the file and suggest which column fills which field, review every row, then
 * create the rows without problems. Nothing is kept between the steps: each one gets the rows.
 * Link cells name records by exact title and person cells people by work email.
 */
export interface RecordImportService {
  /** The file's first sheet: its columns, the rows below its header and the suggested mapping. */
  readFile(ctx: SecurityContext, recordType: RecordType, bytes: Uint8Array): Promise<ImportFile>;
  /** The rows alone, as `readFile` gives them, without suggesting a mapping. */
  readRows(ctx: SecurityContext, recordType: RecordType, bytes: Uint8Array): Promise<string[][]>;
  /** Every row that holds a value, as the record it creates, with its problems. */
  review(ctx: SecurityContext, recordType: RecordType, input: ImportInput): Promise<ImportReview>;
  /**
   * Creates each row without problems in its own transaction, with the new linked records it is the
   * first to name; returns the rows left with problems.
   */
  create(ctx: SecurityContext, recordType: RecordType, input: ImportInput): Promise<ImportResult>;
}

export interface ImportFile {
  /** The sheet's name in a workbook; null for a CSV file. */
  sheet: string | null;
  columns: ImportColumn[];
  /** The rows below the header, the first being the spreadsheet's row 2. */
  // shortcut: the file reader drops blank rows, so row numbers after one are off by the blanks
  // above; keep blank rows in readSpreadsheet once Setup's staff file checks allow them.
  rows: string[][];
  /** The names of the fields a column may fill, in the type's order. */
  fields: string[];
  /** Each of those fields' label, including the columns of a new linked record. */
  labels: Record<string, string>;
  /** The suggested column of each field. */
  mapping: ImportColumns;
  /** Who suggested the mapping: the AI, or header names when AI is off. */
  mappedBy: "MAPPED_BY_AI" | "MAPPED_BY_HEADER_NAMES";
}

export interface ImportReview {
  rows: ImportRowReview[];
  /** The linked records the ready rows name that no title matches, once each, created with the first row that names them. */
  newRecords: NewLinkedRecord[];
}

export interface ImportInput {
  /** The column of each field. */
  mapping: ImportColumns;
  rows: readonly (readonly string[])[];
}

export interface ImportResult {
  created: number;
  /** The rows not created, with why. */
  problems: ImportRowReview[];
}

export interface RecordImportDependencies {
  registry: RecordTypeRegistry;
  creates: RecordCreateService;
  transact: Transact;
  logger: Logger;
  decisions: Decisions;
  companyCurrency: CompanyCurrency;
  /** Stores the type's custom field values on a record it just created. */
  setFields: Records["setFields"];
  /** The ids of the custom fields the type serves now; core saves those, never the module. */
  customFieldIds: (recordType: RecordType) => readonly string[];
  /** Why each custom field value can't be saved on a record of the type, naming its field. */
  customFieldErrors: ImportedRecordCreatorDependencies["customFieldErrors"];
  /** Finds the people person cells name by work email. */
  employees: Employees;
}

/** What the import takes from other modules and the AI, given by whoever composes the records. */
export type RecordImportInputs = Pick<
  RecordImportDependencies,
  "decisions" | "setFields" | "customFieldIds" | "customFieldErrors" | "employees"
>;

/** Within Setup's import limits, so a whole file is reviewed and created in one request. */
export const IMPORT_MAX_ROWS = 10_000;
export const IMPORT_MAX_COLUMNS = 100;

export function createRecordImportService(deps: RecordImportDependencies): RecordImportService {
  const { registry, logger, companyCurrency } = deps;
  const creator = createImportedRecordCreator(deps);
  const links = createImportLinkService(deps);
  const importable = async (ctx: SecurityContext, recordType: RecordType) => {
    const registration = await requireImport(ctx, registry, recordType);
    const customIds = deps.customFieldIds(recordType);
    const fields = await links.importFields(ctx, registration, customIds);
    const linkTypes = new Map(
      fields.flatMap(({ name, to }) => (to ? [[name, to as RecordType] as const] : [])),
    );
    return {
      target: { recordType, registration, customIds: new Set(customIds), linkTypes },
      fields,
    };
  };
  const reviewRows = async (
    ctx: SecurityContext,
    { target, fields }: { target: ImportTarget; fields: ImportField[] },
    input: ImportInput,
  ) => {
    const mapping = checkedMapping(input.mapping, fields);
    const rows = reviewImportRows(
      input.rows,
      mapping,
      fields,
      await companyCurrency.read(ctx),
      await links.match(ctx, input.rows, mapping, fields),
    );
    return creator.check(ctx, target, rows);
  };
  return {
    async readFile(ctx, recordType, bytes) {
      const { fields } = await importable(ctx, recordType);
      const sheet = await readFirstSheet(bytes);
      const columns = importColumnsOf(sheet.rows);
      const suggested = await suggestColumns(deps.decisions, columns, fields);
      logger.info(
        {
          recordType,
          rows: sheet.rows.length - 1,
          columns: columns.length,
          mappedBy: suggested.mappedBy,
        },
        "Read a record import file",
      );
      return {
        sheet: sheet.name,
        columns,
        rows: sheet.rows.slice(1),
        fields: fields.map(({ name }) => name),
        labels: Object.fromEntries(fields.map(({ name, label }) => [name, label])),
        ...suggested,
      };
    },
    async readRows(ctx, recordType, bytes) {
      await requireImport(ctx, registry, recordType);
      return (await readFirstSheet(bytes)).rows.slice(1);
    },
    async review(ctx, recordType, input) {
      const rows = await reviewRows(ctx, await importable(ctx, recordType), input);
      return { rows, newRecords: newLinkedRecords(rows) };
    },
    async create(ctx, recordType, input) {
      const type = await importable(ctx, recordType);
      const problems: ImportRowReview[] = [];
      let created = 0;
      const rows = await reviewRows(ctx, type, input);
      const linked = new Map(
        newLinkedRecords(rows).map((record) => [newRecordKey(record), record]),
      );
      const linkedIds = new Map<string, string>();
      // shortcut: one request creates up to IMPORT_MAX_ROWS rows in turn; move to a job if files grow.
      for (const row of rows) {
        if (row.problems.length > 0) {
          problems.push(row);
          continue;
        }
        const keys = row.newRecords.map(newRecordKey);
        const missing = keys.filter((key) => !linkedIds.has(key));
        const values = { ...row.values };
        for (const key of keys) {
          if (linkedIds.has(key)) values[linked.get(key)!.field] = linkedIds.get(key);
        }
        const result = await creator.createRow(
          ctx,
          type.target,
          values,
          missing.map((key) => linked.get(key)!),
        );
        result.linkedIds.forEach((id, index) => linkedIds.set(missing[index]!, id));
        if (result.created) created += 1;
        if (result.problem) problems.push({ ...row, values, problems: [result.problem] });
      }
      logger.info(
        {
          userId: ctx.user?.userId,
          recordType,
          created,
          linkedCreated: linkedIds.size,
          problems: problems.length,
        },
        "Imported records",
      );
      return { created, problems };
    },
  };
}

/** The registration, when the caller may create its records and the type takes imports. */
async function requireImport(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  recordType: RecordType,
): Promise<RecordTypeRegistration> {
  requireSignedIn(ctx);
  const registration = registrationOf(registry, recordType);
  if (
    !registration ||
    !takesImports(registration) ||
    !("permissions" in registration) ||
    !(await portGranted(ctx, recordType, registration, "create"))
  ) {
    throw new ApplicationError("FORBIDDEN", "You cannot import these records.");
  }
  return registration;
}

/** The file's first sheet that holds a value, within the import's limits. */
async function readFirstSheet(bytes: Uint8Array) {
  const sheets = await readSpreadsheet(bytes);
  if (sheets === null) throw invalidInput([{ field: "file", code: "unsupported_file" }]);
  const sheet = sheets.find(({ rows }) => rows.length > 1);
  if (!sheet) throw invalidInput([{ field: "file", code: "empty" }]);
  if (sheet.rows.length - 1 > IMPORT_MAX_ROWS) {
    throw invalidInput([{ field: "file", code: "too_many_rows" }]);
  }
  if (sheet.rows.some((row) => row.length > IMPORT_MAX_COLUMNS)) {
    throw invalidInput([{ field: "file", code: "too_many_columns" }]);
  }
  return sheet;
}

/** The AI's mapping; header names when AI is off, such as in a sandbox or without a model. */
async function suggestColumns(
  decisions: Decisions,
  columns: readonly ImportColumn[],
  fields: readonly ImportField[],
): Promise<Pick<ImportFile, "mapping" | "mappedBy">> {
  const { state, questions } = importQuestions(columns, fields);
  try {
    const answers = await decisions.decide(state, questions, {
      unmaskedKeys: IMPORT_UNMASKED_KEYS,
    });
    return { mapping: readImportAnswers(answers, columns, fields), mappedBy: "MAPPED_BY_AI" };
  } catch (error) {
    if (!(error instanceof DecisionsError)) throw error;
    return { mapping: columnsByHeader(columns, fields), mappedBy: "MAPPED_BY_HEADER_NAMES" };
  }
}

/** The mapping, refusing a field the import does not fill or two fields on one column. */
function checkedMapping(
  mapping: ImportColumns,
  fields: readonly FieldDescription[],
): ImportColumns {
  const names = new Set(fields.map(({ name }) => name));
  const used = Object.values(mapping);
  if (Object.keys(mapping).some((name) => !names.has(name)) || new Set(used).size !== used.length) {
    throw invalidInput([{ field: "mapping", code: "invalid" }]);
  }
  return mapping;
}
