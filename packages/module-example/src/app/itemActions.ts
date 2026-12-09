import { z } from "zod";
import { invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { ProcessActionRegistrations } from "@getbroccoli/sdk/processes";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { itemRepository } from "../db";
import { assigneeChange, ITEM, lockItem, saveItemField } from "./itemChanges";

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
          "assigneeId",
        );
        if (item.assigneeId === assigneeId) return;
        await saveItemField(tx, records, author, {
          itemId: item.id,
          cause,
          changes: [change],
          write: () => itemRepository(tx).setAssignee(item.id, assigneeId),
        });
      },
    },
    "acme.example.setItemNotes": {
      params: z.object({ itemId: z.string(), notes: z.string().nullable() }),
      authorize: mayUpdate,
      run: async (_, tx, { params, author }) => {
        // First, so a person who may not update items learns nothing of the item.
        mayUpdate(author);
        const item = await lockItem(tx, params.itemId);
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
