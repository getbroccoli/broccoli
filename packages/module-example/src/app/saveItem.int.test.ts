import { assetPages, expect, recordsHandle, seedItem, SYSTEM, test } from "#test/support";
import { itemRepository } from "../db";

test("saves all four fields as one history entry", async ({ orm, seed }) => {
  const { service, as, recordTypes } = assetPages(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "C-4",
    status: "planned",
    points: 8,
    notes: "Original",
  });
  const fields = { reference: "C-5", status: "active", points: 3, notes: "Revised" };

  const result = await service.call(await as("acme.example.COORDINATOR"), {
    action: "acme.example.saveItem",
    values: { itemId, ...fields },
  });

  expect(result).toEqual({ reference: "C-5" });
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([fields]);
  const history = await recordsHandle(orm, recordTypes).readHistory(
    SYSTEM,
    "acme.example.Item",
    itemId,
    {},
  );
  expect(history.edges).toHaveLength(1);
  expect(history.edges[0]!.node.changes.map((change) => change.field).sort()).toEqual([
    "notes",
    "points",
    "reference",
    "status",
  ]);
});

test("refuses a taken reference with the message under the reference field", async ({
  orm,
  seed,
}) => {
  const { service, as } = assetPages(orm, seed);
  const itemId = await seedItem(orm, { reference: "C-4" });
  await seedItem(orm, { reference: "C-5" });
  await expect(
    service.call(await as("acme.example.COORDINATOR"), {
      action: "acme.example.saveItem",
      values: { itemId, reference: "C-5", status: "active", points: 3, notes: null },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "reference", code: "taken", message: "Another item has this reference." },
    ],
  });
});
