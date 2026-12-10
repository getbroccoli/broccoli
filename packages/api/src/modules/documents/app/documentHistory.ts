import type { FieldChange } from "@getbroccoli/sdk/records";

import type { Document } from "../domain";

/**
 * A personal document's history lives on its employee's record, a company document's on the
 * document's own record: both fields hold the document's id as value, readable labels carry its
 * name and its category's name.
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

export function documentMoved(
  document: Document,
  oldCategoryName: string,
  newCategoryName: string,
): FieldChange[] {
  return [
    {
      field: "documentCategory",
      oldValue: document.id,
      newValue: document.id,
      oldLabel: oldCategoryName,
      newLabel: newCategoryName,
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
