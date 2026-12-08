import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { FieldChange, HistoryAppend, Records } from "@broccoli/sdk/records";
import type { RecordScope, SecurityContext } from "@broccoli/sdk/security";

import { type Item, itemRepository } from "../db";

/** Items' permission object and record type. */
export const ITEM = "acme.example.item";
const ITEM_RECORD = "acme.example.Item";

/** One item change still to make: the field's before and after values and the write that stores them. */
export interface ItemChange {
  change: FieldChange;
  write: () => Promise<void>;
}

/** One item field to save, as the history line and the change event name it. */
export interface ItemSave extends ItemChange {
  itemId: string;
  cause: HistoryAppend["cause"];
}

/**
 * The item `itemId`, locked until the transaction ends; not found when the id is malformed or names
 * no item, or none `scope` reaches.
 */
export async function lockItem(tx: Tx, itemId: string, scope?: RecordScope): Promise<Item> {
  const id = parseUuid(itemId);
  const [item] = id ? await itemRepository(tx).lockByIds([id], scope) : [];
  if (!item) throw new ApplicationError("NOT_FOUND", "There is no such item.");
  return item;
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

/** Writes one item field, appends its history line and publishes the change. */
export async function saveItemField(
  tx: Tx,
  records: Records,
  author: SecurityContext,
  { itemId, change, cause, write }: ItemSave,
): Promise<void> {
  await write();
  await records.trusted(tx).appendHistory(author, {
    recordType: ITEM_RECORD,
    operation: "UPDATED",
    cause,
    records: [{ recordId: itemId, changes: [change] }],
  });
  tx.publish("acme.example.item_updated", { itemId, fields: [change.field] });
}
