import { z } from "zod";
import { ApplicationError, invalidInput, parseUuid, type Logger } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { ProcessActionRegistrations } from "@broccoli/sdk/processes";
import type { FieldChange, Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { itemRepository } from "../db";

/** Items' permission object and record type. */
const ITEM = "acme.example.item";
const ITEM_RECORD = "acme.example.Item";

/** Most characters notes hold, as the page catalog's `MAX_MARKDOWN_LENGTH` caps a Markdown field. */
const MAX_NOTES_LENGTH = 20_000;

export function itemActions(
  employees: Employees,
  records: Records,
  logger?: Logger,
): ProcessActionRegistrations {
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
        const item = await lockItem(tx, params.itemId);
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
    "acme.example.setItemNotes": {
      params: z.object({ itemId: z.string(), notes: z.string().nullable() }),
      authorize: mayUpdate,
      run: async (_, tx, { params, author }) => {
        // The coarse check above runs first, so a person who may not write the notes learns nothing
        // of the item; the subject is the item's assignee, which a self grant reaches.
        const item = await lockItem(tx, params.itemId);
        await author.requireWrite(ITEM, [item.assigneeId ?? "public"], ["notes"]);
        if (params.notes !== null && params.notes.length > MAX_NOTES_LENGTH) {
          throw invalidInput([{ field: "notes", code: "too_long" }]);
        }
        // Empty or blank notes keep no text; anything else is stored exactly as sent.
        const notes = params.notes?.trim() ? params.notes : null;
        await itemRepository(tx).setNotes(item.id, notes);
        logger?.info({ itemId: item.id, notesLength: notes?.length ?? 0 }, "Saved an item's notes");
      },
    },
  };
}

/**
 * The item `itemId`, locked for update; not found when the id is malformed or names no item.
 */
async function lockItem(tx: Tx, itemId: string) {
  const id = parseUuid(itemId);
  const [item] = id ? await itemRepository(tx).lockByIds([id]) : [];
  if (!item) throw new ApplicationError("NOT_FOUND", "There is no such item.");
  return item;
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
