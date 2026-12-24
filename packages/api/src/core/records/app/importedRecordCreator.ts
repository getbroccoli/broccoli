import { ApplicationError, type FieldError, type Logger } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type {
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
  Records,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  registrationOf,
  type ImportProblem,
  type ImportRowReview,
  type NewLinkedRecord,
} from "../domain";

/**
 * Creates one reviewed import row's record through its type, with the new linked records it names
 * through theirs, then its custom field values.
 */
export interface ImportedRecordCreator {
  /** The rows, each ready one with its custom field values no save takes, or what its type's `check` finds. */
  check(
    ctx: SecurityContext,
    target: ImportTarget,
    rows: readonly ImportRowReview[],
  ): Promise<ImportRowReview[]>;
  /**
   * Whether the record was created, with `linked` in the same transaction, so a refused row leaves
   * none of them behind; the ids those got, in their order; and the row's problem when anything was
   * refused.
   */
  createRow(
    ctx: SecurityContext,
    target: ImportTarget,
    values: ImportRowReview["values"],
    linked: readonly LinkedToCreate[],
  ): Promise<{ created: boolean; linkedIds: string[]; problem: ImportProblem | null }>;
}

export interface ImportTarget {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  /** The type's custom field ids; core saves those, never the module. */
  customIds: ReadonlySet<string>;
}

/** A new linked record and its type. */
export interface LinkedToCreate {
  recordType: RecordType;
  record: NewLinkedRecord;
}

export interface ImportedRecordCreatorDependencies {
  registry: RecordTypeRegistry;
  transact: Transact;
  logger: Logger;
  setFields: Records["setFields"];
  /** Why each custom field value can't be saved on a record of the type, naming its field. */
  customFieldErrors: (
    recordType: RecordType,
    values: Readonly<Record<string, unknown>>,
  ) => readonly FieldError[];
}

export function createImportedRecordCreator({
  registry,
  transact,
  logger,
  setFields,
  customFieldErrors,
}: ImportedRecordCreatorDependencies): ImportedRecordCreator {
  return {
    async check(ctx, { recordType, registration, customIds }, rows) {
      const checked = rows.map((row) =>
        row.problems.length > 0
          ? row
          : { ...row, problems: customFieldProblems(recordType, row.values, customIds) },
      );
      const ready = checked.filter(({ problems }) => problems.length === 0);
      const refusals = await registration.create!.check?.(
        ctx,
        ready.map(({ values }) => splitValues(values, customIds).own),
      );
      if (!refusals) return checked;
      const refused = new Map(ready.map((row, index) => [row, refusals[index]]));
      return checked.map((row) => {
        const refusal = refused.get(row);
        return refusal ? { ...row, problems: [refusalOf(refusal, recordType, row.values)] } : row;
      });
    },
    async createRow(ctx, { recordType, registration, customIds }, values, linked) {
      const { own, custom } = splitValues(values, customIds);
      let id: string;
      let linkedIds: string[];
      let creating: LinkedToCreate | null = null;
      try {
        ({ id, linkedIds } = await transact(async (tx) => {
          const ids: string[] = [];
          for (creating of linked) ids.push(await createLinked(ctx, tx, creating));
          creating = null;
          const links = Object.fromEntries(linked.map(({ record }, i) => [record.field, ids[i]]));
          return {
            id: await registration.create!.run(ctx, tx, { ...own, ...links }),
            linkedIds: ids,
          };
        }));
      } catch (error) {
        return {
          created: false,
          linkedIds: [],
          problem: creating
            ? linkedRefusalOf(error, creating)
            : refusalOf(error, recordType, values),
        };
      }
      if (Object.keys(custom).length === 0) return { created: true, linkedIds, problem: null };
      // shortcut: custom fields are saved once the record is committed, as setFields reads it
      // outside the transaction; one transaction when RecordPort.read takes one.
      try {
        await transact((tx) => setFields(ctx, tx, recordType, id, custom));
        return { created: true, linkedIds, problem: null };
      } catch (error) {
        const refusal = refusalOf(error, recordType, values);
        return {
          created: true,
          linkedIds,
          problem: { ...refusal, code: "CUSTOM_FIELDS_NOT_SAVED" },
        };
      }
    },
  };

  function customFieldProblems(
    recordType: RecordType,
    values: ImportRowReview["values"],
    customIds: ReadonlySet<string>,
  ): ImportProblem[] {
    return customFieldErrors(recordType, splitValues(values, customIds).custom).map(
      ({ field, message }) => ({ field, code: "CUSTOM_FIELD_REFUSED", text: message ?? "" }),
    );
  }

  async function createLinked(
    ctx: SecurityContext,
    tx: Tx,
    { recordType, record }: LinkedToCreate,
  ) {
    const { port, create } = registrationOf(registry, recordType)!;
    return create!.run(ctx, tx, { ...record.values, [port!.title]: record.title });
  }

  /** The problem, on its link field, of a new linked record its type refused. */
  function linkedRefusalOf(error: unknown, { recordType, record }: LinkedToCreate): ImportProblem {
    const { text } = refusalOf(error, recordType, {});
    return { field: record.field, code: "LINKED_RECORD_REFUSED", text };
  }

  /**
   * A refused row's problem: the module's sentence, on the field it names when it has one; no
   * sentence for an unexpected failure, which the person reads as the row not being created.
   */
  function refusalOf(
    error: unknown,
    recordType: RecordType,
    values: Readonly<Record<string, unknown>>,
  ): ImportProblem {
    if (!(error instanceof ApplicationError)) {
      logger.error({ err: error, recordType }, "Failed to create an imported record");
      return { field: null, code: "RECORD_REFUSED", text: "" };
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

/**
 * A row's values for its type's `create`, and the filled ones of custom fields, which core saves. A
 * custom text holds one line, so the line breaks a spreadsheet cell may hold become spaces.
 */
function splitValues(values: ImportRowReview["values"], customIds: ReadonlySet<string>) {
  const entries = Object.entries(values);
  return {
    own: Object.fromEntries(entries.filter(([name]) => !customIds.has(name))),
    custom: Object.fromEntries(
      entries
        .filter(([name, value]) => customIds.has(name) && value !== null)
        .map(([name, value]) => [name, typeof value === "string" ? oneLine(value) : value]),
    ),
  };
}

function oneLine(text: string): string {
  return text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}
