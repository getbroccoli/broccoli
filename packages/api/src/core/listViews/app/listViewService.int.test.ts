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

test("creates an own view and lists it with trimmed name, no built-in slug and its chips", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const created = await views.save(OWNER, { listId: LIST_ID, name: "  Mine  ", chips: [OWN_CHIP] });

  expect(created).toMatchObject({
    listId: LIST_ID,
    builtIn: null,
    name: "Mine",
    hidden: false,
  });
  expect(created.id).toBeTypeOf("string");
  expect(created.chips).toEqual([OWN_CHIP]);
  expect(await views.list(OWNER, LIST_ID)).toEqual([created]);
});

test("updates an own view by id keeping its id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const created = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const chips = [{ field: "status", operator: "notAnyOf", value: ["completed"] }];

  const updated = await views.save(OWNER, {
    listId: LIST_ID,
    id: created.id,
    name: "Renamed",
    chips,
  });

  expect(updated).toMatchObject({
    id: created.id,
    listId: LIST_ID,
    builtIn: null,
    name: "Renamed",
    hidden: false,
  });
  expect(updated.chips).toEqual(chips);
  expect(await views.list(OWNER, LIST_ID)).toEqual([updated]);
});

test("refuses a blank view name", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: "   ", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "required" }],
  });
});

test("refuses a view name over 60 characters", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: "a".repeat(61), chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "too_long" }],
  });
});

test("refuses a duplicate name in another case and with surrounding spaces", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: "  mInE  ", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "name", code: "taken", message: "You already have a view with this name." },
    ],
  });
});

test("refuses renaming a view to another view's name", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  await views.save(OWNER, { listId: LIST_ID, name: "One", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Two", chips: [] });

  await expect(
    views.save(OWNER, { listId: LIST_ID, id: second.id, name: "  ONE  ", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "name", code: "taken", message: "You already have a view with this name." },
    ],
  });
});

test("allows another person to use the same view name", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  const created = await views.save(EMPLOYEE, { listId: LIST_ID, name: "Mine", chips: [] });

  expect(created).toMatchObject({ listId: LIST_ID, builtIn: null, name: "Mine", hidden: false });
});

test("allows the same view name in another list", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  const second = await views.save(OWNER, { listId: "people", name: "Mine", chips: [] });

  expect(second).toMatchObject({ listId: "people", name: "Mine" });
  expect(await views.list(OWNER, LIST_ID)).toEqual([first]);
  expect(await views.list(OWNER, "people")).toEqual([second]);
});

test("refuses saving a view with both an id and a built-in slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const created = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  await expect(
    views.save(OWNER, {
      listId: LIST_ID,
      id: created.id,
      builtIn: "planned-jobs",
      name: "Mine",
      chips: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "id", code: "invalid" }],
  });
});

test("refuses deleting a view with both an id and a built-in slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const created = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  await expect(
    views.delete(OWNER, { listId: LIST_ID, id: created.id, builtIn: "planned-jobs" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "id", code: "invalid" }],
  });
});

test("refuses deleting a view with neither an id nor a built-in slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(views.delete(OWNER, { listId: LIST_ID })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "id", code: "required" }],
  });
});

test("refuses saving and deleting an unknown view id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const missingId = randomUUID();

  await expect(
    views.save(OWNER, { listId: LIST_ID, id: missingId, name: "Mine", chips: [] }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(views.delete(OWNER, { listId: LIST_ID, id: missingId })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

test("hides another person's views and refuses their ids", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const ownerView = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  expect(await views.list(EMPLOYEE, LIST_ID)).toEqual([]);
  await expect(
    views.save(EMPLOYEE, { listId: LIST_ID, id: ownerView.id, name: "Mine", chips: [] }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(views.delete(EMPLOYEE, { listId: LIST_ID, id: ownerView.id })).rejects.toMatchObject(
    { code: "NOT_FOUND" },
  );
  expect(await views.list(OWNER, LIST_ID)).toEqual([ownerView]);
});

test("keeps each person's views separate for the same list", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const ownerView = await views.save(OWNER, { listId: LIST_ID, name: "Owner view", chips: [] });
  const employeeView = await views.save(EMPLOYEE, {
    listId: LIST_ID,
    name: "Employee view",
    chips: [],
  });

  expect(await views.list(OWNER, LIST_ID)).toEqual([ownerView]);
  expect(await views.list(EMPLOYEE, LIST_ID)).toEqual([employeeView]);
});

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
    name: "My planned",
    hidden: true,
    chips: null,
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
    ];
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    }
  },
);

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
