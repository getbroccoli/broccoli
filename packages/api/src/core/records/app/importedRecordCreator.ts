import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistration, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { ImportProblem, ImportRowReview } from "../domain";

/** Creates one reviewed import row's record through its type, then its custom field values. */
export interface ImportedRecordCreator {
  /** Whether the record was created, and the row's problem when anything was refused. */
  createRow(
    ctx: SecurityContext,
    target: ImportTarget,
    row: ImportRowReview,
  ): Promise<{ created: boolean; problem: ImportProblem | null }>;
}

export interface ImportTarget {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  /** The type's custom field ids; core saves those, never the module. */
  customIds: ReadonlySet<string>;
}

export interface ImportedRecordCreatorDependencies {
  transact: Transact;
  logger: Logger;
  setFields: Records["setFields"];
}

const ROW_FAILED = "Couldn’t create this row.";

export function createImportedRecordCreator({
  transact,
  logger,
  setFields,
}: ImportedRecordCreatorDependencies): ImportedRecordCreator {
  return {
    async createRow(ctx, { recordType, registration, customIds }, { values }) {
      const entries = Object.entries(values);
      const own = Object.fromEntries(entries.filter(([name]) => !customIds.has(name)));
      const custom = Object.fromEntries(entries.filter(([name]) => customIds.has(name)));
      let id: string;
      try {
        id = await transact((tx) => registration.create!.run(ctx, tx, own));
      } catch (error) {
        return { created: false, problem: refusalOf(error, recordType, values) };
      }
      if (Object.keys(custom).length === 0) return { created: true, problem: null };
      // shortcut: custom fields are saved once the record is committed, as setFields reads it
      // outside the transaction; one transaction when RecordPort.read takes one.
      try {
        await transact((tx) => setFields(ctx, tx, recordType, id, custom));
        return { created: true, problem: null };
      } catch (error) {
        const refusal = refusalOf(error, recordType, values);
        const text = `Created without its custom fields: ${refusal.text}`;
        return { created: true, problem: { ...refusal, code: "CUSTOM_FIELDS_NOT_SAVED", text } };
      }
    },
  };

  /** A refused row's problem: the module's sentence, on the field it names when it has one. */
  function refusalOf(
    error: unknown,
    recordType: RecordType,
    values: Readonly<Record<string, unknown>>,
  ): ImportProblem {
    if (!(error instanceof ApplicationError)) {
      logger.error({ err: error, recordType }, "Failed to create an imported record");
      return { field: null, code: "RECORD_REFUSED", text: ROW_FAILED };
    }
    const [fieldError] = error.fieldErrors;
    const field = fieldError?.field.replace(/^fields\./, "");
    return {
      field: field !== undefined && field in values ? field : null,
      code: "RECORD_REFUSED",
      text: fieldError?.message ?? error.message,
    };
  }
}
