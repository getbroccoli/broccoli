import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordOperation } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";

const recordHistory = createRecordHistoryService();

/** A field's old and new value, by field name. */
type Edits = Record<string, readonly [oldValue: string | null, newValue: string | null]>;

/** Someone's edits of document categories, appended in the write's transaction so open tabs learn of them. */
export interface DocumentCategoryHistory {
  /** One category's edit; a field whose value stays the same is left out. */
  appendEdit: (
    ctx: SecurityContext,
    tx: Tx,
    operation: RecordOperation,
    key: string,
    edits: Edits,
  ) => Promise<void>;
  /** Each category whose position changes when `keys` becomes their order. */
  appendReorder: (
    ctx: SecurityContext,
    tx: Tx,
    categories: readonly { key: string; position: number }[],
    keys: readonly string[],
  ) => Promise<void>;
}

export function createDocumentCategoryHistory(): DocumentCategoryHistory {
  const append = (
    ctx: SecurityContext,
    tx: Tx,
    operation: RecordOperation,
    records: { key: string; edits: Edits }[],
  ) =>
    recordHistory.appendEdits(
      ctx,
      tx,
      "document_category",
      operation,
      records.map(({ key, edits }) => ({
        recordId: key,
        changes: Object.entries(edits).map(([field, [oldValue, newValue]]) => ({
          field,
          oldValue,
          newValue,
        })),
      })),
    );
  return {
    appendEdit: (ctx, tx, operation, key, edits) => append(ctx, tx, operation, [{ key, edits }]),
    appendReorder: (ctx, tx, categories, keys) =>
      append(
        ctx,
        tx,
        "UPDATED",
        categories.map(({ key, position }) => ({
          key,
          edits: { position: [String(position), String(keys.indexOf(key) + 1)] },
        })),
      ),
  };
}
