import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  type PortRecord,
  recordStorage,
  type RecordTypeRegistration,
  storedRecordType,
} from "@getbroccoli/sdk/records";

import { inventoryHoldings } from "../db";
import { readsEveryAsset } from "./access";
import { CONDITION_OPTIONS, conditionLabel } from "./assetFields";
import { shortDay } from "./holdingRules";
import { ASSET_RECORD_TYPE, HOLDING } from "./names";

const OUTCOME_OPTIONS = [
  { id: "RETURNED", label: "Returned", tone: "NEUTRAL" },
  { id: "LOST", label: "Lost", tone: "NEGATIVE" },
] as const;

const HOLDING_FIELDS: FieldDescription[] = [
  { name: "title", label: "Holding", kind: "text" },
  { name: "asset", label: "Asset", kind: "link", to: ASSET_RECORD_TYPE, filterable: true },
  { name: "holder", label: "Holder", kind: "person", filterable: true },
  { name: "from", label: "From", kind: "date", sortable: true },
  { name: "until", label: "Until", kind: "date", sortable: true },
  { name: "handedOutAt", label: "Handed out", kind: "datetime", sortable: true },
  { name: "returnBy", label: "Return by", kind: "date", pastTone: "NEGATIVE" },
  { name: "conditionOut", label: "Condition", kind: "choice", options: CONDITION_OPTIONS },
  { name: "conditionIn", label: "Condition back", kind: "choice", options: CONDITION_OPTIONS },
  { name: "outcome", label: "Outcome", kind: "choice", options: OUTCOME_OPTIONS },
  { name: "location", label: "Kept at", kind: "link", to: "location" },
  { name: "notes", label: "Notes", kind: "text" },
  // Read-only, as the Holders table shows them: "Now" while held, "Good → Worn", a Returned badge.
  { name: "heldUntil", label: "Until", kind: "text" },
  { name: "conditionChange", label: "Condition", kind: "text" },
  { name: "returned", label: "Returned", kind: "choice", options: OUTCOME_OPTIONS },
];

/**
 * Who held an asset and when, and how it came back; only handing out and taking back write it. Its
 * notes, like the asset's, reach only whoever reads every asset.
 */
export function holdingRecordType(orm: Orm): RecordTypeRegistration {
  const holdings = storedRecordType(orm, {
    storage: recordStorage({
      table: inventoryHoldings,
      id: inventoryHoldings.id,
      columns: {
        title: inventoryHoldings.title,
        asset: inventoryHoldings.assetId,
        holder: inventoryHoldings.employeeId,
        from: inventoryHoldings.from,
        until: inventoryHoldings.until,
        handedOutAt: inventoryHoldings.createdAt,
        returnBy: inventoryHoldings.returnBy,
        conditionOut: inventoryHoldings.conditionOut,
        conditionIn: inventoryHoldings.conditionIn,
        outcome: inventoryHoldings.outcome,
        location: inventoryHoldings.locationId,
        notes: inventoryHoldings.notes,
      },
    }),
    permissions: { object: HOLDING, editableFields: [] },
    port: { label: "Holding", labelPlural: "Holdings", title: "title", fields: HOLDING_FIELDS },
    subject: inventoryHoldings.employeeId,
    count: true,
    complete: async (records, ctx) => {
      const shown = records.map(shownHolding);
      return !ctx || (await readsEveryAsset(ctx)) ? shown : shown.map(withoutNotes);
    },
  });
  return {
    ...holdings,
    hiddenFields: async (ctx, ids) =>
      new Map((await readsEveryAsset(ctx)) ? [] : ids.map((id) => [id, new Set(["notes"])])),
  };
}

/** "Now" while held, "Good → Worn", and the outcome the Holders table shows as Returned. */
function shownHolding(record: PortRecord): PortRecord {
  const { until, conditionOut, conditionIn, outcome } = record.values;
  return {
    ...record,
    values: {
      ...record.values,
      heldUntil: typeof until === "string" && until ? shortDay(until) : "Now",
      conditionChange: conditionChange(
        [conditionOut, conditionIn].slice(0, outcome === "RETURNED" ? 2 : 1),
      ),
      returned: outcome ?? null,
    },
  };
}

/** The conditions a holding began and ended with, such as "Good → Worn"; null when nobody recorded any. */
function conditionChange(conditions: readonly unknown[]): string | null {
  if (!conditions.some(Boolean)) return null;
  return conditions
    .map((condition) =>
      typeof condition === "string" ? conditionLabel(condition) : "Not recorded",
    )
    .join(" → ");
}

function withoutNotes(record: PortRecord): PortRecord {
  const values = { ...record.values };
  delete values.notes;
  return { ...record, values };
}
