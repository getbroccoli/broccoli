/* eslint-disable max-lines -- Keep the export contracts on the shared example module registry. */
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { Grant, SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  createRecordPortService,
  customFieldsService,
  employeesHandle,
  exampleModule,
  expect,
  ITEM_TYPE,
  privateItems,
  recordExportDependencies,
  recordHistory,
  recordsHandle,
  seedAsset,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  withLabels,
} from "#test/support";

const ASSET_TYPE = "acme.example.Asset";

const PURCHASE_PRICE: CustomFieldDeclaration = {
  id: "acme.example.purchasePrice",
  on: ASSET_TYPE,
  type: "number",
  label: "Purchase price",
  position: 10,
  sensitive: true,
};

const READ_SELF: Grant = {
  key: "acme.example.item.read.self",
  object: "acme.example.item",
  actions: ["read"],
  scope: "self",
};

const READ_ALL: Grant = {
  key: "acme.example.item.read.all",
  object: "acme.example.item",
  actions: ["read"],
  scope: "all",
};

test("exports the rows a list finds, in its order, for a filter, a search and an order", async ({
  orm,
  seed,
}) => {
  const { port } = await exportPort(orm);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Vale" });
  await seedItem(orm, {
    reference: "Urgent pump",
    assigneeId: sam.id,
    status: "active",
    date: "2026-03-02",
  });
  await seedItem(orm, {
    reference: "Calm pump",
    assigneeId: sam.id,
    status: "active",
    date: "2026-03-03",
  });
  await seedItem(orm, {
    reference: "Urgent valve",
    assigneeId: sam.id,
    status: "planned",
    date: "2026-03-04",
  });
  const args = {
    filter: [{ field: "status", inJson: ["active"] }],
    search: "pump",
    order: { field: "date", direction: "DESC" as const },
  };

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, args);
  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, { ...args, fields: ["reference"] });

  expect(page.edges.map(({ node }) => node.title)).toEqual(["Calm pump", "Urgent pump"]);
  expect(exported).toEqual({
    name: "items.csv",
    text: "\uFEFFReference\r\nCalm pump\r\nUrgent pump\r\n",
    rowCount: 2,
  });
});

test("exports a header-only file when the filter matches no item", async ({ orm }) => {
  const { port } = await exportPort(orm);
  await seedItem(orm, { reference: "I-1", status: "planned" });

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "status", inJson: ["done"] }],
    fields: ["reference", "status"],
  });

  expect(exported).toEqual({
    name: "items.csv",
    text: "\uFEFFReference,Status\r\n",
    rowCount: 0,
  });
});

test("exports every matching row past the first page", async ({ orm }) => {
  const { port } = await exportPort(orm);
  await insertItems(orm, 105);

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, { fields: ["reference"] });

  const rows = exported.text
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split("\r\n");
  expect(exported.rowCount).toBe(105);
  expect(rows[0]).toBe("Reference");
  expect(rows).toHaveLength(106);
  expect(rows.at(-1)).toBe("Item 00105");
});

test("exports the requested fields in their order with the creator", async ({ orm }) => {
  const { port } = await exportPort(orm);
  await seedItem(orm, { reference: "I-1", status: "planned" });

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, {
    fields: ["createdBy", "status", "reference", "status"],
  });

  expect(exported.text).toBe("\uFEFFCreated by,Status,Reference\r\n,Planned,I-1\r\n");
});

test.for<{ name: string; fields: string[] }>([
  { name: "an unknown field", fields: ["missing"] },
  { name: "an empty field list", fields: [] },
])("refuses $name", async ({ fields }, { orm }) => {
  const { port } = await exportPort(orm);

  await expect(port.exportRecords(SYSTEM, ITEM_TYPE, { fields })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "fields", code: "invalid" }],
  });
});

test("exports every field kind as an RFC 4180 CSV row", async ({ orm, seed, transact }) => {
  const { port } = await exportPort(orm);
  const owner = await seed.owner({ name: "Ada Byrne" });
  const sam = await seed.employee({ firstName: "Sam", lastName: "Vale" });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Okafor" });
  const asset = await seedAsset(orm, { name: "Pump" });
  const bug = await insertLabel(orm, "Bug");
  const legacy = await insertLabel(orm, "Legacy", true);
  const item = await seedItem(orm, {
    reference: "I-1",
    notes: 'Check "seal", then\nrefill',
    status: "done",
    date: "2026-03-01",
    points: 12,
    assigneeId: sam.id,
    memberIds: [sam.id, ben.id],
    assetId: asset,
  });
  await attachLabels(orm, item, [bug, legacy]);
  await appendCreated(transact, owner, item);

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, {
    fields: [
      "reference",
      "notes",
      "status",
      "date",
      "points",
      "done",
      "assignee",
      "members",
      "asset",
      "labels",
      "createdBy",
    ],
  });

  expect(exported.text).toBe(
    "\uFEFFReference,Notes,Status,Date,Points,Done,Assignee,Members,Asset,Labels,Created by\r\n" +
      'I-1,"Check ""seal"", then\nrefill",Done,2026-03-01,12,Yes,Sam Vale,Sam Vale; Ben Okafor,Pump,Bug; Legacy,Ada Byrne\r\n',
  );
});

test("names an item created by Broccoli itself", async ({ orm, transact }) => {
  const { port } = await exportPort(orm);
  const item = await seedItem(orm, { reference: "I-2" });
  await appendCreated(transact, SYSTEM, item);

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, {
    fields: ["reference", "done", "createdBy"],
  });

  expect(exported.text).toBe("\uFEFFReference,Done,Created by\r\nI-2,No,Broccoli\r\n");
});

test("exports a money field with its currency column beside it", async ({ orm }) => {
  const valued = await seedAsset(orm, { name: "Pump" });
  const spare = await seedAsset(orm, { name: "Spare" });
  await seedItem(orm, { reference: "I-1", assetId: valued, points: 12 });
  const { port } = await exportPort(orm, { wrap: (types) => withPointsInPounds(types, spare) });

  const exported = await port.exportRecords(SYSTEM, ASSET_TYPE, {
    fields: ["name", "pointsTotal"],
  });

  expect(exported.text).toBe("\uFEFFName,Points,Points currency\r\nPump,12,GBP\r\nSpare,,\r\n");
});

test("exports an item's money field as a decimal amount and its currency", async ({ orm }) => {
  const { port } = await exportPort(orm);
  await seedItem(orm, { reference: "I-1", costMinor: 18640n, costCurrency: "GBP" });
  await seedItem(orm, { reference: "I-2", costMinor: 1250n, costCurrency: "USD" });
  await seedItem(orm, { reference: "I-3" });

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, {
    fields: ["reference", "cost"],
  });

  expect(exported.text).toBe(
    "\uFEFFReference,Cost,Cost currency\r\nI-1,186.40,GBP\r\nI-2,12.50,USD\r\nI-3,,\r\n",
  );
});

test("exports only the items a manager may read until an unshared item is shared", async ({
  orm,
  seed,
}) => {
  const { registry, manager, unshared, setShared } = await privateItems(orm, seed);
  const port = createRecordPortService(registry, recordExportDependencies(orm, registry));

  expect(await port.exportRecords(manager, ITEM_TYPE, { fields: ["reference"] })).toEqual({
    name: "items.csv",
    text: "\uFEFFReference\r\nShared plan\r\n",
    rowCount: 1,
  });

  await setShared(unshared, "true");

  expect(await port.exportRecords(manager, ITEM_TYPE, { fields: ["reference"] })).toEqual({
    name: "items.csv",
    text: "\uFEFFReference\r\nShared plan\r\nUnshared plan\r\n",
    rowCount: 2,
  });
});

test("exports both items to an assignee holding Item owner", async ({ orm, seed }) => {
  const { registry, assignee } = await privateItems(orm, seed);
  const port = createRecordPortService(registry, recordExportDependencies(orm, registry));

  expect(await port.exportRecords(assignee, ITEM_TYPE, { fields: ["reference"] })).toEqual({
    name: "items.csv",
    text: "\uFEFFReference\r\nShared plan\r\nUnshared plan\r\n",
    rowCount: 2,
  });
});

test("exports ordinary custom fields and never a sensitive one", async ({ orm }) => {
  const { port, settings } = await exportPort(orm, { fields: [PURCHASE_PRICE] });
  await settings.createCustomField(ADMIN, {
    recordType: ASSET_TYPE,
    type: "date",
    label: "Warranty end",
  });
  await seedAsset(orm, {
    name: "Pump",
    fields: { "custom.warrantyEnd": "2027-03-01", [PURCHASE_PRICE.id]: 1200 },
  });

  const all = await port.exportRecords(SYSTEM, ASSET_TYPE, {});
  const chosen = await port.exportRecords(SYSTEM, ASSET_TYPE, {
    fields: ["name", "custom.warrantyEnd"],
  });

  expect(all.text.split("\r\n")[0]).toBe("\uFEFFName,Points done,Points,Warranty end,Created by");
  expect(all.text).not.toContain("1200");
  expect(chosen.text).toBe("\uFEFFName,Warranty end\r\nPump,2027-03-01\r\n");
  await expect(
    port.exportRecords(SYSTEM, ASSET_TYPE, { fields: [PURCHASE_PRICE.id] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "fields", code: "invalid" }],
  });
});

test("exports only the items a self-reading caller may read", async ({ orm, seed }) => {
  const { port } = await exportPort(orm);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Vale" });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Okafor" });
  await seedItem(orm, { reference: "I-1", assigneeId: sam.id });
  await seedItem(orm, { reference: "I-2", assigneeId: ben.id });
  const reader = signedIn(orm, { employeeId: sam.id, grants: [READ_SELF] });

  const exported = await port.exportRecords(reader, ITEM_TYPE, { fields: ["reference"] });

  expect(exported.text).toBe("\uFEFFReference\r\nI-1\r\n");
  expect(exported.rowCount).toBe(1);
});

test.for<{ name: string; grants: Grant[] | null }>([
  { name: "a caller granted every item", grants: [READ_ALL] },
  { name: "Broccoli itself", grants: null },
])("exports every item to $name", async ({ grants }, { orm, seed }) => {
  const { port } = await exportPort(orm);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Vale" });
  await seedItem(orm, { reference: "I-1", assigneeId: sam.id });
  await seedItem(orm, { reference: "I-2" });
  const caller = grants ? signedIn(orm, { employeeId: null, grants }) : SYSTEM;

  const exported = await port.exportRecords(caller, ITEM_TYPE, { fields: ["reference"] });

  expect(exported.text).toBe("\uFEFFReference\r\nI-1\r\nI-2\r\n");
});

test("refuses an export to a caller with no read grant", async ({ orm }) => {
  const { port } = await exportPort(orm);

  await expect(
    port.exportRecords(signedIn(orm, { employeeId: null, grants: [] }), ITEM_TYPE, {
      fields: ["reference"],
    }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read these records.",
  });
});

test("refuses an export of a type the registry does not port", async ({ orm }) => {
  const { port } = await exportPort(orm);

  await expect(port.exportRecords(SYSTEM, "employee", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read these records.",
  });
});

test("leaves person and link cells blank without grants to read those records", async ({
  orm,
  seed,
}) => {
  const { port } = await exportPort(orm);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Vale" });
  const asset = await seedAsset(orm, { name: "Pump" });
  await seedItem(orm, {
    reference: "I-1",
    assigneeId: sam.id,
    assetId: asset,
    memberIds: [sam.id],
  });
  const reader = signedIn(orm, { employeeId: sam.id, grants: [READ_SELF] });

  const exported = await port.exportRecords(reader, ITEM_TYPE, {
    fields: ["reference", "assignee", "members", "asset"],
  });

  expect(exported.text).toBe("\uFEFFReference,Assignee,Members,Asset\r\nI-1,,,\r\n");
});

test("exports 10,000 rows and refuses the 10,001st", async ({ orm }) => {
  const { port } = await exportPort(orm);
  await insertItems(orm, 10_000);

  const exported = await port.exportRecords(SYSTEM, ITEM_TYPE, { fields: ["reference"] });
  expect(exported.rowCount).toBe(10_000);

  await orm.execute(sql`
    insert into example_items (reference, status) values ('Item 10001', 'planned')
  `);

  await expect(
    port.exportRecords(SYSTEM, ITEM_TYPE, { fields: ["reference"] }),
  ).rejects.toMatchObject({
    name: "ExportTooManyRowsError",
    code: "too_many_rows",
    message: "This export has more than 10,000 rows. Narrow the filters and try again.",
  });
});

async function exportPort(
  orm: Orm,
  {
    fields = [],
    wrap = (types: RecordTypeRegistry) => types,
  }: {
    fields?: readonly CustomFieldDeclaration[];
    wrap?: (recordTypes: RecordTypeRegistry) => RecordTypeRegistry;
  } = {},
) {
  const { recordTypes } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const customFields = customFieldsService(orm, [{ id: "acme.example", fields }], recordTypes);
  await customFields.load();
  const registry = wrap(customFields.addTo(withLabels(recordTypes, orm)));
  const port = createRecordPortService(registry, recordExportDependencies(orm, registry));
  return { port, settings: customFields.settings };
}

/** The Asset registration with its total as money, and the spare asset reading no amount so one row shows a blank cell. */
function withPointsInPounds(
  recordTypes: RecordTypeRegistry,
  spareAssetId: string,
): RecordTypeRegistry {
  const registration = recordTypes[ASSET_TYPE]!;
  if (!("permissions" in registration)) throw new Error("Expected the example Asset port");
  const port = registration.port!;
  return {
    ...recordTypes,
    [ASSET_TYPE]: {
      ...registration,
      port: {
        ...port,
        get fields() {
          return port.fields.map((field) =>
            field.name === "pointsTotal" ? { ...field, currency: "GBP" } : field,
          );
        },
        list: async (ctx, args) => {
          const page = await port.list(ctx, args);
          return {
            ...page,
            edges: page.edges.map(({ cursor, node }) => ({
              cursor,
              node:
                node.id === spareAssetId
                  ? { ...node, values: { ...node.values, pointsTotal: null } }
                  : node,
            })),
          };
        },
      },
    },
  };
}

async function insertItems(orm: Orm, count: number): Promise<void> {
  await orm.execute(sql`
    insert into example_items (reference, status)
    select 'Item ' || lpad(n::text, 5, '0'), 'planned' from generate_series(1, ${count}) as n
  `);
}

async function insertLabel(orm: Orm, name: string, archived = false): Promise<string> {
  const { rows } = await orm.execute<{ id: string }>(
    archived
      ? sql`insert into labels (name, colour, archived_at) values (${name}, 'grey', now()) returning id`
      : sql`insert into labels (name, colour) values (${name}, 'grey') returning id`,
  );
  return rows[0]!.id;
}

async function attachLabels(orm: Orm, itemId: string, labelIds: readonly string[]) {
  for (const labelId of labelIds) {
    await orm.execute(sql`
      insert into record_labels (record_type, record_id, label_id)
      values (${ITEM_TYPE}, ${itemId}, ${labelId})
    `);
  }
}

async function appendCreated(
  transact: Transact,
  ctx: SecurityContext,
  itemId: string,
): Promise<void> {
  await transact((tx) =>
    recordHistory.append(ctx, tx, {
      recordType: ITEM_TYPE,
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ recordId: itemId, changes: [] }],
    }),
  );
}
