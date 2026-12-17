import type { Orm } from "@getbroccoli/sdk/db";
import {
  assetPages,
  employeeRecordType,
  expect,
  recordsHandle,
  seedAsset,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("ticking an item records the coordinator's change to done", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ done: true });
  expect(await page.row()).toMatchObject({ status: "done" });
  expect(await page.history()).toMatchObject([
    {
      author: { kind: "SIGNED_IN_USER", id: page.coordinator.user!.userId },
      changes: [{ field: "done", oldValue: "false", newValue: "true" }],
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
    { changes: [{ field: "points", oldValue: "8", newValue: "3" }] },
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

test.for([{ points: 3 }, { members: [] }, { asset: null }])(
  "an employee is refused before their item is looked up when saving %o",
  async (fields, { orm, seed }) => {
    const page = await itemPage(orm, seed);
    const unknown = "00000000-0000-4000-8000-000000000001";
    await expect(page.update(fields, page.employee, unknown)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

test("missing and unreadable items give the same refusal", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  // May update every item but reads only their own, so another's item is out of reach.
  const ownReader = signedIn(orm, {
    employeeId: page.sam.id,
    grants: [
      { key: "read.self", object: "acme.example.item", actions: ["read"], scope: "self" },
      { key: "update.all", object: "acme.example.item", actions: ["update"], scope: "all" },
    ],
  });
  const other = await seedItem(orm, { reference: "C-5", assigneeId: page.ben.id });
  const unknown = "00000000-0000-4000-8000-000000000001";
  const refusal = { code: "NOT_FOUND", message: "There is no such item." };
  await expect(page.update({ points: 3 }, ownReader, unknown)).rejects.toMatchObject(refusal);
  await expect(page.update({ points: 3 }, ownReader, other)).rejects.toMatchObject(refusal);
});

test("adding members records one line per added person", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await page.update({ members: [page.ben.id, page.sam.id] });
  expect(await page.row()).toMatchObject({ memberIds: [page.ben.id, page.sam.id] });
  expect(await page.history()).toMatchObject([
    {
      changes: [
        { field: "members", oldValue: null, newValue: page.ben.id, newLabel: "Ben Cole" },
        { field: "members", oldValue: null, newValue: page.sam.id, newLabel: "Samuel Hart" },
      ],
    },
  ]);
  expect(page.events).toEqual([{ itemId: page.itemId, fields: ["members"] }]);
});

test("replacing members records who was removed and who was added", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const dee = await seed.employee({ firstName: "Dee", lastName: "Moss" });
  const itemId = await seedItem(orm, { reference: "C-5", memberIds: [page.ben.id, page.sam.id] });
  await page.update({ members: [page.sam.id, dee.id] }, page.coordinator, itemId);
  expect(await page.row(itemId)).toMatchObject({ memberIds: [page.sam.id, dee.id] });
  expect(await page.history(itemId)).toMatchObject([
    {
      changes: [
        { field: "members", oldValue: page.ben.id, oldLabel: "Ben Cole", newValue: null },
        { field: "members", oldValue: null, newValue: dee.id, newLabel: "Dee Moss" },
      ],
    },
  ]);
});

test("saving the same members in another order writes nothing", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const itemId = await seedItem(orm, { reference: "C-5", memberIds: [page.ben.id, page.sam.id] });
  await page.update({ members: [page.sam.id, page.ben.id] }, page.coordinator, itemId);
  expect(await page.row(itemId)).toMatchObject({ memberIds: [page.ben.id, page.sam.id] });
  expect(await page.history(itemId)).toEqual([]);
  expect(page.events).toEqual([]);
});

test.for([
  { reason: "a duplicate person", members: (ids: string[]) => [ids[0], ids[0]] },
  { reason: "a person that is not a uuid", members: () => ["ben"] },
  {
    reason: "more than 100 people",
    members: () =>
      Array.from(
        { length: 101 },
        (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      ),
  },
])("refuses $reason in members, leaving them unchanged", async ({ members }, { orm, seed }) => {
  const page = await itemPage(orm, seed);
  const itemId = await seedItem(orm, { reference: "C-5", memberIds: [page.ben.id] });
  const refusal = page.update({ members: members([page.sam.id]) }, page.coordinator, itemId);
  await expect(refusal).rejects.toMatchObject({ code: "INVALID_INPUT" });
  await expect(refusal).rejects.not.toMatchObject({ fieldErrors: [{ code: "not_found" }] });
  expect(await page.row(itemId)).toMatchObject({ memberIds: [page.ben.id] });
  expect(await page.history(itemId)).toEqual([]);
});

test("refuses members naming no employee", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const unknown = "00000000-0000-4000-8000-000000000001";
  await expect(page.update({ members: [page.ben.id, unknown] })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "members", code: "not_found" }],
  });
  expect(await page.row()).toMatchObject({ memberIds: [] });
  expect(await page.history()).toEqual([]);
});

test("adding a member keeps a stored member that names no employee", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const gone = "00000000-0000-4000-8000-000000000001";
  const itemId = await seedItem(orm, { reference: "C-5", memberIds: [gone] });
  await page.update({ members: [gone, page.ben.id] }, page.coordinator, itemId);
  expect(await page.row(itemId)).toMatchObject({ memberIds: [gone, page.ben.id] });
  expect(await page.history(itemId)).toMatchObject([
    {
      changes: [{ field: "members", oldValue: null, newValue: page.ben.id, newLabel: "Ben Cole" }],
    },
  ]);
});

test("refuses members sent with another field", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  await expect(page.update({ members: [page.ben.id], points: 3 })).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
});

test("picking another asset records both names and publishes the changed field", async ({
  orm,
  seed,
}) => {
  const page = await itemPage(orm, seed);
  const north = await seedAsset(orm, { name: "North yard" });
  const south = await seedAsset(orm, { name: "South yard" });
  const itemId = await seedItem(orm, { reference: "C-5", assetId: north });
  await page.update({ asset: south }, page.coordinator, itemId);
  expect(await page.row(itemId)).toMatchObject({ assetId: south });
  expect(await page.history(itemId)).toMatchObject([
    {
      changes: [
        {
          field: "asset",
          oldValue: north,
          oldLabel: "North yard",
          newValue: south,
          newLabel: "South yard",
        },
      ],
    },
  ]);
  expect(page.events).toEqual([{ itemId, fields: ["asset"] }]);
});

test("clearing the asset records the old name", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  const north = await seedAsset(orm, { name: "North yard" });
  const itemId = await seedItem(orm, { reference: "C-5", assetId: north });
  await page.update({ asset: null }, page.coordinator, itemId);
  expect(await page.row(itemId)).toMatchObject({ assetId: null });
  expect(await page.history(itemId)).toMatchObject([
    { changes: [{ field: "asset", oldValue: north, oldLabel: "North yard", newValue: null }] },
  ]);
});

test("unknown and unreadable assets give the same refusal", async ({ orm, seed }) => {
  const page = await itemPage(orm, seed);
  // May update every item but reads no assets.
  const itemUpdater = signedIn(orm, {
    employeeId: page.ben.id,
    grants: [
      {
        key: "item.all",
        object: "acme.example.item",
        actions: ["read", "update"],
        scope: "all",
        fields: ["asset"],
      },
    ],
  });
  const north = await seedAsset(orm, { name: "North yard" });
  const unknown = "00000000-0000-4000-8000-000000000001";
  const refusal = { code: "INVALID_INPUT", fieldErrors: [{ field: "asset", code: "not_found" }] };
  await expect(page.update({ asset: unknown }, itemUpdater)).rejects.toMatchObject(refusal);
  await expect(page.update({ asset: north }, itemUpdater)).rejects.toMatchObject(refusal);
  expect(await page.row()).toMatchObject({ assetId: null });
  expect(await page.history()).toEqual([]);
});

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
    row: async (id = itemId) => (await itemRepository(orm).findByIds([id]))[0],
    history: async (id = itemId) =>
      (await records.readHistory(SYSTEM, "acme.example.Item", id, {})).edges.map(
        (edge) => edge.node,
      ),
  };
}
