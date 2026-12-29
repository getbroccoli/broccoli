import { expect, handOut, inventory, test } from "#test/support";

test("opens the ticked assets in the order they were ticked", async ({ orm, seed }) => {
  const { service, as, addAsset } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const aeron = await addAsset(manager, { name: "Aeron" });
  const mac = await addAsset(manager, { name: "MacBook Pro 14" });
  const second = await addAsset(manager, { name: "Aeron" });

  const page = await service.open(manager, `/inventory/labels/${second.id},${aeron.id},${mac.id}`);

  expect(page?.state.route).toEqual({
    assets: [
      { id: second.id, title: `Aeron · ${second.tag}` },
      { id: aeron.id, title: `Aeron · ${aeron.tag}` },
      { id: mac.id, title: `MacBook Pro 14 · ${mac.tag}` },
    ],
  });
});

test("opens one asset from its own page", async ({ orm, seed }) => {
  const { service, as, addAsset } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager, { name: "MacBook Pro 14" });

  const page = await service.open(manager, `/inventory/labels/${asset.id}`);

  expect(page?.state.route).toEqual({
    assets: [{ id: asset.id, title: `MacBook Pro 14 · ${asset.tag}` }],
  });
});

test("opens nothing for more than 100 assets", async ({ orm, seed }) => {
  const { service, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const ids = Array.from(
    { length: 101 },
    (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );

  expect(await service.open(manager, `/inventory/labels/${ids.join(",")}`)).toBeNull();
});

test("opens nothing when any id is unknown, malformed or too long", async ({ orm, seed }) => {
  const { service, as, addAsset } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager, { name: "Aeron" });
  const unknown = "00000000-0000-4000-8000-000000000099";

  expect(await service.open(manager, `/inventory/labels/${asset.id},${unknown}`)).toBeNull();
  expect(await service.open(manager, `/inventory/labels/${asset.id},not-an-id`)).toBeNull();
  expect(await service.open(manager, `/inventory/labels/${"a".repeat(201)}`)).toBeNull();
});

test("opens an asset for the employee who holds it", async ({ orm, seed }) => {
  const { service, as, addAsset } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const employee = await as("EMPLOYEE", holder.id);
  const asset = await addAsset(manager, { name: "MacBook Pro 14" });
  await handOut(orm, asset.id, holder.id);

  const page = await service.open(employee, `/inventory/labels/${asset.id}`);

  expect(page?.state.route).toEqual({
    assets: [{ id: asset.id, title: `MacBook Pro 14 · ${asset.tag}` }],
  });
});

test("opens nothing for an employee when any asset is not theirs", async ({ orm, seed }) => {
  const { service, as, addAsset } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = await seed.employee();
  const employee = await as("EMPLOYEE", holder.id);
  const own = await addAsset(manager, { name: "MacBook Pro 14" });
  const other = await addAsset(manager, { name: "Aeron" });
  await handOut(orm, own.id, holder.id);

  expect(await service.open(employee, `/inventory/labels/${other.id}`)).toBeNull();
  expect(await service.open(employee, `/inventory/labels/${own.id},${other.id}`)).toBeNull();
});
