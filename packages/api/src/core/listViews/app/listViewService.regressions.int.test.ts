import { EMPLOYEE, expect, listViewService, OWNER, test, type TestSeed } from "#test/support";

const LIST_ID = "jobs";

test.for([
  { name: "a NUL", value: "A\u0000B" },
  { name: "a lone surrogate", value: "A\uD800B" },
])("refuses a view name containing $name as invalid", async ({ value }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: value, chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "invalid" }],
  });
});

test.for([
  {
    name: "a NUL in a chip field",
    chips: [{ field: "status\u0000", operator: "isAnyOf", value: ["planned"] }],
  },
  {
    name: "a lone surrogate in a chip field",
    chips: [{ field: "status\uD800", operator: "isAnyOf", value: ["planned"] }],
  },
  {
    name: "a NUL in a chip list value",
    chips: [{ field: "labels", operator: "notAnyOf", value: ["a\u0000b"] }],
  },
  {
    name: "a lone surrogate in a chip list value",
    chips: [{ field: "labels", operator: "notAnyOf", value: ["a\uD800b"] }],
  },
  {
    name: "a NUL in a chip string value",
    chips: [{ field: "reference", operator: "is", value: "a\u0000b" }],
  },
  {
    name: "a lone surrogate in a chip string value",
    chips: [{ field: "reference", operator: "is", value: "a\uD800b" }],
  },
])("refuses chips with $name as invalid", async ({ chips }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(views.save(OWNER, { listId: LIST_ID, name: "Mine", chips })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "chips", code: "invalid" }],
  });
});

test.for([
  { name: "an empty", value: "" },
  { name: "a NUL", value: "jobs\u0000" },
  { name: "a whitespace-leading", value: " jobs" },
  { name: "a control-character", value: "jobs\n" },
])("refuses $name list id on every list view method", async ({ value }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const calls = [
    () => views.list(OWNER, value),
    () => views.save(OWNER, { listId: value, name: "Mine", chips: [] }),
    () => views.delete(OWNER, { listId: value, builtIn: "planned-jobs" }),
    () => views.restoreBuiltIns(OWNER, value),
    () => views.reorder(OWNER, { listId: value, ids: [] }),
  ];

  for (const call of calls) {
    await expect(call()).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "listId", code: "invalid" }],
    });
  }
});

test.for([
  { name: "an empty", value: "" },
  { name: "a whitespace", value: " " },
  { name: "a NUL", value: "planned\u0000" },
  { name: "a non-slug", value: "My built-in" },
])("refuses $name built-in slug on save and delete", async ({ value }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const calls = [
    () => views.save(OWNER, { listId: LIST_ID, builtIn: value, name: "Mine", chips: [] }),
    () => views.delete(OWNER, { listId: LIST_ID, builtIn: value }),
  ];

  for (const call of calls) {
    await expect(call()).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "builtIn", code: "invalid" }],
    });
  }
});

test("accepts a valid list id and built-in slug", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const saved = await views.save(OWNER, {
    listId: "jobs",
    builtIn: "planned-jobs",
    name: "Mine",
    chips: [],
  });

  expect(saved).toMatchObject({ listId: "jobs", builtIn: "planned-jobs", hidden: false });
  expect(await views.list(OWNER, "jobs")).toEqual([saved]);
  const hidden = await views.delete(OWNER, { listId: "jobs", builtIn: "planned-jobs" });
  expect(hidden.listView).toMatchObject({ id: saved.id, builtIn: "planned-jobs", hidden: true });
  expect(await views.restoreBuiltIns(OWNER, "jobs")).toEqual([saved.id]);
});

test("refuses deleting a hidden built-in view by id and keeps it hidden", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  await expect(views.delete(OWNER, { listId: LIST_ID, id: hidden.id })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "id", code: "invalid" }],
  });
  expect(await views.list(OWNER, LIST_ID)).toEqual([hidden]);
  const deletedBySlug = await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" });
  expect(deletedBySlug).toEqual({ deletedViewId: null, listView: hidden });
});

test("still deletes an own view by id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  expect(own.builtIn).toBeNull();
  expect(await views.delete(OWNER, { listId: LIST_ID, id: own.id })).toEqual({
    deletedViewId: own.id,
    listView: null,
  });
  expect(await views.list(OWNER, LIST_ID)).toEqual([]);
});

test("concurrent first saves of one built-in slug resolve with one row", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const input = { listId: LIST_ID, builtIn: "new-slug", name: "Mine", chips: [] };

  const saved = await Promise.all([views.save(OWNER, input), views.save(OWNER, input)]);
  const rows = await views.list(OWNER, LIST_ID);

  expect(rows).toHaveLength(1);
  expect(rows[0]).toEqual(saved[1]);
  expect(rows[0]).toMatchObject({
    listId: LIST_ID,
    builtIn: "new-slug",
    name: "Mine",
    hidden: false,
    chips: [],
  });
});

test("concurrent first hides of one built-in slug resolve with one hidden row", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const input = { listId: LIST_ID, builtIn: "hide-me" };

  const results = await Promise.all([views.delete(OWNER, input), views.delete(OWNER, input)]);
  const rows = await views.list(OWNER, LIST_ID);

  expect(results[0].deletedViewId).toBeNull();
  expect(results[1].deletedViewId).toBeNull();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toEqual(results[1].listView);
  expect(rows[0]).toMatchObject({
    listId: LIST_ID,
    builtIn: "hide-me",
    name: null,
    hidden: true,
    chips: null,
  });
});

test.for([
  {
    name: "a NUL in the date start",
    chips: [{ field: "date", operator: "between", value: ["2026-01-01\u0000", "2026-01-02"] }],
  },
  {
    name: "a lone surrogate in the date end",
    chips: [{ field: "date", operator: "between", value: ["2026-01-01", "2026-01-02\uD800"] }],
  },
  {
    name: "a NUL in the number start",
    chips: [{ field: "number", operator: "between", value: ["1\u0000", 2] }],
  },
  {
    name: "a lone surrogate in the number start",
    chips: [{ field: "number", operator: "between", value: ["a\uD800b", 2] }],
  },
])("refuses range chips with $name as invalid", async ({ chips }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(views.save(OWNER, { listId: LIST_ID, name: "Mine", chips })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "chips", code: "invalid" }],
  });
});

test("refuses a list id over 512 UTF-8 bytes", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  await expect(
    views.save(OWNER, { listId: "é".repeat(300), name: "Mine", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "listId", code: "invalid" }],
  });
});

test("refuses chips whose serialized JSON is over 64 KiB", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const chips = [
    {
      field: "labels",
      operator: "notAnyOf",
      value: Array.from({ length: 100 }, () => "x".repeat(1000)),
    },
  ];

  await expect(views.save(OWNER, { listId: LIST_ID, name: "Mine", chips })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "chips", code: "too_long" }],
  });
});

test("still saves normal chips after the size check", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const chips = [{ field: "status", operator: "isAnyOf", value: ["planned"] }];

  const saved = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips });

  expect(saved.chips).toEqual(chips);
});

test("accepts 100 saved views for one person and list and refuses the 101st", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  for (let index = 0; index < 100; index++) {
    await views.save(OWNER, { listId: LIST_ID, name: `View ${index}`, chips: [] });
  }

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: "View 100", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "listId", code: "too_many" }],
  });
  expect(await views.list(OWNER, LIST_ID)).toHaveLength(100);
});

test("counts a hidden built-in row toward the 100 saved views budget", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  for (let index = 0; index < 99; index++) {
    await views.save(OWNER, { listId: LIST_ID, name: `View ${index}`, chips: [] });
  }
  await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" });

  await expect(
    views.save(OWNER, { listId: LIST_ID, name: "View 99", chips: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "listId", code: "too_many" }],
  });
  expect(await views.list(OWNER, LIST_ID)).toHaveLength(100);
});

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
