import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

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
