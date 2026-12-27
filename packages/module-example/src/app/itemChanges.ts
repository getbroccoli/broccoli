import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { FieldChange, HistoryAppend, Records } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  requireAgentWriteScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { type AssetRepository, type Item, itemRepository } from "../db";
import { ASSET } from "./assetRecordType";
import { ITEM, itemRecordValue } from "./itemRecordType";

/** Items' permission object and record type. */
export { ITEM } from "./itemRecordType";
const ITEM_RECORD = "acme.example.Item";

/** Most points one item holds: a page save refuses a larger number as input, so a typo never stores one. */
export const MAX_ITEM_POINTS = 1000;

/** Most characters an item's notes hold, as the page catalog caps a Markdown field. */
export const MAX_ITEM_NOTES_LENGTH = 20_000;

/** One item change still to make: the field's history lines and the write that stores its values. */
export interface ItemChange {
  changes: FieldChange[];
  write: () => Promise<void>;
}

/** One item field to save, as the history line and the change event name it. */
export interface ItemSave extends ItemChange {
  itemId: string;
  cause: HistoryAppend["cause"];
}

/** A locked item the caller can read. Hidden and missing items give the same refusal. */
export async function lockReadableItem(
  ctx: SecurityContext,
  tx: Tx,
  itemId: string,
): Promise<Item> {
  const id = parseUuid(itemId);
  const [item] = id ? await itemRepository(tx).lockByIds([id]) : [];
  if (!item) throw new ApplicationError("NOT_FOUND", "There is no such item.");
  const scope = await ctx.recordValueScope(ITEM, "read", itemRecordValue(item));
  if (!isInRecordScope(scope, item.assigneeId ?? "public")) {
    throw new ApplicationError("NOT_FOUND", "There is no such item.");
  }
  return item;
}

/** Refuses updates beyond the grants that reach this locked item's stored value. */
export function requireItemWrite(
  ctx: SecurityContext,
  item: Item,
  fields: readonly string[],
): Promise<void> {
  return ctx.requireWrite(ITEM, [item.assigneeId ?? "public"], fields, {
    record: itemRecordValue(item),
  });
}

/** Refuses a caller with no update grant before looking up an item. */
export function requireItemUpdateGrant(ctx: SecurityContext): void {
  requireAgentWriteScope(ctx);
  if (!ctx.hasGrant(ITEM, "update")) {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}

/**
 * The new assignee and the before and after labels for history; `refusalField` names the sent value
 * that an unknown person is refused by.
 */
export async function assigneeChange(
  employees: Employees,
  tx: Tx,
  oldValue: string | null,
  given: string | null,
  refusalField: string,
): Promise<{ assigneeId: string | null; change: FieldChange }> {
  const newValue = given == null ? null : parseUuid(given);
  const found = await employees.trusted(tx).read([oldValue, newValue].filter((id) => id !== null));
  if (given != null && !(newValue && found.has(newValue))) {
    throw new ApplicationError("INVALID_INPUT", "The assignee is not a person in Broccoli.", [
      { field: refusalField, code: "not_found" },
    ]);
  }
  const label = (id: string | null) => {
    const employee = id && found.get(id);
    return employee ? `${employee.firstName} ${employee.lastName}` : null;
  };
  return {
    assigneeId: newValue,
    change: {
      field: "assignee",
      oldValue,
      oldLabel: label(oldValue),
      newValue,
      newLabel: label(newValue),
    },
  };
}

/**
 * The item's new member ids and their history lines; an added id that names no employee is refused,
 * while a stored id that no longer does stays until someone removes it.
 */
export async function membersChange(
  employees: Employees,
  tx: Tx,
  oldIds: readonly string[],
  given: readonly string[],
): Promise<{ memberIds: string[]; changes: FieldChange[] }> {
  const stored = new Set(oldIds);
  const found = await employees.trusted(tx).read([...oldIds, ...given]);
  if (given.some((id) => !stored.has(id) && !found.has(id))) {
    throw new ApplicationError("INVALID_INPUT", "A member is not a person in Broccoli.", [
      { field: "members", code: "not_found" },
    ]);
  }
  const names = new Map(
    [...found].map(([id, employee]) => [id, `${employee.firstName} ${employee.lastName}`]),
  );
  return { memberIds: [...given], changes: membersChanges(oldIds, given, names) };
}

/** Each member added or removed, removals first in the old order and then additions in the new order. */
function membersChanges(
  oldIds: readonly string[],
  newIds: readonly string[],
  names: ReadonlyMap<string, string>,
): FieldChange[] {
  const before = new Set(oldIds);
  const after = new Set(newIds);
  return [
    ...oldIds
      .filter((id) => !after.has(id))
      .map((id) => ({
        field: "members",
        oldValue: id,
        oldLabel: names.get(id) ?? null,
        newValue: null,
      })),
    ...newIds
      .filter((id) => !before.has(id))
      .map((id) => ({
        field: "members",
        oldValue: null,
        newValue: id,
        newLabel: names.get(id) ?? null,
      })),
  ];
}

/** The item's new asset and its history line with both names; an unknown or unreadable asset is refused. */
export async function assetChange(
  assets: AssetRepository,
  ctx: SecurityContext,
  oldId: string | null,
  given: string | null,
): Promise<{ assetId: string | null; change: FieldChange }> {
  const found = await assets.findByIds(
    [oldId, given].filter((id): id is string => id !== null),
    await ctx.recordScope(ASSET, "read"),
  );
  const assetId = given == null ? null : parseUuid(given);
  if (given != null && !(assetId && found.some(({ id }) => id === assetId))) {
    throw new ApplicationError("INVALID_INPUT", "The asset is not a record in Broccoli.", [
      { field: "asset", code: "not_found" },
    ]);
  }
  const name = (id: string | null) => found.find((asset) => asset.id === id)?.name ?? null;
  return {
    assetId,
    change: {
      field: "asset",
      oldValue: oldId,
      oldLabel: name(oldId),
      newValue: assetId,
      newLabel: name(assetId),
    },
  };
}

/** Writes one item field, appends its history lines and publishes the change. */
export async function saveItemField(
  tx: Tx,
  records: Records,
  author: SecurityContext,
  { itemId, changes, cause, write }: ItemSave,
): Promise<void> {
  await write();
  await records.trusted(tx).appendHistory(author, {
    recordType: ITEM_RECORD,
    operation: "UPDATED",
    cause,
    records: [{ recordId: itemId, changes }],
  });
  const status = changes.find(({ field }) => field === "status");
  tx.publish("acme.example.item_updated", {
    itemId,
    fields: [...new Set(changes.map(({ field }) => field))],
    ...(status && { oldStatus: String(status.oldValue), newStatus: String(status.newValue) }),
  });
}
