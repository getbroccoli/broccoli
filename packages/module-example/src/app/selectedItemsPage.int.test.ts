import type { Orm } from "@getbroccoli/sdk/db";
import { assetPages, expect, seedItem, signedIn, test, type TestSeed } from "#test/support";

test("lists the ticked items in the order they were ticked", async ({ orm, seed }) => {
  const { service, coordinator, ids } = await selectedItems(orm, seed);
  const [a, b, c] = ids;

  const page = await service.open(coordinator, `/items/selected/${c},${a},${b}`);

  expect(page?.state.route).toEqual({
    items: [
      { id: c, title: "C-3" },
      { id: a, title: "C-1" },
      { id: b, title: "C-2" },
    ],
  });
});

test("lists an item ticked twice once", async ({ orm, seed }) => {
  const { service, coordinator, ids } = await selectedItems(orm, seed);
  const [a] = ids;

  const page = await service.open(coordinator, `/items/selected/${a},${a}`);

  expect(page?.state.route).toEqual({ items: [{ id: a, title: "C-1" }] });
});

test("opens nothing when one ticked item is hidden from the viewer or does not exist", async ({
  orm,
  seed,
}) => {
  const { service, coordinator, ids } = await selectedItems(orm, seed);
  const other = await seed.employee();
  const unshared = await seedItem(orm, { reference: "C-9", assigneeId: other.id, shared: "false" });
  const unknown = "00000000-0000-4000-8000-000000000001";

  expect(
    await service.open(coordinator, `/items/selected/${ids.join(",")},${unshared}`),
  ).toBeNull();
  expect(await service.open(coordinator, `/items/selected/${ids.join(",")},${unknown}`)).toBeNull();
  expect(await service.open(coordinator, `/items/selected/${ids.join(",")},not-an-id`)).toBeNull();
});

test("opens nothing for a viewer who reads none of the items", async ({ orm, seed }) => {
  const { service, ids } = await selectedItems(orm, seed);
  const stranger = signedIn(orm, { employeeId: (await seed.employee()).id, grants: [] });

  expect(await service.open(stranger, `/items/selected/${ids.join(",")}`)).toBeNull();
});

async function selectedItems(orm: Orm, seed: TestSeed) {
  const { service, grantsOf } = assetPages(orm, seed);
  const ben = await seed.employee();
  const ids = [
    await seedItem(orm, { reference: "C-1" }),
    await seedItem(orm, { reference: "C-2" }),
    await seedItem(orm, { reference: "C-3" }),
  ];
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });
  return { service, coordinator, ids };
}
