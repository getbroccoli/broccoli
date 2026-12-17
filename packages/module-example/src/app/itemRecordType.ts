import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { moneyJson } from "@getbroccoli/sdk/money";
import {
  countRecords,
  countRecordGroups,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";

import { exampleItems, type Item, ITEM_STATUSES, itemRepository } from "../db";

/** Items' permission object; an item's subject is its assignee. */
const ITEM = "acme.example.item";

/** The record type the example module registers its items under. */
export const ITEM_RECORD_TYPE = "acme.example.Item";

export function itemRecordType(orm: Orm): RecordTypeRegistration {
  const items = itemRepository(orm);
  const storage = recordStorage({
    table: exampleItems,
    id: exampleItems.id,
    columns: {
      reference: exampleItems.reference,
      asset: exampleItems.assetId,
      assignee: exampleItems.assigneeId,
      coordinator: exampleItems.coordinatorId,
      date: exampleItems.date,
      status: exampleItems.status,
      notes: exampleItems.notes,
      points: exampleItems.points,
    },
    money: { cost: { minor: exampleItems.costMinor, currency: exampleItems.costCurrency } },
  });
  const listSource: RecordListSource<typeof exampleItems> = {
    db: orm,
    storage,
    title: exampleItems.reference,
    titleField: "reference",
    scope: { object: ITEM, subject: exampleItems.assigneeId },
    fields: ITEM_FIELDS,
    toRecord: itemRecord,
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await items.findByIds(ids)).map((item) => [item.id, itemRecord(item)])),
    subjectsOf: async (ids) =>
      new Map(
        (await items.findByIds(ids)).map(({ id, assigneeId }) => [id, assigneeId ?? "public"]),
      ),
    permissions: { object: ITEM, editableFields: ["assignee", "notes", "asset", "cost"] },
    fieldSaved: (_ctx, tx, { recordId, field }) => {
      tx.publish("acme.example.item_updated", { itemId: recordId, fields: [field] });
      return Promise.resolve();
    },
    attachments: true,
    labels: true,
    port: {
      label: "Item",
      labelPlural: "Items",
      title: "reference",
      fields: ITEM_FIELDS,
      storage,
      list: (ctx, args) => listRecords<typeof exampleItems>(ctx, args, listSource),
      groups: (ctx, args) => countRecordGroups<typeof exampleItems>(ctx, args, listSource),
      count: (ctx, args) => countRecords<typeof exampleItems>(ctx, args, listSource),
      read: async (ctx, ids) => {
        const found = await items.findByIds(ids, await ctx.recordScope(ITEM, "read"));
        return new Map(found.map((item) => [item.id, itemRecord(item)]));
      },
    },
    processes: {
      readSubjects: async (tx, ids) =>
        new Map(
          (await itemRepository(tx).findByIds(itemIds(ids))).map(({ id, assigneeId }) => [
            id,
            assigneeId,
          ]),
        ),
      employeeFields: ["assignee", "coordinator"],
      readEmployees: async (tx, id) => {
        const [item] = await itemRepository(tx).findByIds(itemIds([id]));
        return item ? { assignee: item.assigneeId, coordinator: item.coordinatorId } : null;
      },
    },
  };
}

const STATUS_LABELS: Record<(typeof ITEM_STATUSES)[number], string> = {
  planned: "Planned",
  active: "Active",
  done: "Done",
};

const STATUS_OPTIONS = ITEM_STATUSES.map((id) => ({ id, label: STATUS_LABELS[id] }));

const ITEM_FIELDS: FieldDescription[] = [
  { name: "reference", label: "Reference", kind: "text", filterable: true },
  { name: "asset", label: "Asset", kind: "link", to: "acme.example.Asset", filterable: true },
  { name: "assignee", label: "Assignee", kind: "person", filterable: true, groupable: true },
  { name: "coordinator", label: "Coordinator", kind: "person", filterable: true },
  { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: STATUS_OPTIONS,
    required: true,
    filterable: true,
    groupable: true,
  },
  { name: "notes", label: "Notes", kind: "markdown", searchable: true },
  { name: "points", label: "Points", kind: "number", filterable: true },
  {
    name: "cost",
    label: "Cost",
    kind: "money",
    currency: "company",
    filterable: true,
    sortable: true,
  },
  { name: "done", label: "Done", kind: "boolean" },
  { name: "members", label: "Members", kind: "people" },
];

function itemRecord(item: Item): PortRecord {
  return {
    id: item.id,
    title: item.reference,
    values: {
      reference: item.reference,
      asset: item.assetId,
      assignee: item.assigneeId,
      coordinator: item.coordinatorId,
      date: item.date,
      status: item.status,
      notes: item.notes,
      points: item.points,
      cost:
        item.costMinor === null
          ? null
          : moneyJson({ minor: item.costMinor, currency: item.costCurrency! }),
      done: item.status === "done",
      members: item.memberIds,
    },
  };
}

function itemIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
