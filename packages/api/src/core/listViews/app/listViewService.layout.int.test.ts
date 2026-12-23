import { expect, listViewService, OWNER, test } from "#test/support";

const LIST_ID = "jobs";
const LAYOUT = { sort: "-startDate", group: "status", columns: ["title", "status"] };

test("saves the sort, group and columns with an own view", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const views = listViewService(orm);

  const created = await views.save(OWNER, {
    listId: LIST_ID,
    name: "Mine",
    chips: [],
    layout: LAYOUT,
  });

  expect(created.layout).toEqual(LAYOUT);
  expect(await views.list(OWNER, LIST_ID)).toEqual([created]);
});

test("keeps the saved layout when a save leaves it out", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const views = listViewService(orm);
  const view = { listId: LIST_ID, name: "Mine", chips: [] };
  const { id } = await views.save(OWNER, { ...view, layout: LAYOUT });

  const renamed = await views.save(OWNER, { ...view, id, name: "Renamed" });

  expect(renamed).toMatchObject({ name: "Renamed", layout: LAYOUT });
});

test("replaces the saved layout, clearing what the new one leaves empty", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const views = listViewService(orm);
  const view = { listId: LIST_ID, name: "Mine", chips: [] };
  const { id } = await views.save(OWNER, { ...view, layout: LAYOUT });

  const updated = await views.save(OWNER, { ...view, id, layout: { sort: "" } });

  expect(updated.layout).toEqual({ sort: "", group: null, columns: null });
});

test("shows no layout for a view saved without one", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  const created = await listViewService(orm).save(OWNER, {
    listId: LIST_ID,
    name: "Mine",
    chips: [],
  });

  expect(created.layout).toBeNull();
});

test("hiding a module view drops its saved layout", async ({ orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const views = listViewService(orm);
  const builtIn = "planned";
  await views.save(OWNER, { listId: LIST_ID, builtIn, name: "Plan", chips: [], layout: LAYOUT });

  const { listView } = await views.delete(OWNER, { listId: LIST_ID, builtIn });

  expect(listView).toMatchObject({ builtIn, hidden: true, layout: null });
});

test.for([
  { reason: "a sort that is not text", layout: { sort: 1 }, code: "invalid" },
  { reason: "text the database cannot store", layout: { group: "a\0" }, code: "invalid" },
  { reason: "columns that are not a list", layout: { columns: "title" }, code: "invalid" },
  {
    reason: "more than 64 KiB",
    layout: { columns: Array.from({ length: 100 }, () => "a".repeat(1000)) },
    code: "too_long",
  },
])("refuses a layout with $reason", async ({ layout, code }, { orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  await expect(
    listViewService(orm).save(OWNER, { listId: LIST_ID, name: "Mine", chips: [], layout }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", fieldErrors: [{ field: "layout", code }] });
});
