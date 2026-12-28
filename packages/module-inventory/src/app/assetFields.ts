import type { FieldDescription, FieldOptionTone } from "@getbroccoli/sdk/records";

import { ASSET_CONDITIONS, ASSET_STATUSES, type AssetStatus } from "../domain";
import { CATEGORY_RECORD_TYPE, MODEL_RECORD_TYPE } from "./names";

const STATUS_OPTIONS: Record<AssetStatus, { label: string; tone: FieldOptionTone }> = {
  IN_STOCK: { label: "In stock", tone: "NEUTRAL" },
  RESERVED: { label: "Reserved", tone: "PENDING" },
  ASSIGNED: { label: "Assigned", tone: "POSITIVE" },
  IN_REPAIR: { label: "In repair", tone: "PENDING" },
  LOST: { label: "Lost", tone: "NEGATIVE" },
  RETIRED: { label: "Retired", tone: "NEUTRAL" },
};

const CONDITION_LABELS: Record<(typeof ASSET_CONDITIONS)[number], string> = {
  NEW: "New",
  GOOD: "Good",
  WORN: "Worn",
  DAMAGED: "Damaged",
};

/** An asset's condition, as an asset and a holding name it. */
export const CONDITION_OPTIONS = ASSET_CONDITIONS.map((id) => ({
  id,
  label: CONDITION_LABELS[id],
}));

/** A condition as its label: "Worn". */
export function conditionLabel(condition: string): string {
  return CONDITION_OPTIONS.find(({ id }) => id === condition)?.label ?? condition;
}

/** A condition as a word inside a sentence: "worn". */
export function conditionWord(condition: string): string {
  return conditionLabel(condition).toLowerCase();
}

/** The field only whoever may update every asset reads. */
export const PURCHASE_PRICE = "purchasePrice";

export const ASSET_FIELDS: FieldDescription[] = [
  { name: "title", label: "Asset", kind: "text", searchable: true, sortable: true },
  {
    name: "tag",
    label: "Tag",
    kind: "text",
    maxLength: 40,
    searchable: true,
    sortable: true,
    filterable: true,
  },
  {
    name: "model",
    label: "Model",
    kind: "link",
    to: MODEL_RECORD_TYPE,
    required: true,
    filterable: true,
  },
  {
    name: "category",
    label: "Category",
    kind: "link",
    to: CATEGORY_RECORD_TYPE,
    formula: "model.category",
    filterable: true,
  },
  {
    name: "serialNumber",
    label: "Serial number",
    kind: "text",
    maxLength: 200,
    searchable: true,
  },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: ASSET_STATUSES.map((id) => ({ id, ...STATUS_OPTIONS[id] })),
    required: true,
    default: "IN_STOCK",
    filterable: true,
    groupable: true,
  },
  {
    name: "condition",
    label: "Condition",
    kind: "choice",
    options: CONDITION_OPTIONS,
    required: true,
    default: "GOOD",
    filterable: true,
    groupable: true,
  },
  { name: "holder", label: "Holder", kind: "person", filterable: true, groupable: true },
  { name: "holderSince", label: "Since", kind: "date", sortable: true },
  {
    name: "returnBy",
    label: "Return by",
    kind: "date",
    filterable: true,
    sortable: true,
    pastTone: "NEGATIVE",
  },
  { name: "reservedFor", label: "Reserved for", kind: "person", filterable: true },
  {
    name: "reservedFrom",
    label: "Reserved from",
    kind: "date",
    filterable: true,
    sortable: true,
  },
  {
    name: "leavingOn",
    label: "Leaving on",
    kind: "date",
    filterable: true,
    sortable: true,
    pastTone: "NEGATIVE",
  },
  {
    name: "supportContact",
    label: "Support contact",
    kind: "text",
    formula: "model.supportContact",
  },
  {
    name: "supportInstructions",
    label: "Support instructions",
    kind: "markdown",
    formula: "model.supportInstructions",
  },
  {
    name: "heldByYourReport",
    label: "Held by your report",
    kind: "boolean",
    filterable: true,
  },
  { name: "location", label: "Location", kind: "link", to: "location", filterable: true },
  { name: "purchaseDate", label: "Purchase date", kind: "date", filterable: true, sortable: true },
  {
    name: PURCHASE_PRICE,
    label: "Purchase price",
    kind: "money",
    currency: "company",
    min: 0,
  },
  {
    name: "warrantyUntil",
    label: "Warranty until",
    kind: "date",
    filterable: true,
    sortable: true,
  },
  { name: "notes", label: "Notes", kind: "markdown" },
];

/** The fields people edit straight on an asset; the tag goes through its own action. */
export const EDITABLE_ASSET_FIELDS = [
  "model",
  "serialNumber",
  "condition",
  "location",
  "purchaseDate",
  PURCHASE_PRICE,
  "warrantyUntil",
  "notes",
];
