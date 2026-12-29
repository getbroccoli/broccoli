import { ApplicationError, type FieldError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordStorage, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { databaseFailureOf } from "../../db";
import { fieldsOfConstraint } from "../db";
import { recordFacts } from "../domain";

/** A record as its refusals name it. */
interface NamedRecord {
  registration: RecordTypeRegistration;
  id: string;
  label: string;
}

/**
 * Refuses fields the caller may not change, by the type's own rule or by their update grant, and
 * one hidden from them, whose value they would overwrite unseen. Answers what a granted write was
 * judged on.
 */
export async function requireEditable(
  ctx: SecurityContext,
  tx: Tx,
  record: NamedRecord,
  fields: readonly string[],
) {
  const { registration, id, label } = record;
  const facts = await requireChangeable(ctx, tx, record, fields);
  const subjects = facts && new Map([[id, facts.subject]]);
  const hidden = (await registration.hiddenFields?.(ctx, [id], subjects))?.get(id);
  const unseen = fields.find((field) => hidden?.has(field));
  if (unseen !== undefined) throw cannotChange(label, unseen);
  return facts;
}

/** A refusal naming the field the caller cannot change. */
export function cannotChange(label: string, field: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", `You can't change this ${label.toLowerCase()}.`, [
    { field, code: "not_editable" },
  ]);
}

/** A refusal of every field a person must fill in again, led by the first one's own sentence. */
export function refusedValues(errors: readonly FieldError[]): ApplicationError {
  const message = errors.find((error) => error.message !== undefined)?.message;
  return new ApplicationError("INVALID_INPUT", message ?? "The input is invalid.", [...errors]);
}

/** A refusal of a field the type does not have, or does not take from a person. */
export function unknownField(label: string, field: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", `${label} has no field called ${field}.`, [
    { field, code: "unknown" },
  ]);
}

/**
 * The refusal of values the table's own unique indexes or checks turned down, naming those of the
 * written `fields` they cover, or all of them when the table declares none; null for another failure,
 * such as a clash on a value only the module set.
 */
export function storageRefusal(
  error: unknown,
  { label, storage }: { label: string; storage: RecordStorage },
  fields: readonly { name: string; label: string }[],
): ApplicationError | null {
  const { pgCode, constraint } = databaseFailureOf(error);
  const refuse = STORAGE_REFUSALS[pgCode ?? ""];
  if (!refuse) return null;
  const covered = fieldsOfConstraint(storage, constraint ?? "");
  const named = fields.filter(({ name }) => covered.has(name));
  if (covered.size > 0 && named.length === 0) return null;
  return refuse(label, named.length > 0 ? named : fields);
}

/** What each Postgres code refuses: a taken value, or one the table's checks turn down. */
const STORAGE_REFUSALS: Partial<Record<string, typeof takenByAnother>> = {
  "23505": takenByAnother,
  "23514": notAllowedNow,
};

/** A refusal of values the record's table does not take together, such as a handed-out asset's location. */
function notAllowedNow(
  label: string,
  fields: readonly { name: string; label: string }[],
): ApplicationError {
  const named = fields.map((field) => field.label).join(", ");
  const message = `This ${label.toLowerCase()} can't take that ${named} as it is now.`;
  return new ApplicationError(
    "INVALID_INPUT",
    message,
    fields.map(({ name }) => ({ field: name, code: "not_allowed_now", message })),
  );
}

/** A refusal of a value the table keeps unique and another record has. */
function takenByAnother(
  label: string,
  fields: readonly { name: string; label: string }[],
): ApplicationError {
  const named = fields.map((field) => field.label.toLowerCase()).join(", ");
  const message = `Another ${label.toLowerCase()} already has this ${named}.`;
  return new ApplicationError(
    "INVALID_INPUT",
    message,
    fields.map(({ name }) => ({ field: name, code: "taken", message })),
  );
}

async function requireChangeable(
  ctx: SecurityContext,
  tx: Tx,
  { registration, id, label }: NamedRecord,
  fields: readonly string[],
) {
  if ("readableIds" in registration) {
    const editable = registration.editableIds
      ? await registration.editableIds(ctx, [id])
      : new Set<string>();
    if (!editable.has(id)) throw cannotChange(label, fields[0] ?? "");
    return;
  }
  const facts = await recordFacts(registration, id, tx);
  if (!facts) throw cannotChange(label, fields[0] ?? "");
  await ctx.requireWrite(registration.permissions.object, [facts.subject], fields, {
    record: facts.record,
  });
  return facts;
}
