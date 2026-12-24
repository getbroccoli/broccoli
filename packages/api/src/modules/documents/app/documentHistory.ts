import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { createRecordHistoryService } from "../../../core/records";

import { documentFolderRepository, documentCategoryRepository } from "../db";
import type { Document, EmployeeDocumentVisibility } from "../domain";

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
  if (newName === document.name) return [];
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

/** Says which document a line is about when the line changes something other than its name. */
function documentNamed(document: Document): FieldChange {
  return {
    field: "document",
    oldValue: document.id,
    newValue: document.id,
    oldLabel: document.name,
    newLabel: document.name,
  };
}

/** A move's changes: its category when that changed, its place in the category when that did; none without either. */
export function documentMoved(
  document: Document,
  category: { from: string; to: string } | null,
  folder: { from: string; to: string } | null,
): FieldChange[] {
  const line = (field: string, from: string | null, to: string | null): FieldChange => ({
    field,
    oldValue: document.id,
    newValue: document.id,
    oldLabel: from,
    newLabel: to,
  });
  if (!category && !folder) return [];
  return [
    documentNamed(document),
    ...(category ? [line("documentCategory", category.from, category.to)] : []),
    ...(folder ? [line("documentFolder", folder.from, folder.to)] : []),
  ];
}

/** The labels hold the visibilities' own values, which the app words; null followed the permission profiles. */
export function documentVisibilityChanged(
  document: Document,
  visibility: EmployeeDocumentVisibility,
): FieldChange[] {
  return [
    documentNamed(document),
    {
      field: "documentVisibility",
      oldValue: document.id,
      newValue: document.id,
      oldLabel: document.visibility,
      newLabel: visibility,
    },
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

/** Appends the change to its history, nothing without one: a company document's lines sit on its own record. */
export async function appendDocumentChange(
  ctx: SecurityContext,
  tx: Tx,
  document: Pick<Document, "id" | "employeeId">,
  changes: FieldChange[],
): Promise<void> {
  if (changes.length === 0) return;
  const line = { operation: "UPDATED" as const, cause: { kind: "EDITED_DIRECTLY" as const } };
  await history.append(
    ctx,
    tx,
    document.employeeId !== null
      ? { ...line, recordType: "employee", records: [{ recordId: document.employeeId, changes }] }
      : { ...line, recordType: "document", records: [{ recordId: document.id, changes }] },
  );
}

/**
 * A folder's path in its category, such as "2026 › Q1", for a history label; null for the top level
 * or a folder that is gone. A sensitive category's folder goes by its own name: once the document
 * leaves the category, more people read the line.
 */
export async function folderLabel(
  orm: Orm,
  id: string | null,
  category: { sensitive: boolean },
): Promise<string | null> {
  const folder = id === null ? null : await documentFolderRepository(orm).findById(id);
  if (!folder) return null;
  const parent = category.sensitive ? null : await folderLabel(orm, folder.parentId, category);
  return parent === null ? folder.name : `${parent} › ${folder.name}`;
}

/** A category's name for a history label; its key when it is gone. */
export async function categoryName(orm: Orm, key: string): Promise<string> {
  return (await documentCategoryRepository(orm).findCategory(key))?.name ?? key;
}
