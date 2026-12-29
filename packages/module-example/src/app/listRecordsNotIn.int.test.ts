import { type Orm, sql } from "@getbroccoli/sdk/db";

import { expect, ITEM_TYPE, itemLabelPort, seedItem, SYSTEM, test } from "#test/support";

test("lists only labelled items avoiding an excluded label when labels are not empty", async ({
  orm,
}) => {
  const port = itemLabelPort(orm);
  const bug = await seedLabel(orm, "Bug");
  const backend = await seedLabel(orm, "Backend");
  await seedLabelledItem(orm, "A bug", [bug]);
  await seedLabelledItem(orm, "B both", [bug, backend]);
  const backendItem = await seedLabelledItem(orm, "C backend", [backend]);
  await seedItem(orm, { reference: "D unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      { field: "labels", isEmpty: false },
      { field: "labels", notInJson: [bug] },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([backendItem]);
});

test("lists only labelled items when an empty exclusion list is combined with nonempty labels", async ({
  orm,
}) => {
  const port = itemLabelPort(orm);
  const bug = await seedLabel(orm, "Bug");
  const backend = await seedLabel(orm, "Backend");
  const bugItem = await seedLabelledItem(orm, "A bug", [bug]);
  const backendItem = await seedLabelledItem(orm, "B backend", [backend]);
  await seedItem(orm, { reference: "C unlabelled" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      { field: "labels", isEmpty: false },
      { field: "labels", notInJson: [] },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([bugItem, backendItem]);
});

test("lists every item when labels exclude an empty list", async ({ orm }) => {
  const port = itemLabelPort(orm);
  const bug = await seedLabel(orm, "Bug");
  const bugItem = await seedLabelledItem(orm, "A bug", [bug]);
  const unlabelled = await seedItem(orm, { reference: "B unlabelled" });
  const plain = await seedItem(orm, { reference: "C plain" });

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "labels", notInJson: [] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([bugItem, unlabelled, plain]);
});

async function seedLabel(orm: Orm, name: string): Promise<string> {
  const { rows } = await orm.execute<{ id: string }>(sql`
    insert into labels (name, colour) values (${name}, 'grey') returning id
  `);
  return rows[0]!.id;
}

async function seedLabelledItem(orm: Orm, reference: string, labelIds: string[]) {
  const itemId = await seedItem(orm, { reference });
  for (const labelId of labelIds) {
    await orm.execute(sql`
      insert into record_labels (record_type, record_id, label_id)
      values (${ITEM_TYPE}, ${itemId}, ${labelId})
    `);
  }
  return itemId;
}
