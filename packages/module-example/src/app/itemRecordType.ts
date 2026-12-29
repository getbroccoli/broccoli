import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import { eq, sql } from "@getbroccoli/sdk/db";
import { moneyJson } from "@getbroccoli/sdk/money";
import {
  countRecords,
  countRecordGroups,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  type RecordProperty,
  recordPropertyReach,
  recordStorage,
  type RecordTypeRegistration,
  recordValueOf,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { exampleAssets, exampleItems, type Item, ITEM_STATUSES, itemRepository } from "../db";

/** Items' permission object; an item's subject is its assignee. */
export const ITEM = "acme.example.item";

/** The record type the example module registers its items under. */
export const ITEM_RECORD_TYPE = "acme.example.Item";

/** Most points one item holds, so a typo never stores a larger number. */
export const MAX_ITEM_POINTS = 1000;

/** Whether an item is shared: an unshared one is sensitive, a shared one ordinary. */
export const ITEM_SHARED_VALUES = [
  { value: "false", label: "Unshared", sensitive: true },
  { value: "true", label: "Shared", sensitive: false },
] as const;

/** A private item without an assignee can be reached only by the workspace owner and system. */
function itemSubject({ assigneeId, shared }: Pick<Item, "assigneeId" | "shared">): string | null {
  return assigneeId ?? (shared === "false" ? null : "public");
}

/** Whether the item is shared, with the same treatment of an unassigned private item as SQL. */
export function itemRecordValue(item: Pick<Item, "assigneeId" | "shared">) {
  return recordValueOf(
    { name: "shared" },
    ITEM_SHARED_VALUES,
    itemSubject(item) === null ? null : item.shared,
  );
}

/** The shared property of items, reading each existing item's current value. */
export function itemProperty(orm: Orm | Tx): RecordProperty {
  const items = itemRepository(orm);
  return {
    name: "shared",
    values: ITEM_SHARED_VALUES,
    readRecords: async (ids, tx) =>
      new Map(
        (await (tx ? itemRepository(tx).lockByIds(ids) : items.findByIds(ids))).map((item) => [
          item.id,
          { subject: itemSubject(item), value: item.shared, record: itemRecord(item) },
        ]),
      ),
    expression: sql`case when ${exampleItems.assigneeId} is null and ${exampleItems.shared} = 'false' then null else ${exampleItems.shared} end`,
  };
}

export function itemRecordType(orm: Orm): RecordTypeRegistration {
  const items = itemRepository(orm);
  const property = itemProperty(orm);
  const storage = itemStorage(orm);
  const listSource: RecordListSource<typeof exampleItems> = {
    db: orm,
    storage,
    title: exampleItems.reference,
    titleField: "reference",
    scope: { object: ITEM, subject: exampleItems.assigneeId },
    property,
    fields: ITEM_FIELDS,
    toRecord: itemRecord,
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await items.findByIds(ids)).map((item) => [item.id, itemRecord(item)])),
    subjectsOf: async (ids, tx) =>
      new Map(
        (await itemRepository(tx ?? orm).findByIds(ids)).map(({ id, assigneeId }) => [
          id,
          assigneeId ?? "public",
        ]),
      ),
    permissions: {
      object: ITEM,
      editableFields: ["assignee", "notes", "asset", "location", "cost"],
    },
    property,
    fieldSaved: (_ctx, tx, { recordId, field }) => {
      tx.publish("acme.example.item_updated", { itemId: recordId, fields: [field] });
      return Promise.resolve();
    },
    attachments: true,
    labels: true,
    colour: true,
    port: {
      label: "Item",
      labelPlural: "Items",
      title: "reference",
      fields: ITEM_FIELDS,
      storage,
      list: (ctx, args) => listRecords<typeof exampleItems>(ctx, args, listSource),
      groups: (ctx, args) => countRecordGroups<typeof exampleItems>(ctx, args, listSource),
      count: (ctx, args) => countRecords<typeof exampleItems>(ctx, args, listSource),
      read: async (ctx, ids) =>
        new Map(
          (await readableItems(ctx, items, property, ids)).map((item) => [
            item.id,
            itemRecord(item),
          ]),
        ),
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

/** Where an item's fields are stored, for lists to filter and sort. */
function itemStorage(orm: Orm) {
  return recordStorage({
    table: exampleItems,
    id: exampleItems.id,
    columns: {
      reference: exampleItems.reference,
      asset: exampleItems.assetId,
      location: exampleItems.locationId,
      assignee: exampleItems.assigneeId,
      coordinator: exampleItems.coordinatorId,
      date: exampleItems.date,
      status: exampleItems.status,
      notes: exampleItems.notes,
      points: exampleItems.points,
      shared: exampleItems.shared,
    },
    money: { cost: { minor: exampleItems.costMinor, currency: exampleItems.costCurrency } },
    // shortcut: an item reader without the asset grant can probe asset names through this filter;
    // fine for demo assets, grant asset reads to every item reader before copying it.
    expressions: {
      assetName: sql`(${orm
        .select({ name: exampleAssets.name })
        .from(exampleAssets)
        .where(eq(exampleAssets.id, exampleItems.assetId))})`,
    },
  });
}

/** The existing items among these ids whose shared value and assignee the caller may read. */
async function readableItems(
  ctx: SecurityContext,
  items: ReturnType<typeof itemRepository>,
  property: RecordProperty,
  ids: readonly string[],
): Promise<Item[]> {
  const reach = await recordPropertyReach(ctx, property, ITEM, "read");
  return items.findByIds(ids, reach.condition(property.expression, exampleItems.assigneeId));
}

const STATUS_LABELS: Record<(typeof ITEM_STATUSES)[number], string> = {
  planned: "Planned",
  active: "Active",
  done: "Done",
};

const STATUS_ICONS: Record<(typeof ITEM_STATUSES)[number], string> = {
  planned: "Clock",
  active: "Play",
  done: "Check",
};

const STATUS_OPTIONS = ITEM_STATUSES.map((id) => ({
  id,
  label: STATUS_LABELS[id],
  icon: STATUS_ICONS[id],
}));

export const ITEM_FIELDS: FieldDescription[] = [
  {
    name: "reference",
    label: "Reference",
    kind: "text",
    required: true,
    maxLength: 40,
    filterable: true,
  },
  { name: "asset", label: "Asset", kind: "link", to: "acme.example.Asset", filterable: true },
  {
    name: "assetName",
    label: "Asset name",
    kind: "text",
    formula: "asset.name",
    filterable: true,
  },
  { name: "location", label: "Location", kind: "link", to: "location", filterable: true },
  { name: "assignee", label: "Assignee", kind: "person", filterable: true, groupable: true },
  { name: "coordinator", label: "Coordinator", kind: "person", filterable: true },
  {
    name: "date",
    label: "Date",
    kind: "date",
    filterable: true,
    sortable: true,
    pastTone: "NEGATIVE",
  },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: STATUS_OPTIONS,
    required: true,
    default: "planned",
    filterable: true,
    groupable: true,
  },
  { name: "notes", label: "Notes", kind: "markdown", searchable: true },
  {
    name: "points",
    label: "Points",
    kind: "number",
    integer: true,
    min: 0,
    max: MAX_ITEM_POINTS,
    filterable: true,
  },
  {
    name: "cost",
    label: "Cost",
    kind: "money",
    currency: "company",
    filterable: true,
    sortable: true,
  },
  { name: "done", label: "Done", kind: "boolean" },
  // Members join once work starts, so screens and agents leave them out of a planned item.
  {
    name: "members",
    label: "Members",
    kind: "people",
    shownWhen: { field: "status", values: ["active", "done"] },
  },
];

function itemRecord(item: Item): PortRecord {
  return {
    id: item.id,
    title: item.reference,
    values: {
      reference: item.reference,
      asset: item.assetId,
      location: item.locationId,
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
