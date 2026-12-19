import { parseUuid } from "@getbroccoli/sdk";
import { and, anyOf, type Orm } from "@getbroccoli/sdk/db";
import {
  countRecords,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { formatShortDay, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { inRecordScope } from "@getbroccoli/sdk/security";

import { type Holding, inventoryHoldings } from "../db";
import { CONDITION_OPTIONS, conditionLabel } from "./assetFields";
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
  { name: "returnBy", label: "Return by", kind: "date", pastTone: "NEGATIVE" },
  {
    name: "conditionOut",
    label: "Condition",
    kind: "choice",
    options: CONDITION_OPTIONS,
    required: true,
    default: "GOOD",
  },
  { name: "conditionIn", label: "Condition back", kind: "choice", options: CONDITION_OPTIONS },
  { name: "outcome", label: "Outcome", kind: "choice", options: OUTCOME_OPTIONS },
  { name: "location", label: "Kept at", kind: "link", to: "location" },
  { name: "notes", label: "Notes", kind: "text" },
  // Read-only, as the Holders table shows them: "Now" while held, "Good → Worn", a Returned badge.
  { name: "heldUntil", label: "Until", kind: "text" },
  { name: "conditionChange", label: "Condition", kind: "text" },
  { name: "returned", label: "Returned", kind: "choice", options: OUTCOME_OPTIONS },
];

/** Who held an asset and when, and how it came back; only handing out and taking back write it. */
export function holdingRecordType(orm: Orm): RecordTypeRegistration {
  const storage = recordStorage({
    table: inventoryHoldings,
    id: inventoryHoldings.id,
    columns: {
      title: inventoryHoldings.title,
      asset: inventoryHoldings.assetId,
      holder: inventoryHoldings.employeeId,
      from: inventoryHoldings.from,
      until: inventoryHoldings.until,
      returnBy: inventoryHoldings.returnBy,
      conditionOut: inventoryHoldings.conditionOut,
      conditionIn: inventoryHoldings.conditionIn,
      outcome: inventoryHoldings.outcome,
      location: inventoryHoldings.locationId,
      notes: inventoryHoldings.notes,
    },
  });
  const source: RecordListSource<typeof inventoryHoldings> = {
    db: orm,
    storage,
    title: inventoryHoldings.title,
    titleField: "title",
    scope: { object: HOLDING, subject: inventoryHoldings.employeeId },
    fields: HOLDING_FIELDS,
    toRecord: holdingRecord,
  };
  const find = (ids: readonly string[], readable?: ReturnType<typeof inRecordScope>) =>
    orm
      .select()
      .from(inventoryHoldings)
      .where(
        and(
          anyOf(
            inventoryHoldings.id,
            ids.flatMap((id) => parseUuid(id) ?? []),
          ),
          readable,
        ),
      );
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await find(ids)).map((holding) => [holding.id, holdingRecord(holding)])),
    subjectsOf: async (ids) =>
      new Map((await find(ids)).map(({ id, employeeId }) => [id, employeeId])),
    permissions: { object: HOLDING, editableFields: [] },
    port: {
      label: "Holding",
      labelPlural: "Holdings",
      title: "title",
      fields: HOLDING_FIELDS,
      storage,
      list: (ctx, args) => listRecords<typeof inventoryHoldings>(ctx, args, source),
      count: (ctx, args) => countRecords<typeof inventoryHoldings>(ctx, args, source),
      read: async (ctx, ids) => {
        const scope = await ctx.recordScope(HOLDING, "read");
        if (scope === "none") return new Map();
        const found = await find(ids, inRecordScope(scope, inventoryHoldings.employeeId));
        return new Map(found.map((holding) => [holding.id, holdingRecord(holding)]));
      },
    },
  };
}

function holdingRecord(holding: Holding): PortRecord {
  return {
    id: holding.id,
    title: holding.title,
    values: {
      title: holding.title,
      asset: holding.assetId,
      holder: holding.employeeId,
      from: holding.from,
      until: holding.until,
      returnBy: holding.returnBy,
      conditionOut: holding.conditionOut,
      conditionIn: holding.conditionIn,
      outcome: holding.outcome,
      location: holding.locationId,
      notes: holding.notes,
      heldUntil: holding.until ? formatShortDay(parseCalendarDate(holding.until)!) : "Now",
      conditionChange: [holding.conditionOut, holding.conditionIn]
        .flatMap((condition) => (condition ? [conditionLabel(condition)] : []))
        .join(" → "),
      returned: holding.outcome,
    },
  };
}
