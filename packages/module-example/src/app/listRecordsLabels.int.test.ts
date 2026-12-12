import { type Orm, sql } from "@getbroccoli/sdk/db";

import { expect, ITEM_TYPE, itemLabelPort, seedItem, SYSTEM, test } from "#test/support";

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

async function seedItemLabel(orm: Orm, name: string) {
  const itemId = await seedItem(orm, { reference: name });
  const { rows } = await orm.execute<{ id: string }>(sql`
    insert into labels (name, colour) values (${name}, 'grey') returning id
  `);
  const labelId = rows[0]!.id;
  await orm.execute(sql`
    insert into record_labels (record_type, record_id, label_id)
    values (${ITEM_TYPE}, ${itemId}, ${labelId})
  `);
  return { itemId, labelId };
}
