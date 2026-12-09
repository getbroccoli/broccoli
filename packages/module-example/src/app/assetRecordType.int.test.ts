import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  assetRecordType,
  expect,
  itemRecordType,
  seedAsset,
  seedItem,
  signedIn,
  test,
} from "#test/support";

test("refuses to list assets for a caller without an asset read grant", async ({ orm }) => {
  await seedAsset(orm, { name: "Asset 1" });
  const caller = signedIn(orm, { employeeId: null, grants: [] });

  const page = assetRecordType(orm).port!.list(caller, {});

  await expect(page).rejects.toBeInstanceOf(ApplicationError);
  await expect(page).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("filters assets by a substring of the name", async ({ orm }) => {
  const match = await seedAsset(orm, { name: "Asset 1" });
  await seedAsset(orm, { name: "Equipment 2" });
  const caller = signedIn(orm, { employeeId: null, grants: [readAssets] });

  const page = await assetRecordType(orm).port!.list(caller, {
    filter: [{ field: "name", contains: "sse" }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("lists an asset's points done and in all, null points counting 0", async ({ orm }) => {
  const { asset, other, empty } = await pointedAssets(orm);

  const page = await assetRecordType(orm).port!.list(assetReader(orm), {});

  expect(page.edges.map(({ node }) => [node.id, node.values])).toEqual([
    [asset, { name: "Asset 1", pointsDone: 2, pointsTotal: 30 }],
    [other, { name: "Asset 2", pointsDone: 0, pointsTotal: 3 }],
    [empty, { name: "Asset 3", pointsDone: 0, pointsTotal: 0 }],
  ]);
});

test("reads an asset's points as the list does", async ({ orm }) => {
  const { asset, empty } = await pointedAssets(orm);

  const read = await assetRecordType(orm).port!.read(assetReader(orm), [asset, empty]);

  expect(Object.fromEntries(read)).toMatchObject({
    [asset]: { values: { name: "Asset 1", pointsDone: 2, pointsTotal: 30 } },
    [empty]: { values: { name: "Asset 3", pointsDone: 0, pointsTotal: 0 } },
  });
});

test("sums only the points of items the reader may read", async ({ orm, seed }) => {
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "I-1", assetId: asset, assigneeId: sam.id, points: 2 });
  await seedItem(orm, { reference: "I-2", assetId: asset, assigneeId: ben.id, points: 7 });
  const port = assetRecordType(orm).port!;
  const reader = signedIn(orm, {
    employeeId: sam.id,
    grants: [readAssets, { ...readItems, key: "acme.example.item.read.self", scope: "self" }],
  });

  const page = await port.list(reader, {});
  const read = await port.read(reader, [asset]);

  const points = { name: "Asset 1", pointsDone: 0, pointsTotal: 2 };
  expect(page.edges.map(({ node }) => node.values)).toEqual([points]);
  expect(read.get(asset)?.values).toEqual(points);
});

test("gives no points to a reader of assets who may read no item", async ({ orm }) => {
  const { asset } = await pointedAssets(orm);
  const reader = signedIn(orm, { employeeId: null, grants: [readAssets] });

  const read = await assetRecordType(orm).port!.read(reader, [asset]);

  expect(read.get(asset)?.values).toEqual({ name: "Asset 1", pointsDone: 0, pointsTotal: 0 });
});

test("loads an asset without points, having no reader to sum them for", async ({ orm }) => {
  const { asset } = await pointedAssets(orm);

  const loaded = await assetRecordType(orm).loadRecords([asset]);

  expect(Object.fromEntries(loaded)).toEqual({
    [asset]: { id: asset, title: "Asset 1", values: { name: "Asset 1" } },
  });
});

test("sums every listed asset's points in one more query", async ({ orm }) => {
  await pointedAssets(orm);
  const counter = queryCounter(orm);
  const port = assetRecordType(counter.orm).port!;
  const reader = assetReader(counter.orm);

  const one = await counter.count(() => port.list(reader, { first: 1 }));
  const three = await counter.count(() => port.list(reader, { first: 3 }));

  expect(three.result.edges).toHaveLength(3);
  expect(three.queries).toBe(one.queries);
});

test("gives an item's points as stored and done only when its status is done", async ({ orm }) => {
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const done = await item(orm, asset, "done", 3);
  const active = await item(orm, asset, "active", null);
  const reader = signedIn(orm, { employeeId: null, grants: [readAllItems] });

  const records = await itemRecordType(orm).port!.read(reader, [done, active]);

  expect(records.get(done)?.values).toMatchObject({ points: 3, done: true });
  expect(records.get(active)?.values).toMatchObject({ points: null, done: false });
});

const readAssets = {
  key: "acme.example.asset.read.all",
  object: "acme.example.asset",
  actions: ["read"],
  scope: "all",
} as const;
const readItems = { object: "acme.example.item", actions: ["read"] } as const;
const readAllItems = { ...readItems, key: "acme.example.item.read.all", scope: "all" } as const;

/** Reads every asset and every item, so sums count all of an asset's items. */
function assetReader(orm: Orm) {
  return signedIn(orm, { employeeId: null, grants: [readAssets, readAllItems] });
}

/** Asset 1 holds 2 of 30 points done, Asset 2 another asset's 3 open points, Asset 3 no items. */
async function pointedAssets(orm: Orm) {
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const other = await seedAsset(orm, { name: "Asset 2" });
  const empty = await seedAsset(orm, { name: "Asset 3" });
  for (const points of [1, 1, null]) await item(orm, asset, "done", points);
  for (const points of [8, 8, 5]) await item(orm, asset, "planned", points);
  for (const points of [5, 2]) await item(orm, asset, "active", points);
  await item(orm, other, "planned", 3);
  return { asset, other, empty };
}

function item(
  orm: Orm,
  assetId: string,
  status: "planned" | "active" | "done",
  points: number | null,
) {
  return seedItem(orm, { reference: `${status} ${points}`, assetId, status, points });
}
