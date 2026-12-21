import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { createRecordHistoryService } from "../../../core/records";

import { documentFolderRepository, documentRepository } from "../db";
import type { Document } from "../domain";

const history = createRecordHistoryService();

/**
 * An employee document's history lives on its employee's record, a company document's on its own:
 * both fields hold the document's id as value, readable labels carry its name and its category's.
 */
export function documentAdded(document: Document, categoryName: string): FieldChange[] {
  return [
    {
      field: "document",
      oldValue: null,
      oldLabel: null,
      newValue: document.id,
      newLabel: document.name,
    },
    {
      field: "documentCategory",
      oldValue: null,
      oldLabel: null,
      newValue: document.id,
      newLabel: categoryName,
    },
  ];
}

export function documentRenamed(document: Document, newName: string): FieldChange[] {
  return [
    {
      field: "document",
      oldValue: document.id,
      newValue: document.id,
      oldLabel: document.name,
      newLabel: newName,
    },
  ];
}

/**
 * A move's lines: its category when that changed, its folder (null at the top level) when that did.
 * A move to another category leaves the old folder's name out: its new readers may not see it.
 */
export function documentMoved(
  document: Document,
  category: { from: string; to: string } | null,
  folder: { from: string | null; to: string | null } | null,
): FieldChange[] {
  const line = (field: string, from: string | null, to: string | null): FieldChange => ({
    field,
    oldValue: document.id,
    newValue: document.id,
    oldLabel: from,
    newLabel: to,
  });
  const folderFrom = category ? null : (folder?.from ?? null);
  return [
    ...(category ? [line("documentCategory", category.from, category.to)] : []),
    ...(folder && (folderFrom ?? folder.to) !== null
      ? [line("documentFolder", folderFrom, folder.to)]
      : []),
  ];
}

export function documentDeleted(document: Document, categoryName: string): FieldChange[] {
  return [
    {
      field: "document",
      oldValue: document.id,
      oldLabel: document.name,
      newValue: null,
      newLabel: null,
    },
    {
      field: "documentCategory",
      oldValue: document.id,
      oldLabel: categoryName,
      newValue: null,
      newLabel: null,
    },
  ];
}

/** Appends the change to its history: a company document's lines sit on its own record. */
export async function appendDocumentChange(
  ctx: SecurityContext,
  tx: Tx,
  document: Pick<Document, "id" | "employeeId">,
  changes: FieldChange[],
): Promise<void> {
  const line = { operation: "UPDATED" as const, cause: { kind: "EDITED_DIRECTLY" as const } };
  await history.append(
    ctx,
    tx,
    document.employeeId !== null
      ? { ...line, recordType: "employee", records: [{ recordId: document.employeeId, changes }] }
      : { ...line, recordType: "document", records: [{ recordId: document.id, changes }] },
  );
}

/** A folder's name for a history label; null for a category's top level or a folder that is gone. */
export async function folderName(orm: Orm, id: string | null): Promise<string | null> {
  return id === null ? null : ((await documentFolderRepository(orm).findById(id))?.name ?? null);
}

/** A category's name for a history label; its key when it is gone. */
export async function categoryName(orm: Orm, key: string): Promise<string> {
  return (await documentRepository(orm).findCategory(key))?.name ?? key;
}
