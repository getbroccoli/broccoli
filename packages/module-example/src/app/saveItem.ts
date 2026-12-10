import { z } from "zod";
import { invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { FieldChange, Records } from "@getbroccoli/sdk/records";

import { ITEM_STATUSES, type Item, itemRepository } from "../db";
import {
  ITEM,
  lockItem,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_POINTS,
  saveItemField,
} from "./itemChanges";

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
      run: async (ctx, tx, params: SaveItemParams) => {
        // First, so a person who may not update items learns nothing of the item.
        ctx.requireEveryRecord(ITEM, "update");
        const scope = await ctx.recordScope(ITEM, "read");
        const item = await lockItem(tx, params.itemId, scope);
        const edits = editsOf(params);
        if (edits.reference !== item.reference)
          await requireFreeReference(tx, item.id, edits.reference);
        const changes = changesOf(item, edits);
        if (changes.length === 0) return { reference: item.reference };
        await ctx.requireWrite(
          ITEM,
          [item.assigneeId ?? "public"],
          changes.map(({ field }) => field),
        );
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

/** Refuses a reference another item holds. */
async function requireFreeReference(tx: Tx, itemId: string, reference: string): Promise<void> {
  // shortcut: two saves at once can both take a reference; add a unique index when references must be unique.
  const holders = await itemRepository(tx).findByReference(reference);
  if (holders.some((holder) => holder.id !== itemId)) {
    throw invalidInput([
      { field: "reference", code: "taken", message: "Another item has this reference." },
    ]);
  }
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
