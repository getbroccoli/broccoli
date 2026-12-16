import { type Orm, sql } from "@getbroccoli/sdk/db";

import { expect, ITEM_TYPE, itemLabelPort, seedAsset, seedItem, SYSTEM, test } from "#test/support";

test("lists items with any of the labels in the filter", async ({ orm }) => {
  const port = itemLabelPort(orm);
  const bug = await seedItemLabel(orm, "Bug");
  const urgent = await seedItemLabel(orm, "Urgent");
  await seedItemLabel(orm, "Backend");
  await seedItem(orm, { reference: "Unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "labels", inJson: [bug.labelId, urgent.labelId] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([bug.itemId, urgent.itemId]);
});

test("combines a word search with a label filter", async ({ orm }) => {
  const port = itemLabelPort(orm);
  const { labelId } = await seedItemLabel(orm, "Urgent");
  const labelledMatch = await seedItem(orm, { reference: "Needle in title" });
  await attachLabel(orm, labelledMatch, labelId);
  await seedItem(orm, { reference: "Needle unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "labels", inJson: [labelId] }],
    search: "needle",
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([labelledMatch]);
});

test("lists items with no labels when the filter asks for empty labels", async ({ orm }) => {
  const port = itemLabelPort(orm);
  await seedItemLabel(orm, "Bug");
  const unlabelled = await seedItem(orm, { reference: "Unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "labels", isEmpty: true }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([unlabelled]);
});

test("returns label ids in the listed item's values", async ({ orm }) => {
  const port = itemLabelPort(orm);
  const { itemId, labelId } = await seedItemLabel(orm, "Bug");

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, { fields: ["labels"] });

  expect(page.edges.map(({ node }) => node)).toMatchObject([
    { id: itemId, values: { labels: [labelId] } },
  ]);
});

test("lists only items whose labels avoid the excluded labels", async ({ orm }) => {
  const port = itemLabelPort(orm);
  const bug = await seedItemLabel(orm, "Bug");
  const urgent = await seedItemLabel(orm, "Urgent");
  const backend = await seedItemLabel(orm, "Backend");
  const both = await seedItem(orm, { reference: "Both" });
  await attachLabel(orm, both, bug.labelId);
  await attachLabel(orm, both, urgent.labelId);
  const unlabelled = await seedItem(orm, { reference: "Unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "labels", notInJson: [bug.labelId, urgent.labelId] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([backend.itemId, unlabelled]);
});

test("combines labels notInJson with an isEmpty filter", async ({ orm, seed }) => {
  const port = itemLabelPort(orm);
  const sam = await seed.employee({ firstName: "Sam" });
  const bug = await seedItemLabel(orm, "Bug");
  const backend = await seedItemLabel(orm, "Backend");
  const assigned = await seedItem(orm, { reference: "Assigned", assigneeId: sam.id });
  await attachLabel(orm, assigned, backend.labelId);

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      { field: "labels", notInJson: [bug.labelId] },
      { field: "assignee", isEmpty: true },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([backend.itemId]);
});

test("counts and groups the items that avoid the excluded labels as the list does", async ({
  orm,
}) => {
  const port = itemLabelPort(orm);
  const bug = await seedItemLabel(orm, "Bug");
  const urgent = await seedItemLabel(orm, "Urgent");
  const backend = await seedItemLabel(orm, "Backend");
  const activeMatched = await seedItem(orm, { reference: "Active matched", status: "active" });
  await attachLabel(orm, activeMatched, backend.labelId);
  const activeExcluded = await seedItem(orm, { reference: "Active excluded", status: "active" });
  await attachLabel(orm, activeExcluded, urgent.labelId);
  const unlabelled = await seedItem(orm, { reference: "Unlabelled", status: "active" });
  const filter = [{ field: "labels", notInJson: [bug.labelId, urgent.labelId] }];

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, { filter });
  const count = await port.countRecords(SYSTEM, ITEM_TYPE, { filter });
  const groups = await port.groupRecords(SYSTEM, ITEM_TYPE, { field: "status", filter });

  expect(page.edges.map(({ node }) => node.id)).toEqual([
    activeMatched,
    backend.itemId,
    unlabelled,
  ]);
  expect(count).toBe(page.edges.length);
  expect(groups).toEqual([
    { value: "planned", count: 1, label: null },
    { value: "active", count: 2, label: null },
  ]);
});

test("lists items whose date is not excluded, including undated items", async ({ orm }) => {
  const port = itemLabelPort(orm);
  await seedItem(orm, { reference: "A excluded", date: "2026-01-01" });
  const other = await seedItem(orm, { reference: "B other", date: "2026-01-02" });
  const undated = await seedItem(orm, { reference: "C undated", date: null });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "date", notInJson: ["2026-01-01"] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([other, undated]);
});

test("lists items whose assignee is not excluded, including unassigned items", async ({
  orm,
  seed,
}) => {
  const port = itemLabelPort(orm);
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "A Sam", assigneeId: sam.id });
  const benItem = await seedItem(orm, { reference: "B Ben", assigneeId: ben.id });
  const unassigned = await seedItem(orm, { reference: "C unassigned" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "assignee", notInJson: [sam.id] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([benItem, unassigned]);
});

test("lists items whose asset is not excluded, including items without an asset", async ({
  orm,
}) => {
  const port = itemLabelPort(orm);
  const first = await seedAsset(orm, { name: "Asset 1" });
  const second = await seedAsset(orm, { name: "Asset 2" });
  await seedItem(orm, { reference: "A first asset", assetId: first });
  const secondItem = await seedItem(orm, { reference: "B second asset", assetId: second });
  const noAsset = await seedItem(orm, { reference: "C no asset" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "asset", notInJson: [first] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([secondItem, noAsset]);
});

test("counts and groups items matching a non-label notInJson filter as the list does", async ({
  orm,
}) => {
  const port = itemLabelPort(orm);
  await seedItem(orm, { reference: "A excluded", date: "2026-01-01", status: "planned" });
  const planned = await seedItem(orm, {
    reference: "B planned",
    date: "2026-01-02",
    status: "planned",
  });
  const active = await seedItem(orm, { reference: "C active", date: null, status: "active" });
  const filter = [{ field: "date", notInJson: ["2026-01-01"] }];

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, { filter });
  const count = await port.countRecords(SYSTEM, ITEM_TYPE, { filter });
  const groups = await port.groupRecords(SYSTEM, ITEM_TYPE, { field: "status", filter });

  expect(page.edges.map(({ node }) => node.id)).toEqual([planned, active]);
  expect(count).toBe(page.edges.length);
  expect(groups).toEqual([
    { value: "planned", count: 1, label: null },
    { value: "active", count: 1, label: null },
  ]);
});

test("combines a field notInJson filter with an inJson filter", async ({ orm, seed }) => {
  const port = itemLabelPort(orm);
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "A Sam planned", assigneeId: sam.id, status: "planned" });
  await seedItem(orm, { reference: "B Ben active", assigneeId: ben.id, status: "active" });
  const benPlanned = await seedItem(orm, {
    reference: "C Ben planned",
    assigneeId: ben.id,
    status: "planned",
  });
  const unassignedPlanned = await seedItem(orm, {
    reference: "D unassigned planned",
    status: "planned",
  });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      { field: "assignee", notInJson: [sam.id] },
      { field: "status", inJson: ["planned"] },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([benPlanned, unassignedPlanned]);
});

test.for([
  {
    name: "more than 100 values",
    field: "status",
    filter: { field: "status", notInJson: Array<string>(101).fill("planned") },
  },
  {
    name: "an unknown choice option",
    field: "status",
    filter: { field: "status", notInJson: ["late"] },
  },
  {
    name: "a malformed link id",
    field: "asset",
    filter: { field: "asset", notInJson: ["not-a-uuid"] },
  },
  {
    name: "a malformed person id",
    field: "assignee",
    filter: { field: "assignee", notInJson: ["Sam"] },
  },
  {
    name: "a malformed label id",
    field: "labels",
    filter: { field: "labels", notInJson: ["not-a-uuid"] },
  },
  {
    name: "mixed notInJson and inJson",
    field: "status",
    filter: { field: "status", notInJson: ["planned"], inJson: ["active"] },
  },
  {
    name: "mixed notInJson and equalsJson",
    field: "status",
    filter: { field: "status", notInJson: ["planned"], equalsJson: "active" },
  },
  {
    name: "mixed notInJson and contains",
    field: "reference",
    filter: { field: "reference", notInJson: ["A"], contains: "A" },
  },
  { name: "no operator", field: "status", filter: { field: "status", notInJson: null } },
])("refuses a notInJson filter with $name", async ({ field, filter }, { orm }) => {
  const port = itemLabelPort(orm);

  await expect(port.listRecords(SYSTEM, ITEM_TYPE, { filter: [filter] })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: `filter.${field}`, code: "invalid" }],
  });
});

async function seedItemLabel(orm: Orm, name: string) {
  const itemId = await seedItem(orm, { reference: name });
  const { rows } = await orm.execute<{ id: string }>(sql`
    insert into labels (name, colour) values (${name}, 'grey') returning id
  `);
  const labelId = rows[0]!.id;
  await attachLabel(orm, itemId, labelId);
  return { itemId, labelId };
}

async function attachLabel(orm: Orm, itemId: string, labelId: string) {
  await orm.execute(sql`
    insert into record_labels (record_type, record_id, label_id)
    values (${ITEM_TYPE}, ${itemId}, ${labelId})
  `);
}
