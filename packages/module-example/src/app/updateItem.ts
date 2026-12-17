import { z } from "zod";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository, ITEM_STATUSES, type Item, itemRepository } from "../db";
import {
  assetChange,
  assigneeChange,
  type ItemChange,
  lockReadableItem,
  MAX_ITEM_POINTS,
  membersChange,
  requireItemUpdateGrant,
  requireItemWrite,
  saveItemField,
} from "./itemChanges";

/** Most members one item holds: bounds one history entry and one call's values. */
const MAX_MEMBERS = 100;

/** A page save changes exactly one field of one item. */
const UPDATE_ITEM_PARAMS = z.union([
  z.strictObject({ itemId: z.uuid(), done: z.boolean() }),
  z.strictObject({
    itemId: z.uuid(),
    points: z.number().int().min(0).max(MAX_ITEM_POINTS).nullable(),
  }),
  z.strictObject({ itemId: z.uuid(), assignee: z.uuid().nullable() }),
  z.strictObject({ itemId: z.uuid(), status: z.enum(ITEM_STATUSES) }),
  z.strictObject({
    itemId: z.uuid(),
    members: z
      .array(z.uuid())
      .max(MAX_MEMBERS)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
  z.strictObject({ itemId: z.uuid(), asset: z.uuid().nullable() }),
]);

type UpdateItemParams = z.infer<typeof UPDATE_ITEM_PARAMS>;

/** The item page's saves: each changes one field of one item, as the person who changed it. */
export function updateItem(employees: Employees, records: Records) {
  return {
    "acme.example.updateItem": {
      params: UPDATE_ITEM_PARAMS,
      run: async (caller, tx, params: UpdateItemParams) => {
        const ctx = records.securityForWrite(caller, tx);
        // First, so a person who may not update items learns nothing of the item.
        requireItemUpdateGrant(ctx);
        // Before the item, as deleting an employee takes employee writes before it clears their items' assignee.
        if ("assignee" in params) await employees.trusted(tx).holdWrites();
        const item = await lockReadableItem(ctx, tx, params.itemId);
        await requireItemWrite(
          ctx,
          item,
          Object.keys(params).filter((key) => key !== "itemId"),
        );
        const change = await itemChangeOf(employees, ctx, tx, item, params);
        if (!change) return;
        await saveItemField(tx, records, ctx, {
          itemId: item.id,
          changes: change.changes,
          cause: { kind: "EDITED_DIRECTLY" },
          write: change.write,
        });
      },
    } satisfies PageActionRegistration<UpdateItemParams>,
  };
}

/** The item's change, or nothing when the sent value is already stored. */
async function itemChangeOf(
  employees: Employees,
  ctx: SecurityContext,
  tx: Tx,
  item: Item,
  params: UpdateItemParams,
): Promise<ItemChange | null> {
  if ("done" in params) return doneChange(tx, item, params.done);
  if ("points" in params) return pointsChange(tx, item, params.points);
  if ("assignee" in params) {
    const { assigneeId, change } = await assigneeChange(
      employees,
      tx,
      item.assigneeId,
      params.assignee,
      "assignee",
    );
    if (item.assigneeId === assigneeId) return null;
    return { changes: [change], write: () => itemRepository(tx).setAssignee(item.id, assigneeId) };
  }
  if ("members" in params) {
    const { memberIds, changes } = await membersChange(
      employees,
      tx,
      item.memberIds,
      params.members,
    );
    if (changes.length === 0) return null;
    return { changes, write: () => itemRepository(tx).setMembers(item.id, memberIds) };
  }
  if ("asset" in params) {
    const { assetId, change } = await assetChange(
      assetRepository(tx),
      ctx,
      item.assetId,
      params.asset,
    );
    if (item.assetId === assetId) return null;
    return { changes: [change], write: () => itemRepository(tx).setAsset(item.id, assetId) };
  }
  if (item.status === params.status) return null;
  return {
    changes: [{ field: "status", oldValue: item.status, newValue: params.status }],
    write: () => itemRepository(tx).setStatus(item.id, params.status),
  };
}

/** Ticking done saves the status done; unticking it saves active. */
function doneChange(tx: Tx, item: Item, done: boolean): ItemChange | null {
  if ((item.status === "done") === done) return null;
  return {
    changes: [
      {
        field: "done",
        oldValue: String(item.status === "done"),
        newValue: String(done),
      },
    ],
    write: () => itemRepository(tx).setStatus(item.id, done ? "done" : "active"),
  };
}

/** The item's points change, its values as text in history, or nothing when unchanged. */
function pointsChange(tx: Tx, item: Item, points: number | null): ItemChange | null {
  if (item.points === points) return null;
  return {
    changes: [
      {
        field: "points",
        oldValue: item.points === null ? null : String(item.points),
        newValue: points === null ? null : String(points),
      },
    ],
    write: () => itemRepository(tx).setPoints(item.id, points),
  };
}
