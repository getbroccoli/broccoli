import { z } from "zod";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { PageActionRegistration } from "@broccoli/sdk/module";
import type { Records } from "@broccoli/sdk/records";

import { ITEM_STATUSES, type Item, itemRepository } from "../db";
import { type ItemChange, assigneeChange, ITEM, lockItem, saveItemField } from "./itemChanges";

/** A page save changes exactly one field of one item. */
const UPDATE_ITEM_PARAMS = z.union([
  z.strictObject({ itemId: z.uuid(), done: z.boolean() }),
  z.strictObject({ itemId: z.uuid(), points: z.number().int().min(0).max(1000).nullable() }),
  z.strictObject({ itemId: z.uuid(), assignee: z.uuid().nullable() }),
  z.strictObject({ itemId: z.uuid(), status: z.enum(ITEM_STATUSES) }),
]);

type UpdateItemParams = z.infer<typeof UPDATE_ITEM_PARAMS>;

type UpdateItemField = "done" | "points" | "assignee" | "status";

/** The item page's saves: each changes one field of one item, as the person who changed it. */
export function updateItem(employees: Employees, records: Records) {
  return {
    "acme.example.updateItem": {
      params: UPDATE_ITEM_PARAMS,
      run: async (ctx, tx, params: UpdateItemParams) => {
        // Before the item, as deleting an employee takes employee writes before it clears their items' assignee.
        if ("assignee" in params) await employees.trusted(tx).holdWrites();
        const scope = await ctx.recordScope(ITEM, "read");
        const item = await lockItem(tx, params.itemId, scope);
        await ctx.requireWrite(ITEM, [item.assigneeId ?? "public"], [fieldOf(params)]);
        const change = await changeOf(employees, tx, item, params);
        if (!change) return;
        await saveItemField(tx, records, ctx, {
          itemId: item.id,
          change: change.change,
          cause: { kind: "EDITED_DIRECTLY" },
          write: change.write,
        });
      },
    } satisfies PageActionRegistration<UpdateItemParams>,
  };
}

/** The one field the call sends. */
function fieldOf(params: UpdateItemParams): UpdateItemField {
  if ("done" in params) return "done";
  if ("points" in params) return "points";
  if ("assignee" in params) return "assignee";
  return "status";
}

/** The item's change, or nothing when the sent value is already stored. */
async function changeOf(
  employees: Employees,
  tx: Tx,
  item: Item,
  params: UpdateItemParams,
): Promise<ItemChange | null> {
  if ("done" in params) return doneChange(tx, item, params.done);
  if ("points" in params) {
    if (item.points === params.points) return null;
    return {
      change: { field: "points", oldValue: item.points, newValue: params.points },
      write: () => itemRepository(tx).setPoints(item.id, params.points),
    };
  }
  if ("assignee" in params) {
    const { assigneeId, change } = await assigneeChange(
      employees,
      tx,
      item.assigneeId,
      params.assignee,
      "assignee",
    );
    if (item.assigneeId === assigneeId) return null;
    return { change, write: () => itemRepository(tx).setAssignee(item.id, assigneeId) };
  }
  if (item.status === params.status) return null;
  return {
    change: { field: "status", oldValue: item.status, newValue: params.status },
    write: () => itemRepository(tx).setStatus(item.id, params.status),
  };
}

/** Ticking done saves the status done; unticking it saves active. */
function doneChange(tx: Tx, item: Item, done: boolean): ItemChange | null {
  if ((item.status === "done") === done) return null;
  return {
    change: { field: "done", oldValue: item.status === "done", newValue: done },
    write: () => itemRepository(tx).setStatus(item.id, done ? "done" : "active"),
  };
}
