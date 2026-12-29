import { randomUUID } from "node:crypto";

import { EMPLOYEE, expect, listViewService, OWNER, test, type TestSeed } from "#test/support";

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

async function seedPeople(seed: TestSeed) {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  await seed.user({ id: EMPLOYEE.user!.userId, email: "user@example.com" });
}
