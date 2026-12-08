import type { Orm } from "@broccoli/sdk/db";
import {
  assetPages,
  employeeRecordType,
  expect,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

async function itemPage(orm: Orm, seed: TestSeed) {
  const { service, grantsOf, bus, recordTypes } = assetPages(orm, seed);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const sam = await seed.employee({ firstName: "Samuel", lastName: "Hart" });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });
  const employee = signedIn(orm, { employeeId: sam.id, grants: grantsOf("EMPLOYEE") });
  const itemId = await seedItem(orm, { reference: "C-4", points: 8, assigneeId: sam.id });
  const records = recordsHandle(orm, { ...recordTypes, employee: employeeRecordType(orm) });
  const events: unknown[] = [];
  bus.subscribe({
    // The bus expects a promise from every handler, though this one only records the payload.
    // eslint-disable-next-line @typescript-eslint/require-await
    "acme.example.item_updated": async (payload) => {
      events.push(payload);
    },
  });
  return {
    ben,
    sam,
    itemId,
    coordinator,
    employee,
    events,
    update: (fields: object, viewer = coordinator, id = itemId) =>
      service.call(viewer, {
        action: "acme.example.updateItem",
        values: { itemId: id, ...fields },
      }),
    row: async () => (await itemRepository(orm).findByIds([itemId]))[0],
    history: async () =>
      (await records.readHistory(SYSTEM, "acme.example.Item", itemId, {})).edges.map(
        (edge) => edge.node,
      ),
  };
}

test("ticking an item records the coordinator's change to done", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ done: true });
  expect(await page.row()).toMatchObject({ status: "done" });
  expect(await page.history()).toMatchObject([
    {
      author: { kind: "SIGNED_IN_USER", id: page.coordinator.user!.userId },
      changes: [{ field: "done", oldValue: false, newValue: true }],
    },
  ]);
});

test("unticking a done item makes it active", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ done: true });
  await page.update({ done: false });
  expect(await page.row()).toMatchObject({ status: "active" });
});

test("saving points records the previous and new number", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ points: 3 });
  expect(await page.row()).toMatchObject({ points: 3 });
  expect(await page.history()).toMatchObject([
    { changes: [{ field: "points", oldValue: 8, newValue: 3 }] },
  ]);
});

test("reassigning records both labels and publishes the changed field", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ assignee: page.ben.id });
  expect(await page.row()).toMatchObject({ assigneeId: page.ben.id });
  expect(await page.history()).toMatchObject([
    {
      changes: [
        {
          field: "assignee",
          oldValue: page.sam.id,
          oldLabel: "Samuel Hart",
          newValue: page.ben.id,
          newLabel: "Ben Cole",
        },
      ],
    },
  ]);
  expect(page.events).toEqual([{ itemId: page.itemId, fields: ["assignee"] }]);
});

test("saving the active status updates the item", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ status: "active" });
  expect(await page.row()).toMatchObject({ status: "active" });
});

test("saving the same points leaves history and events empty", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ points: 8 });
  expect(await page.history()).toEqual([]);
  expect(page.events).toEqual([]);
});

test("an employee cannot change points on their own item", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await expect(page.update({ points: 3 }, page.employee)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await page.row()).toMatchObject({ points: 8 });
  expect(await page.history()).toEqual([]);
});

test("an assignee-only grant permits reassignment and refuses points by name", async ({
  orm,
  seed,
}) => {
  const page = await itemPage(orm, seed);
  const limited = signedIn(orm, {
    employeeId: page.ben.id,
    grants: [
      {
        key: "acme.example.item.read",
        object: "acme.example.item",
        actions: ["read"],
        scope: "all",
      },
      {
        key: "acme.example.item.assign",
        object: "acme.example.item",
        actions: ["update"],
        scope: "all",
        fields: ["assignee"],
      },
    ],
  });
  await expect(page.update({ points: 3 }, limited)).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "points", code: "not_allowed" }],
  });
  await page.update({ assignee: page.ben.id }, limited);
  expect(await page.row()).toMatchObject({ points: 8, assigneeId: page.ben.id });
});

test.for([
  { reason: "no field", fields: {} },
  { reason: "two fields", fields: { points: 3, done: true } },
  { reason: "an extra key", fields: { done: true, other: true } },
  { reason: "fractional points", fields: { points: 2.5 } },
  { reason: "negative points", fields: { points: -1 } },
  { reason: "an unknown status", fields: { status: "closed" } },
])("refuses $reason as invalid input", async ({ fields }, { orm, seed }) => {
  const page = await itemPage(orm, seed);
  await expect(page.update(fields)).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("missing and unreadable items give the same refusal", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const other = await seedItem(orm, { reference: "C-5", assigneeId: page.ben.id });
  const unknown = "00000000-0000-4000-8000-000000000001";
  const refusal = { code: "NOT_FOUND", message: "There is no such item." };
  await expect(page.update({ points: 3 }, page.employee, unknown)).rejects.toMatchObject(refusal);
  await expect(page.update({ points: 3 }, page.employee, other)).rejects.toMatchObject(refusal);
});
