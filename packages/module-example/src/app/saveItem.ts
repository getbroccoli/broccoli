import { z } from "zod";
import { type ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { FieldChange, Records } from "@getbroccoli/sdk/records";
import { recordPropertyReach } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { exampleItems, ITEM_STATUSES, type Item, itemRepository } from "../db";
import {
  lockReadableItem,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_POINTS,
  requireItemUpdateGrant,
  requireItemWrite,
  saveItemField,
} from "./itemChanges";
import { ITEM, itemProperty } from "./itemRecordType";

/** The fields the edit page saves, in the order the form lists them. */
const SAVED_FIELDS = ["reference", "status", "points", "notes"] as const;

type SavedField = (typeof SAVED_FIELDS)[number];

type ItemEdits = Pick<Item, SavedField>;

const SAVE_ITEM_PARAMS = z.strictObject({
  itemId: z.uuid(),
  reference: z.string().trim().min(1).max(40),
  status: z.enum(ITEM_STATUSES),
  points: z.number().int().min(0).max(MAX_ITEM_POINTS).nullable(),
  notes: z.string().max(MAX_ITEM_NOTES_LENGTH).nullable(),
});

type SaveItemParams = z.infer<typeof SAVE_ITEM_PARAMS>;

/** The edit page's Save: writes every changed field of one item as one history entry, as the person who pressed Save. */
export function saveItem(records: Records, logger?: Logger) {
  return {
    "acme.example.saveItem": {
      params: SAVE_ITEM_PARAMS,
      run: async (caller, tx, params: SaveItemParams) => {
        const ctx = records.securityForWrite(caller, tx);
        // First, so a person who may not update items learns nothing of the item.
        requireItemUpdateGrant(ctx);
        const item = await lockReadableItem(ctx, tx, params.itemId);
        const edits = editsOf(params);
        const changes = changesOf(item, edits);
        await requireItemWrite(
          ctx,
          item,
          changes.map(({ field }) => field),
        );
        if (edits.reference !== item.reference) {
          const taken = await takenReferences(ctx, tx, [edits.reference]);
          if (taken.has(edits.reference)) throw referenceTaken();
        }
        if (changes.length === 0) return { reference: item.reference };
        await saveItemField(tx, records, ctx, {
          itemId: item.id,
          changes,
          cause: { kind: "EDITED_DIRECTLY" },
          write: () => itemRepository(tx).saveEdits(item.id, edits),
        });
        logger?.info({ itemId: item.id }, "Saved an item from its edit page");
        return { reference: edits.reference };
      },
    } satisfies PageActionRegistration<SaveItemParams>,
  };
}

/** The params as the item stores them; empty or blank notes keep no text. */
function editsOf({ reference, status, points, notes }: SaveItemParams): ItemEdits {
  return { reference, status, points, notes: notes?.trim() ? notes : null };
}

/** Which of these references an item the caller can read already holds. */
export async function takenReferences(
  ctx: SecurityContext,
  db: Orm | Tx,
  references: readonly string[],
): Promise<Set<string>> {
  // shortcut: two edits at once can use the same reference; enforce it in storage if it becomes a key.
  const property = itemProperty(db);
  const reach = await recordPropertyReach(ctx, property, ITEM, "read");
  const holders = await itemRepository(db).findByReferences(
    references,
    reach.condition(property.expression, exampleItems.assigneeId),
  );
  return new Set(holders.map(({ reference }) => reference));
}

/** The refusal of a reference another item holds. */
export function referenceTaken(): ApplicationError {
  return invalidInput([
    { field: "reference", code: "taken", message: "Another item has this reference." },
  ]);
}

/** Each saved field whose stored text differs, with its before and after as history keeps them. */
function changesOf(item: Item, edits: ItemEdits): FieldChange[] {
  return SAVED_FIELDS.flatMap((field) => {
    const before = textOf(item[field]);
    const after = textOf(edits[field]);
    return before === after ? [] : [{ field, oldValue: before, newValue: after }];
  });
}

/** A stored field as history shows it: a number as text, and nothing as null. */
function textOf(value: string | number | null): string | null {
  return value === null ? null : String(value);
}
