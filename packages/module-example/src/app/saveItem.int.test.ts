import type { Orm } from "@getbroccoli/sdk/db";

import {
  assetPages,
  expect,
  privateItems,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("saves all four fields as one history entry", async ({ orm, seed }) => {
  const { service, recordTypes } = assetPages(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "C-4",
    status: "planned",
    points: 8,
    notes: "Original",
  });
  const fields = { reference: "C-5", status: "active", points: 3, notes: "Revised" };

  const result = await service.call(await itemEditor(orm, seed), {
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
  const { service } = assetPages(orm, seed);
  const itemId = await seedItem(orm, { reference: "C-4" });
  await seedItem(orm, { reference: "C-5" });
  await expect(
    service.call(await itemEditor(orm, seed), {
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

test("a Coordinator's unchanged save cannot read an unshared item's reference", async ({
  orm,
  seed,
}) => {
  const { coordinator, unshared } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);

  await expect(
    service.call(coordinator, {
      action: "acme.example.saveItem",
      values: {
        itemId: unshared,
        reference: "Unshared plan",
        status: "planned",
        points: null,
        notes: null,
      },
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses a reference edit with a notes-only grant whether the reference is taken or free", async ({
  orm,
  seed,
}) => {
  const { service } = assetPages(orm, seed);
  const editor = await notesEditor(orm, seed);
  const itemId = await seedItem(orm, { reference: "C-4" });
  await seedItem(orm, { reference: "C-5", shared: "false" });

  for (const reference of ["C-6", "C-5"]) {
    await expect(
      service.call(editor, {
        action: "acme.example.saveItem",
        values: { itemId, reference, status: "planned", points: null, notes: null },
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      fieldErrors: [{ field: "reference", code: "not_allowed" }],
    });
  }
});

test.for([
  { field: "reference", changes: { reference: "C-5" } },
  { field: "status", changes: { status: "active" } },
])(
  "refuses changing $field with an update grant for notes only",
  async ({ changes }, { orm, seed }) => {
    const { service, recordTypes } = assetPages(orm, seed);
    const editor = await notesEditor(orm, seed);
    const fields = { reference: "C-4", status: "planned", points: 8, notes: "Original" } as const;
    const itemId = await seedItem(orm, fields);

    await expect
      .soft(
        service.call(editor, {
          action: "acme.example.saveItem",
          values: { itemId, ...fields, ...changes },
        }),
      )
      .rejects.toMatchObject({ code: "FORBIDDEN" });

    expect.soft(await itemRepository(orm).findByIds([itemId])).toMatchObject([fields]);
    const history = await recordsHandle(orm, recordTypes).readHistory(
      SYSTEM,
      "acme.example.Item",
      itemId,
      {},
    );
    expect(history.edges).toEqual([]);
  },
);

test("saves notes with an update grant for notes only", async ({ orm, seed }) => {
  const { service } = assetPages(orm, seed);
  const editor = await notesEditor(orm, seed);
  const fields = { reference: "C-4", status: "planned", points: 8, notes: "Original" } as const;
  const itemId = await seedItem(orm, fields);

  const result = await service.call(editor, {
    action: "acme.example.saveItem",
    values: { itemId, ...fields, notes: "Revised" },
  });

  expect(result).toEqual({ reference: "C-4" });
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { ...fields, notes: "Revised" },
  ]);
});

async function itemEditor(orm: Orm, seed: TestSeed) {
  return signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      { key: "item.read", object: "acme.example.item", actions: ["read"], scope: "all" },
      {
        key: "item.update.all",
        object: "acme.example.item",
        actions: ["update"],
        scope: "all",
        fields: "*",
      },
    ],
  });
}

async function notesEditor(orm: Orm, seed: TestSeed) {
  return signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      { key: "item.read", object: "acme.example.item", actions: ["read"], scope: "all" },
      {
        key: "item.update.notes",
        object: "acme.example.item",
        actions: ["update"],
        scope: "all",
        fields: ["notes"],
      },
    ],
  });
}
