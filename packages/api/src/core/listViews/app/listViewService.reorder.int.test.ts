import { randomUUID } from "node:crypto";

import { EMPLOYEE, expect, listViewService, OWNER, test, type TestSeed } from "#test/support";

import { MAX_LIST_VIEWS } from "./listViewInput";

const LIST_ID = "jobs";
const OWN_CHIP = { field: "status", operator: "isAnyOf", value: ["planned"] };

test("reorders visible rows and returns all rows in the new order", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });
  const third = await views.save(OWNER, { listId: LIST_ID, name: "Third", chips: [] });

  const rows = await views.reorder(OWNER, {
    listId: LIST_ID,
    ids: [third.id, first.id, second.id],
  });

  expect(rows.map(({ id }) => id)).toEqual([third.id, first.id, second.id]);
  expect(rows.map(({ position }) => position)).toEqual([1, 2, 3]);
  expect(await views.list(OWNER, LIST_ID)).toEqual(rows);
});

test("assigns positions from one after a deleted gap", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const middle = await views.save(OWNER, { listId: LIST_ID, name: "Middle", chips: [] });
  const last = await views.save(OWNER, { listId: LIST_ID, name: "Last", chips: [] });
  await views.delete(OWNER, { listId: LIST_ID, id: middle.id });

  const rows = await views.reorder(OWNER, { listId: LIST_ID, ids: [last.id, first.id] });

  expect(rows.map(({ id }) => id)).toEqual([last.id, first.id]);
  expect(rows.map(({ position }) => position)).toEqual([1, 2]);
});

test("keeps a hidden row untouched and returns it in position order", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  const rows = await views.reorder(OWNER, { listId: LIST_ID, ids: [second.id, first.id] });

  expect(rows.map(({ id }) => id)).toEqual([second.id, first.id, hidden.id]);
  expect(rows.map(({ position }) => position)).toEqual([1, 2, 3]);
  expect(rows[2]).toMatchObject({ hidden: true, position: 3 });
});

test("accepts an edited built-in row id with own ids in tab order", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const edited = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [OWN_CHIP],
  });

  const rows = await views.reorder(OWNER, { listId: LIST_ID, ids: [edited.id, own.id] });

  expect(rows.map(({ id }) => id)).toEqual([edited.id, own.id]);
  expect(rows.map(({ position }) => position)).toEqual([1, 2]);
  expect(rows[0]).toMatchObject({ name: "My planned", chips: [OWN_CHIP] });
});

test("accepts empty ids when there are no views", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  expect(await views.reorder(OWNER, { listId: LIST_ID, ids: [] })).toEqual([]);
});

test("accepts empty ids when only hidden rows exist", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  expect(await views.reorder(OWNER, { listId: LIST_ID, ids: [] })).toEqual([hidden]);
});

test("refuses empty ids when visible rows exist", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const view = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [] }));
  expect(await views.list(OWNER, LIST_ID)).toEqual([view]);
});

test.for([
  { name: "a non-UUID id", value: "not-a-uuid" },
  { name: "an empty id", value: "" },
])("refuses $name with the invalid ids field error", async ({ value }, { orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [value] }));
});

test("refuses a duplicate id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });

  await expectInvalidIds(() =>
    views.reorder(OWNER, { listId: LIST_ID, ids: [first.id, first.id] }),
  );
  expect(await views.list(OWNER, LIST_ID)).toEqual([first, second]);
});

test("refuses more ids than the maximum number of saved views", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const ids = Array.from({ length: MAX_LIST_VIEWS + 1 }, () => randomUUID());

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids }));
});

test("refuses an unknown id", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });

  await expectInvalidIds(() =>
    views.reorder(OWNER, { listId: LIST_ID, ids: [first.id, randomUUID()] }),
  );
  expect(await views.list(OWNER, LIST_ID)).toEqual([first, second]);
});

test("refuses another person's view id with the same invalid ids error", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const employeeView = await views.save(EMPLOYEE, {
    listId: LIST_ID,
    name: "Employee view",
    chips: [],
  });

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [employeeView.id] }));
  expect(await views.list(OWNER, LIST_ID)).toEqual([own]);
  expect(await views.list(EMPLOYEE, LIST_ID)).toEqual([employeeView]);
});

test("refuses a view id from another list of the same person", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const jobsView = await views.save(OWNER, { listId: LIST_ID, name: "Jobs view", chips: [] });
  const peopleView = await views.save(OWNER, { listId: "people", name: "People view", chips: [] });

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [peopleView.id] }));
  expect(await views.list(OWNER, LIST_ID)).toEqual([jobsView]);
  expect(await views.list(OWNER, "people")).toEqual([peopleView]);
});

test("refuses a hidden row id when a visible row exists", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [hidden.id] }));
  expect(await views.list(OWNER, LIST_ID)).toEqual([own, hidden]);
});

test("refuses when a visible row is missing from ids", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });

  await expectInvalidIds(() => views.reorder(OWNER, { listId: LIST_ID, ids: [first.id] }));
  expect(await views.list(OWNER, LIST_ID)).toEqual([first, second]);
});

test("returns only the signed-in person's rows when another person has rows for the list", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  await views.save(EMPLOYEE, { listId: LIST_ID, name: "Employee view", chips: [] });

  const rows = await views.reorder(OWNER, { listId: LIST_ID, ids: [own.id] });

  expect(rows.map(({ id }) => id)).toEqual([own.id]);
});

test("keeps another person's same-list order untouched", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });
  const employeeFirst = await views.save(EMPLOYEE, {
    listId: LIST_ID,
    name: "Employee first",
    chips: [],
  });
  const employeeSecond = await views.save(EMPLOYEE, {
    listId: LIST_ID,
    name: "Employee second",
    chips: [],
  });

  await views.reorder(OWNER, { listId: LIST_ID, ids: [second.id, first.id] });

  expect(await views.list(OWNER, LIST_ID)).toMatchObject([
    { id: second.id, position: 1 },
    { id: first.id, position: 2 },
  ]);
  expect(await views.list(EMPLOYEE, LIST_ID)).toEqual([employeeFirst, employeeSecond]);
});

test("keeps one list's order independent of another list for the same person", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const jobsFirst = await views.save(OWNER, { listId: LIST_ID, name: "Jobs first", chips: [] });
  const jobsSecond = await views.save(OWNER, { listId: LIST_ID, name: "Jobs second", chips: [] });
  const peopleFirst = await views.save(OWNER, {
    listId: "people",
    name: "People first",
    chips: [],
  });
  const peopleSecond = await views.save(OWNER, {
    listId: "people",
    name: "People second",
    chips: [],
  });

  await views.reorder(OWNER, { listId: LIST_ID, ids: [jobsSecond.id, jobsFirst.id] });

  expect(await views.list(OWNER, "people")).toEqual([peopleFirst, peopleSecond]);
});

test("keeps the new order when a view is saved after reordering", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });
  const third = await views.save(OWNER, { listId: LIST_ID, name: "Third", chips: [] });
  await views.reorder(OWNER, { listId: LIST_ID, ids: [third.id, first.id, second.id] });

  const updated = await views.save(OWNER, {
    listId: LIST_ID,
    id: first.id,
    name: "Renamed",
    chips: [OWN_CHIP],
  });

  expect(await views.list(OWNER, LIST_ID)).toMatchObject([
    { id: third.id, position: 1 },
    { id: updated.id, position: 2, name: "Renamed", chips: [OWN_CHIP] },
    { id: second.id, position: 3 },
  ]);
});

test("keeps saved names and chips when views are reordered after saving", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, {
    listId: LIST_ID,
    name: "Mine",
    chips: [OWN_CHIP],
  });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Other", chips: [] });

  const rows = await views.reorder(OWNER, { listId: LIST_ID, ids: [second.id, first.id] });

  expect(rows[1]).toMatchObject({ id: first.id, name: "Mine", chips: [OWN_CHIP] });
});

async function expectInvalidIds(call: () => Promise<unknown>) {
  await expect(call()).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "ids", code: "invalid" }],
  });
}

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
