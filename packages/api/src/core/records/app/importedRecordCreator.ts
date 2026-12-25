import { ApplicationError, type FieldError, type Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type {
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
  Records,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  newLinkedRecords,
  newRecordKey,
  type ImportProblem,
  type ImportRowReview,
  type NewLinkedRecord,
} from "../domain";
import { createLinkedRecordCreator, type LinkTypes } from "./linkedRecordCreator";

/**
 * Creates one reviewed import row's record through its type, with the new linked records it names
 * through theirs, then its custom field values.
 */
export interface ImportedRecordCreator {
  /**
   * The rows, each ready one with its custom field values no save takes, what its type's `check`
   * finds, or what the `check` of a new linked record's type finds about that record.
   */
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
    linked: readonly NewLinkedRecord[],
  ): Promise<{ created: boolean; linkedIds: string[]; problem: ImportProblem | null }>;
}

export interface ImportTarget {
  recordType: RecordType;
  registration: RecordTypeRegistration;
  /** The type's custom field ids; core saves those, never the module. */
  customIds: ReadonlySet<string>;
  linkTypes: LinkTypes;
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
  const linkedRecords = createLinkedRecordCreator(registry);
  return {
    async check(ctx, { recordType, registration, customIds, linkTypes }, rows) {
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
      const refused = new Map(ready.map((row, index) => [row, refusals?.[index]]));
      const accepted = ready.filter((row) => !refused.get(row));
      const linkedRefused = await linkedRecords.check(ctx, linkTypes, newLinkedRecords(accepted));
      return checked.map((row) => {
        if (row.problems.length > 0) return row;
        const refusal = refused.get(row);
        if (refusal) return { ...row, problems: [refusalOf(refusal, recordType, row.values)] };
        const problems = row.newRecords.flatMap((record) => {
          const linkedRefusal = linkedRefused.get(newRecordKey(record));
          return linkedRefusal ? [linkedRefusalOf(linkedRefusal, linkTypes, record)] : [];
        });
        return { ...row, problems };
      });
    },
    async createRow(ctx, { recordType, registration, customIds, linkTypes }, values, linked) {
      const { own, custom } = splitValues(values, customIds);
      let id: string;
      let linkedIds: string[];
      let creating: NewLinkedRecord | null = null;
      try {
        ({ id, linkedIds } = await transact(async (tx) => {
          const ids: string[] = [];
          for (creating of linked) {
            ids.push(await linkedRecords.create(ctx, tx, linkTypes, creating));
          }
          creating = null;
          const links = Object.fromEntries(linked.map(({ field }, i) => [field, ids[i]]));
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
            ? linkedRefusalOf(error, linkTypes, creating)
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

  /** The problem, on its link field, of a new linked record its type refused. */
  function linkedRefusalOf(
    error: unknown,
    linkTypes: LinkTypes,
    { field }: NewLinkedRecord,
  ): ImportProblem {
    const { text } = refusalOf(error, linkTypes.get(field)!, {});
    return { field, code: "LINKED_RECORD_REFUSED", text };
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
