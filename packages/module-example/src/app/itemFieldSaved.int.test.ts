import { expect, itemRecords, seedAsset, seedItem, SYSTEM, test } from "#test/support";
import { itemRepository } from "../db";

test("saves an item's assignee generically and publishes the item change", async ({
  orm,
  seed,
}) => {
  const { records, asAdmin, transact, events } = await itemRecords(orm, seed);
  const admin = asAdmin();
  const oldAssignee = await seed.employee({ firstName: "Jo", lastName: "Cole" });
  const newAssignee = await seed.employee({ firstName: "Sam", lastName: "Hart" });
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: oldAssignee.id });

  await transact((tx) =>
    records.saveField(admin, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "assignee",
      value: newAssignee.id,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { assigneeId: newAssignee.id },
  ]);
  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [
          {
            field: "assignee",
            oldValue: oldAssignee.id,
            oldLabel: "Jo Cole",
            newValue: newAssignee.id,
            newLabel: "Sam Hart",
          },
        ],
      },
    },
  ]);
  expect(events).toEqual([{ itemId, fields: ["assignee"] }]);
});

test("lets the shipped admin set and clear an item's asset through field saves", async ({
  orm,
  seed,
}) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const admin = asAdmin();
  const assetId = await seedAsset(orm, { name: "North yard" });
  const itemId = await seedItem(orm, { reference: "I-2" });

  await transact((tx) =>
    records.saveField(admin, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "asset",
      value: assetId,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assetId }]);

  await transact((tx) =>
    records.saveField(admin, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "asset",
      value: null,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assetId: null }]);
  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [{ field: "asset", oldValue: assetId, oldLabel: "North yard", newValue: null }],
      },
    },
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [{ field: "asset", oldValue: null, newValue: assetId, newLabel: "North yard" }],
      },
    },
  ]);
});

test("links an item to a company location through a field save", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const london = await seed.location("London office");
  const itemId = await seedItem(orm, { reference: "I-3" });

  await transact((tx) =>
    records.saveField(asAdmin(), tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "location",
      value: london.id,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ locationId: london.id }]);
  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toMatchObject([
    { node: { changes: [{ field: "location", newValue: london.id, newLabel: "London office" }] } },
  ]);
});
