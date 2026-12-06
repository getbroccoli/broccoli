import { z } from "zod";
import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { ProcessActionRegistrations } from "@broccoli/sdk/processes";
import type { FieldChange, Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { itemRepository } from "../db";

/** Items' permission object and record type. */
const ITEM = "acme.example.item";
const ITEM_RECORD = "acme.example.Item";

export function itemActions(employees: Employees, records: Records): ProcessActionRegistrations {
  const mayUpdate = (author: SecurityContext) => author.requireEveryRecord(ITEM, "update");
  return {
    "acme.example.reassignItem": {
      params: z.object({ itemId: z.string(), assigneeId: z.string().nullable() }),
      authorize: mayUpdate,
      run: async (_, tx, { params, author, cause }) => {
        // First, so a person who may not write learns nothing of the item or assignee.
        mayUpdate(author);
        // Before the item, as deleting an employee takes employee writes before it clears their items' assignee.
        await employees.trusted(tx).holdWrites();
        const itemId = parseUuid(params.itemId);
        const [item] = itemId ? await itemRepository(tx).lockByIds([itemId]) : [];
        if (!item) throw new ApplicationError("NOT_FOUND", "There is no such item.");
        const { assigneeId, change } = await assigneeChange(
          employees,
          tx,
          item.assigneeId,
          params.assigneeId,
        );
        if (item.assigneeId === assigneeId) return;
        await itemRepository(tx).setAssignee(item.id, assigneeId);
        await records.trusted(tx).appendHistory(author, {
          recordType: ITEM_RECORD,
          operation: "UPDATED",
          cause,
          records: [{ recordId: item.id, changes: [change] }],
        });
        tx.publish("acme.example.item_updated", { itemId: item.id, fields: ["assignee"] });
      },
    },
  };
}

/**
 * Resolves the new assignee and the before and after labels for history.
 */
async function assigneeChange(
  employees: Employees,
  tx: Tx,
  oldValue: string | null,
  given: string | null,
): Promise<{ assigneeId: string | null; change: FieldChange }> {
  const newValue = given == null ? null : parseUuid(given);
  const found = await employees.trusted(tx).read([oldValue, newValue].filter((id) => id !== null));
  if (given != null && !(newValue && found.has(newValue))) {
    throw new ApplicationError("INVALID_INPUT", "The assignee is not a person in Broccoli.", [
      { field: "assigneeId", code: "not_found" },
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
