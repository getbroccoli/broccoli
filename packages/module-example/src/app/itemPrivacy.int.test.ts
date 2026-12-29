import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  assetRecordType,
  assetPages,
  expect,
  ITEM_TYPE,
  privateItems,
  seedAsset,
  seedItem,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

test("hides a report's unshared item from their manager wherever items are read", async ({
  orm,
  seed,
}) => {
  const { registry, manager, shared } = await privateItems(orm, seed);

  const seen = await seenBy(registry, manager);

  expect(seen).toEqual(seeing([shared]));
});

test("shows the manager a report's item once it is shared", async ({ orm, seed }) => {
  const { registry, manager, shared, unshared, setShared } = await privateItems(orm, seed);

  await setShared(unshared, "true");

  expect(await seenBy(registry, manager)).toEqual(seeing([shared, unshared]));
});

test("shows an unshared item to its assignee holding Item owner", async ({ orm, seed }) => {
  const { registry, assignee, shared, unshared } = await privateItems(orm, seed);

  expect(await seenBy(registry, assignee)).toEqual(seeing([shared, unshared]));
});

test("hides an unshared item from a colleague holding Item owner", async ({ orm, seed }) => {
  const { registry, colleague } = await privateItems(orm, seed);

  expect(await seenBy(registry, colleague)).toEqual(seeing([]));
});

test("clearing an assignee keeps an unshared item hidden from other employees", async ({
  orm,
  seed,
}) => {
  const { registry, owner, unshared, employeeGrants } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);
  const employee = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: employeeGrants,
  });
  const sharedUnassigned = await seedItem(orm, { reference: "Common plan", assigneeId: null });

  await service.call(owner, {
    action: "acme.example.updateItem",
    values: { itemId: unshared, assignee: null },
  });

  const rows = await registry[ITEM_TYPE].port!.read(owner, [unshared]);
  expect(rows.get(unshared)?.values).toMatchObject({ assignee: null });
  expect(await seenBy(registry, employee)).toEqual(seeing([sharedUnassigned]));
});

test("hides an unshared item from a coordinator who reads every item", async ({ orm, seed }) => {
  const { registry, coordinator, shared } = await privateItems(orm, seed);

  expect(await seenBy(registry, coordinator)).toEqual(seeing([shared]));
});

test("a Coordinator can change points on a shared item but not on an unshared item", async ({
  orm,
  seed,
}) => {
  const { coordinator, shared, unshared, registry } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);
  const updatePoints = (itemId: string) =>
    service.call(coordinator, {
      action: "acme.example.updateItem",
      values: { itemId, points: 3 },
    });

  await updatePoints(shared);
  await expect(updatePoints(unshared)).rejects.toMatchObject({ code: "NOT_FOUND" });

  const rows = await registry[ITEM_TYPE].port!.read(SYSTEM, [shared, unshared]);
  expect(rows.get(shared)?.values).toMatchObject({ points: 3 });
  expect(rows.get(unshared)?.values).toMatchObject({ points: null });
});

test("shows an unshared item to the owner and to Broccoli itself", async ({ orm, seed }) => {
  const { registry, owner, shared, unshared } = await privateItems(orm, seed);

  expect(await seenBy(registry, owner)).toEqual(seeing([shared, unshared]));
  expect(await seenBy(registry, SYSTEM)).toEqual(seeing([shared, unshared]));
});

test("hides an item with an unknown shared value from the manager but not from the owner", async ({
  orm,
  seed,
}) => {
  const { registry, manager, owner, shared, unshared, setShared } = await privateItems(orm, seed);

  await setShared(shared, "mystery");

  expect(await seenBy(registry, manager)).toEqual(seeing([]));
  expect(await seenBy(registry, owner)).toEqual(seeing([shared, unshared]));
});

test("sums an asset's points only over the items the manager may read", async ({ orm, seed }) => {
  const { employeeGrants, managerId, reportId } = await privateItems(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van" });
  await seedItem(orm, {
    reference: "A",
    assetId,
    assigneeId: reportId,
    points: 5,
    shared: "false",
  });
  await seedItem(orm, { reference: "B", assetId, assigneeId: reportId, points: 3 });
  const manager = signedIn(orm, {
    employeeId: managerId,
    grants: [...employeeGrants, readAssets],
  });

  const read = await assetRecordType(orm).port!.read(manager, [assetId]);

  expect(read.get(assetId)?.values).toMatchObject({ pointsTotal: 3 });
});

const readAssets = {
  key: "acme.example.asset.read.all",
  object: "acme.example.asset",
  actions: ["read"],
  scope: "all",
} as const;

/** What each item read path shows the caller of the fixture's items, all titled "… plan" and planned. */
async function seenBy(registry: RecordTypeRegistry, ctx: SecurityContext) {
  const port = registry[ITEM_TYPE]!.port!;
  const all = (await port.list(SYSTEM, {})).edges.map(({ node }) => node.id);
  const idsOf = (page: Awaited<ReturnType<typeof port.list>>) =>
    page.edges.map(({ node }) => node.id).sort();
  return {
    list: idsOf(await port.list(ctx, {})),
    search: idsOf(await port.list(ctx, { search: "plan" })),
    titleContains: idsOf(await port.list(ctx, { titleContains: "plan" })),
    count: await port.count!(ctx, {}),
    groups: await port.groups!(ctx, { field: "status" }),
    read: [...(await port.read(ctx, all)).keys()].sort(),
  };
}

/** What `seenBy` returns for a caller who sees exactly these items. */
function seeing(ids: readonly string[]) {
  const sorted = [...ids].sort();
  return {
    list: sorted,
    search: sorted,
    titleContains: sorted,
    count: ids.length,
    groups: ids.length === 0 ? [] : [{ value: "planned", count: ids.length }],
    read: sorted,
  };
}
