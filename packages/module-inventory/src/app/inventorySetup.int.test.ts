import { expect, inventory, SYSTEM, test } from "#test/support";
import { CATEGORY } from "../domain";
import { inventoryReset } from "./inventoryReset";

const FORBIDDEN = { code: "FORBIDDEN" };

test("Inventory opens setup first for whoever manages it, and never for an employee", async ({
  orm,
  seed,
}) => {
  const { opensFirst, as, asAdmin } = await setup(orm, seed);

  expect(await opensFirst(await as("inventory.MANAGER"))).toEqual(OPENS_SETUP);
  expect(await opensFirst(await asAdmin())).toEqual(OPENS_SETUP);
  expect(await opensFirst(await as("EMPLOYEE"))).toEqual(OPENS_ITSELF);
});

test("a company that has models never opens setup by itself", async ({ orm, seed }) => {
  const { opensFirst, create, as } = await setup(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", { name: "Desk lamp", category: CATEGORY.FURNITURE });

  expect(await opensFirst(manager)).toEqual(OPENS_ITSELF);
});

test("starting empty finishes setup until the workspace is reset", async ({ orm, seed }) => {
  const { opensFirst, call, transact, records, as } = await setup(orm, seed);
  const manager = await as("inventory.MANAGER");

  await call(manager, "inventory.finishSetup", {});
  await call(manager, "inventory.finishSetup", {});
  expect(await opensFirst(manager)).toEqual(OPENS_ITSELF);

  await transact((tx) => inventoryReset(records).reset(SYSTEM, tx));
  expect(await opensFirst(manager)).toEqual(OPENS_SETUP);
});

test("adds the picked common models, leaving out a name in use in any capitals", async ({
  orm,
  seed,
}) => {
  const { create, call, ports, as } = await setup(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", { name: "macbook PRO 14", category: CATEGORY.OTHER });

  const result = await call(manager, "inventory.addCommonModels", {
    names: ["Standing desk", "MacBook Pro 14", "iPhone 16"],
  });

  expect(result).toEqual({ added: 2 });
  const { edges } = await ports.listRecords(manager, "inventory.Model", {});
  expect(edges.map(({ node }) => node.values)).toMatchObject([
    { name: "Standing desk", manufacturer: null, category: CATEGORY.FURNITURE },
    { name: "iPhone 16", manufacturer: "Apple", category: CATEGORY.ELECTRONIC_DEVICE },
    { name: "macbook PRO 14", manufacturer: null, category: CATEGORY.OTHER },
  ]);
});

test("adding common models finishes setup, even once they are all deleted", async ({
  orm,
  seed,
}) => {
  const { opensFirst, call, ports, as } = await setup(orm, seed);
  const manager = await as("inventory.MANAGER");
  await call(manager, "inventory.addCommonModels", { names: ["Toolbox"] });
  const { edges } = await ports.listRecords(manager, "inventory.Model", {});

  await call(manager, "inventory.deleteModel", { modelId: edges[0]!.node.id });

  expect(await opensFirst(manager)).toEqual(OPENS_ITSELF);
});

test("refuses an employee both setup actions", async ({ orm, seed }) => {
  const { call, as } = await setup(orm, seed);
  const employee = await as("EMPLOYEE");

  await expect(call(employee, "inventory.finishSetup", {})).rejects.toMatchObject(FORBIDDEN);
  await expect(
    call(employee, "inventory.addCommonModels", { names: ["Toolbox"] }),
  ).rejects.toMatchObject(FORBIDDEN);
});

const OPENS_SETUP = ["/inventory/setup", "/inventory/setup"];
const OPENS_ITSELF = [null, null];

/** Inventory, and what the menu's page and the catalogue open first for a person. */
async function setup(...args: Parameters<typeof inventory>) {
  const kit = await inventory(...args);
  const opensFirst = async (ctx: Parameters<typeof kit.service.open>[0]) => [
    (await kit.service.open(ctx, "/my-inventory"))?.opensFirst,
    (await kit.service.open(ctx, "/inventory"))?.opensFirst,
  ];
  return { ...kit, opensFirst };
}
