import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import { eq, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type {
  HistoryCause,
  RecordCustomFields,
  Records,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { type AnyPgColumn, getTableConfig } from "drizzle-orm/pg-core";

import {
  createRecordHistoryService,
  recordFacts,
  registrationOf,
  takesWritableCustomFields,
} from "../../records";
import type { CustomField } from "../domain";
import type { CustomFields, CustomFieldValueInput } from "./customFieldsService";

/** Stores custom field values on a module's records, checked against the record type's own rights. */
export interface RecordFieldWriteService {
  /**
   * Stores these values on one record of a type that takes custom fields, inside `tx`: the caller's
   * update grant must reach the record and, through `requireWrite`, each field. Refuses with
   * FORBIDDEN a type without checked records or a caller its grants refuse, with NOT_FOUND an id
   * that names no record the caller may read, and with INVALID_INPUT a field the type does not
   * serve and a value its kind refuses, storing nothing; appends the history line of each change,
   * with the cause given or a direct edit's.
   */
  setFields: (
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    recordId: string,
    values: Readonly<Record<string, unknown>>,
    cause?: HistoryCause,
  ) => Promise<void>;
}

export function createRecordFieldWriteService({
  recordTypes,
  served,
  change,
  securityForWrite,
}: {
  recordTypes: RecordTypeRegistry;
  /** The record type's active fields, which a caller may set when they are ordinary. */
  served: (recordType: RecordType) => readonly CustomField[];
  change: CustomFields["change"];
  securityForWrite: Records["securityForWrite"];
}): RecordFieldWriteService {
  const history = createRecordHistoryService();
  return {
    async setFields(ctx, tx, recordType, recordId, values, cause) {
      const registration = registrationOf(recordTypes, recordType);
      if (!takesWritableCustomFields(registration)) {
        throw new ApplicationError("FORBIDDEN", "You cannot change these records.");
      }
      const id = registration.canonicalId(recordId);
      if (!id) throw recordNotFound();
      const { object } = registration.permissions;
      if (!registration.property && !(await registration.port.read(ctx, [id])).has(id)) {
        throw recordNotFound();
      }
      const facts = await recordFacts(registration, id, tx);
      if (!facts) throw recordNotFound();
      const checked = securityForWrite(ctx, tx);
      if (registration.property) {
        try {
          await checked.requireInScope(object, "read", facts.subject, facts.record);
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "FORBIDDEN")
            throw recordNotFound();
          throw error;
        }
      }
      refuseUnknownFields(served(recordType), values);
      await checked.requireWrite(object, [facts.subject], Object.keys(values), {
        record: facts.record,
      });
      const locked = await lockValues(tx, registration.customFields, id);
      if (!locked) throw recordNotFound();
      const changed = await change(ctx, tx, {
        recordType,
        current: locked.current,
        sent: sentOf(values),
      });
      if (changed.changes.length === 0) return;
      await saveValues(tx, registration.customFields, locked, changed.values);
      await history.append(ctx, tx, {
        recordType,
        operation: "UPDATED",
        cause: cause ?? { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: id, changes: changed.changes }],
      });
    },
  };
}

/** A record's custom values read under the row's lock, with the key that holds the row. */
interface LockedValues {
  id: string;
  key: AnyPgColumn;
  current: CustomFieldValues;
}

/** Refuses each field the record type does not serve as ordinary and active, as an unknown one. */
function refuseUnknownFields(
  fields: readonly CustomField[],
  values: Readonly<Record<string, unknown>>,
): void {
  const known = new Set(fields.filter((field) => !field.sensitive).map(({ id }) => id));
  const unknown = Object.keys(values).filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw invalidInput(unknown.map((id) => ({ field: `fields.${id}`, code: "unknown" })));
  }
}

function sentOf(values: Readonly<Record<string, unknown>>): CustomFieldValueInput[] {
  return Object.entries(values).map(([fieldId, valueJson]) => ({ fieldId, valueJson }));
}

/** The record's values, read under its row's lock so a save of other fields meanwhile is not lost. */
async function lockValues(
  tx: Tx,
  customFields: RecordCustomFields,
  id: string,
): Promise<LockedValues | null> {
  const key = primaryKeyOf(customFields);
  const [row] = await ormOf(tx)
    .select({ fields: customFields.column })
    .from(customFields.column.table)
    .where(eq(key, id))
    .for("update");
  return row ? { id, key, current: row.fields as CustomFieldValues } : null;
}

async function saveValues(
  tx: Tx,
  customFields: RecordCustomFields,
  { id, key }: LockedValues,
  values: CustomFieldValues,
): Promise<void> {
  await ormOf(tx)
    .update(customFields.column.table)
    .set({ [customFields.column.name]: values })
    .where(eq(key, id));
}

function recordNotFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "There is no such record.");
}

/** The primary key of the column's table, which core locks a record by; every module table has one. */
function primaryKeyOf(customFields: RecordCustomFields): AnyPgColumn {
  const key = getTableConfig(customFields.column.table).columns.find(({ primary }) => primary);
  if (!key) throw new Error(`Table ${customFields.column.table._.name} has no primary key.`);
  return key;
}
