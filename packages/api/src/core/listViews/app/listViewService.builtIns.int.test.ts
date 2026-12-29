import { randomUUID } from "node:crypto";

import {
  EMPLOYEE,
  expect,
  listViewService,
  OWNER,
  SETUP_HOLDER,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";

const LIST_ID = "jobs";
const OWN_CHIP = { field: "status", operator: "isAnyOf", value: ["planned"] };

test("creates a built-in view row on save with a built-in slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const created = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "  My planned  ",
    chips: [OWN_CHIP],
  });

  expect(created).toMatchObject({
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    hidden: false,
  });
  expect(created.chips).toEqual([OWN_CHIP]);
});

test("updates the same built-in view row when saved again", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "First",
    chips: [OWN_CHIP],
  });
  const chips = [{ field: "status", operator: "notAnyOf", value: ["completed"] }];

  const second = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "Second",
    chips,
  });

  expect(second).toMatchObject({
    id: first.id,
    builtIn: "planned-jobs",
    name: "Second",
    hidden: false,
  });
  expect(second.chips).toEqual(chips);
  expect(await views.list(OWNER, LIST_ID)).toEqual([second]);
});

test("brings back a changed built-in view when its row is deleted by id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const changed = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [OWN_CHIP],
  });

  await views.delete(OWNER, { listId: LIST_ID, id: changed.id });

  expect(await views.list(OWNER, LIST_ID)).toEqual([]);
});

test("keeps an orphaned built-in slug and unhides the row when saving by id", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const builtIn = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "removed-view",
    name: "Old",
    chips: [OWN_CHIP],
  });
  await views.delete(OWNER, { listId: LIST_ID, builtIn: "removed-view" });
  const chips = [{ field: "status", operator: "notAnyOf", value: ["completed"] }];

  const updated = await views.save(OWNER, {
    listId: LIST_ID,
    id: builtIn.id,
    name: "Renamed",
    chips,
  });

  expect(updated).toMatchObject({
    id: builtIn.id,
    builtIn: "removed-view",
    name: "Renamed",
    hidden: false,
  });
  expect(updated.chips).toEqual(chips);
});

test("deletes an own view and returns its id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const created = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  const deleted = await views.delete(OWNER, { listId: LIST_ID, id: created.id });

  expect(deleted).toEqual({ deletedViewId: created.id, listView: null });
  expect(await views.list(OWNER, LIST_ID)).toEqual([]);
});

test("hides an existing built-in view row when deleted by slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const edited = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [OWN_CHIP],
  });

  const deleted = await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" });

  expect(deleted.deletedViewId).toBeNull();
  expect(deleted.listView).toEqual({
    id: edited.id,
    listId: LIST_ID,
    builtIn: "planned-jobs",
    basedOn: null,
    name: "My planned",
    hidden: true,
    chips: null,
    layout: null,
    position: 1,
  });
  expect(await views.list(OWNER, LIST_ID)).toEqual([deleted.listView]);
});

test("inserts a hidden row when deleting a built-in view that has none", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const deleted = await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" });

  expect(deleted.deletedViewId).toBeNull();
  expect(deleted.listView).toMatchObject({
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: null,
    hidden: true,
    chips: null,
  });
  expect(deleted.listView?.id).toBeTypeOf("string");
  expect(await views.list(OWNER, LIST_ID)).toEqual([deleted.listView]);
});

test("restores built-in views by deleting only their rows and returning their ids", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const edited = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [OWN_CHIP],
  });
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "archived-view" }))
    .listView!;

  const restored = await views.restoreBuiltIns(OWNER, LIST_ID);

  expect(restored).toHaveLength(2);
  expect(restored).toEqual(expect.arrayContaining([edited.id, hidden.id]));
  expect(await views.list(OWNER, LIST_ID)).toEqual([own]);
});

test("lists a person's rows in creation order including hidden rows", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  expect(await views.list(OWNER, LIST_ID)).toEqual([first, second, hidden]);
});

test("accepts and stores all valid chip shapes while dropping unknown chip keys", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const chips: unknown[] = [
    { field: "reference", operator: "contains", value: "acme" },
    { field: "score", operator: "is", value: true },
    { field: "status", operator: "isAnyOf", value: ["planned"], unknown: true },
    { field: "status", operator: "notAnyOf", value: ["done"] },
    { field: "owner", operator: "isMe", value: null },
    { field: "score", operator: "atLeast", value: 2 },
    { field: "score", operator: "atMost", value: 7 },
    { field: "score", operator: "between", value: [2, 7] },
    { field: "reference", operator: "isEmpty", value: null },
    { field: "reference", operator: "isNotEmpty", value: null },
  ];
  const stored = [
    { field: "reference", operator: "contains", value: "acme" },
    { field: "score", operator: "is", value: true },
    { field: "status", operator: "isAnyOf", value: ["planned"] },
    { field: "status", operator: "notAnyOf", value: ["done"] },
    { field: "owner", operator: "isMe", value: null },
    { field: "score", operator: "atLeast", value: 2 },
    { field: "score", operator: "atMost", value: 7 },
    { field: "score", operator: "between", value: [2, 7] },
    { field: "reference", operator: "isEmpty", value: null },
    { field: "reference", operator: "isNotEmpty", value: null },
  ];

  const created = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips });

  expect(created.chips).toEqual(stored);
});

test.for([
  {
    name: "a non-array value",
    chips: { field: "status", operator: "isAnyOf", value: ["planned"] },
  },
  {
    name: "more than 20 chips",
    chips: Array.from({ length: 21 }, () => OWN_CHIP),
  },
  { name: "a malformed chip", chips: [{}] },
  {
    name: "an unknown operator",
    chips: [{ field: "status", operator: "like", value: "planned" }],
  },
  {
    name: "a wrong operator value shape",
    chips: [{ field: "status", operator: "isAnyOf", value: "planned" }],
  },
  {
    name: "a list of more than 100 values",
    chips: [
      {
        field: "status",
        operator: "isAnyOf",
        value: Array.from({ length: 101 }, (_, index) => `value-${index}`),
      },
    ],
  },
])("refuses $name as invalid chips", async ({ chips }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(views.save(OWNER, { listId: LIST_ID, name: "Mine", chips })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "chips", code: "invalid" }],
  });
});

test.for([
  { name: "SYSTEM", context: SYSTEM },
  { name: "SETUP_HOLDER", context: SETUP_HOLDER },
])(
  "rejects $name calls to every list view method as unauthenticated",
  async ({ context }, { orm, seed }) => {
    await seedPeople(seed);
    const views = listViewService(orm);

    const calls = [
      () => views.list(context, LIST_ID),
      () => views.save(context, { listId: LIST_ID, name: "Mine", chips: [] }),
      () => views.delete(context, { listId: LIST_ID, id: randomUUID() }),
      () => views.restoreBuiltIns(context, LIST_ID),
      () => views.reorder(context, { listId: LIST_ID, ids: [] }),
    ];
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    }
  },
);

test("resolves a hide and delete-by-id race of a built-in view with the row hidden", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const saved = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [],
  });
  const deleteById = views
    .delete(OWNER, { listId: LIST_ID, id: saved.id })
    .catch((error: unknown) => error);

  const [hidden, deletedById] = await Promise.all([
    views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }),
    deleteById,
  ]);

  expect(hidden.listView).toMatchObject({ builtIn: "planned-jobs", hidden: true });
  if (deletedById instanceof Error) {
    expect(deletedById).toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "id", code: "invalid" }],
    });
  } else {
    expect(deletedById).toEqual({ deletedViewId: saved.id, listView: null });
  }
  const rows = await views.list(OWNER, LIST_ID);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ listId: LIST_ID, builtIn: "planned-jobs", hidden: true });
});

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
