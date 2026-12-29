import { EMPLOYEE, expect, listViewService, OWNER, test, type TestSeed } from "#test/support";

import { listViews } from "../db";

const LIST_ID = "jobs";
const OWN_CHIP = { field: "status", operator: "isAnyOf", value: ["planned"] };

test("appends new own views after the existing ones", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);

  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });

  expect(first.position).toBe(1);
  expect(second.position).toBe(2);
  expect(await views.list(OWNER, LIST_ID)).toEqual([first, second]);
});

test("appends a new own view after the maximum position when a position gap exists", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const middle = await views.save(OWNER, { listId: LIST_ID, name: "Middle", chips: [] });
  const last = await views.save(OWNER, { listId: LIST_ID, name: "Last", chips: [] });
  await views.delete(OWNER, { listId: LIST_ID, id: middle.id });

  const appended = await views.save(OWNER, { listId: LIST_ID, name: "Appended", chips: [] });

  expect(appended.position).toBe(4);
  expect((await views.list(OWNER, LIST_ID)).map(({ id }) => id)).toEqual([
    first.id,
    last.id,
    appended.id,
  ]);
});

test("keeps an own view's position when its name and chips are saved by id", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const second = await views.save(OWNER, { listId: LIST_ID, name: "Second", chips: [] });

  const updated = await views.save(OWNER, {
    listId: LIST_ID,
    id: first.id,
    name: "Renamed",
    chips: [OWN_CHIP],
  });

  expect(updated.position).toBe(1);
  expect(await views.list(OWNER, LIST_ID)).toEqual([updated, second]);
});

test("appends a new built-in row after existing rows", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  const edited = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [],
  });

  expect(edited.position).toBe(2);
  expect(await views.list(OWNER, LIST_ID)).toEqual([own, edited]);
});

test("keeps a built-in row's position when it is edited again", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [],
  });

  const updated = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "Renamed planned",
    chips: [OWN_CHIP],
  });

  expect(updated.position).toBe(2);
  expect(await views.list(OWNER, LIST_ID)).toEqual([own, updated]);
});

test("keeps a built-in row's position when it is hidden", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  const edited = await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [OWN_CHIP],
  });

  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  expect(hidden.position).toBe(edited.position);
  expect(await views.list(OWNER, LIST_ID)).toEqual([own, hidden]);
});

test("appends a hidden built-in row when hiding a built-in with no row", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });

  const hidden = (await views.delete(OWNER, { listId: LIST_ID, builtIn: "planned-jobs" }))
    .listView!;

  expect(hidden.position).toBe(2);
  expect(await views.list(OWNER, LIST_ID)).toEqual([own, hidden]);
});

test("preserves the remaining relative order when a view is deleted", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const first = await views.save(OWNER, { listId: LIST_ID, name: "First", chips: [] });
  const middle = await views.save(OWNER, { listId: LIST_ID, name: "Middle", chips: [] });
  const last = await views.save(OWNER, { listId: LIST_ID, name: "Last", chips: [] });

  await views.delete(OWNER, { listId: LIST_ID, id: middle.id });

  expect(await views.list(OWNER, LIST_ID)).toEqual([first, last]);
});

test("keeps own views and their positions when built-in views are restored", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  await views.save(OWNER, {
    listId: LIST_ID,
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [],
  });
  const own = await views.save(OWNER, { listId: LIST_ID, name: "Mine", chips: [] });
  await views.delete(OWNER, { listId: LIST_ID, builtIn: "archived-view" });

  await views.restoreBuiltIns(OWNER, LIST_ID);

  expect(await views.list(OWNER, LIST_ID)).toEqual([own]);
  expect(own.position).toBe(2);
});

test("orders rows with equal or defaulted positions by creation time then id", async ({
  orm,
  seed,
}) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const userId = OWNER.user!.userId;
  await orm.insert(listViews).values([
    {
      id: "00000000-0000-0000-0000-000000000002",
      userId,
      listId: LIST_ID,
      builtIn: null,
      name: "Later id",
      hidden: false,
      chips: [],
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: "00000000-0000-0000-0000-000000000001",
      userId,
      listId: LIST_ID,
      builtIn: null,
      name: "Earlier id",
      hidden: false,
      chips: [],
      position: 0,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: "00000000-0000-0000-0000-000000000003",
      userId,
      listId: LIST_ID,
      builtIn: null,
      name: "Earlier time",
      hidden: false,
      chips: [],
      createdAt: new Date("2025-12-31T23:59:59Z"),
    },
  ]);

  const rows = await views.list(OWNER, LIST_ID);

  expect(rows.map(({ id }) => id)).toEqual([
    "00000000-0000-0000-0000-000000000003",
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
  ]);
  expect(rows.map(({ position }) => position)).toEqual([0, 0, 0]);
});

test("lists another person's saved row positions separately", async ({ orm, seed }) => {
  await seedPeople(seed);
  const views = listViewService(orm);
  const ownerView = await views.save(OWNER, { listId: LIST_ID, name: "Owner", chips: [] });
  const employeeView = await views.save(EMPLOYEE, { listId: LIST_ID, name: "Employee", chips: [] });

  expect(ownerView.position).toBe(1);
  expect(employeeView.position).toBe(1);
});

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
