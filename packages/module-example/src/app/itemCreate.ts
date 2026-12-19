import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { RecordCreate, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository, ITEM_STATUSES, itemRepository } from "../db";
import { assetChange, MAX_ITEM_NOTES_LENGTH, MAX_ITEM_POINTS } from "./itemChanges";
import { ITEM, ITEM_RECORD_TYPE, itemRecordValue } from "./itemRecordType";
import { requireFreeReference } from "./saveItem";

const ITEM_VALUES = z.object({
  reference: z.string().trim().min(1).max(40),
  status: z.enum(ITEM_STATUSES).nullish(),
  date: z.iso.date().nullish(),
  notes: z.string().max(MAX_ITEM_NOTES_LENGTH).nullish(),
  points: z.number().int().min(0).max(MAX_ITEM_POINTS).nullish(),
  cost: z.object({ minor: z.string().regex(/^-?\d+$/), currency: z.string().length(3) }).nullish(),
  asset: z.uuid().nullish(),
  coordinator: z.uuid().nullish(),
});

/** The sentence a refused value shows on its row, by the field it belongs to. */
const REFUSALS: Record<string, string> = {
  reference: "Reference needs 1 to 40 characters.",
  status: "Status is not one of the item's statuses.",
  date: "Date is not a date.",
  notes: `Notes can have at most ${MAX_ITEM_NOTES_LENGTH} characters.`,
  points: `Points must be a whole number from 0 to ${MAX_ITEM_POINTS}.`,
  cost: "Cost is not an amount.",
  asset: "The asset is not a record in Broccoli.",
  coordinator: "The coordinator is not a person in Broccoli.",
};

/**
 * Creates an item from field values, as an imported spreadsheet row does: like the Add item
 * action, the caller's own unshared item, which their grants must let them create. An import names
 * its asset by name and may add the assets no name matches; it names its coordinator by work email.
 */
export function createItems(employees: Employees, records: Records): RecordCreate {
  return {
    fields: Object.keys(ITEM_VALUES.shape),
    createsMissing: { asset: [] },
    run: async (ctx: SecurityContext, tx: Tx, input) => {
      const assigneeId = ctx.user?.employeeId;
      if (!assigneeId) throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
      await records.requireCreate(
        ctx,
        ITEM,
        assigneeId,
        itemRecordValue({ assigneeId, shared: "false" }),
      );
      const values = parsedValues(input);
      await requireFreeReference(ctx, tx, null, values.reference);
      if (values.asset) await assetChange(assetRepository(tx), ctx, null, values.asset);
      if (values.coordinator) await requirePerson(employees, ctx, values.coordinator);
      const item = await itemRepository(tx).insert({
        reference: values.reference,
        assigneeId,
        shared: "false",
        status: values.status ?? "planned",
        date: values.date ?? null,
        notes: values.notes?.trim() ? values.notes : null,
        points: values.points ?? null,
        costMinor: values.cost ? BigInt(values.cost.minor) : null,
        costCurrency: values.cost?.currency ?? null,
        assetId: values.asset ?? null,
        coordinatorId: values.coordinator ?? null,
      });
      await records.trusted(tx).appendHistory(ctx, {
        recordType: ITEM_RECORD_TYPE,
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: item.id, changes: [] }],
      });
      return item.id;
    },
  };
}

function parsedValues(input: Readonly<Record<string, unknown>>) {
  const parsed = ITEM_VALUES.safeParse(input);
  if (parsed.success) return parsed.data;
  const field = String(parsed.error.issues[0]?.path[0] ?? "");
  throw new ApplicationError("INVALID_INPUT", REFUSALS[field] ?? "This item is not valid.", [
    { field, code: "invalid" },
  ]);
}

async function requirePerson(employees: Employees, ctx: SecurityContext, id: string) {
  if ((await employees.read(ctx, [id])).has(id)) return;
  throw new ApplicationError("INVALID_INPUT", REFUSALS.coordinator!, [
    { field: "coordinator", code: "not_found" },
  ]);
}
