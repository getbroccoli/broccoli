import { expect, inventory, test } from "#test/support";
import { inventoryAssets } from "../db";

const ASSET_TYPE = "inventory.Asset";

test("importing a list without tags again adds only the assets it hasn't yet", async ({
  orm,
  seed,
}) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const importSheet = async (...rows: string[]) => {
    const sheet = Buffer.from(["Model,Serial number", ...rows].join("\n"));
    const file = await imports.readFile(manager, ASSET_TYPE, sheet);
    return imports.create(manager, ASSET_TYPE, file);
  };
  await importSheet("Laptop,SN-1", "Laptop,n/a");

  // The same maker's number may be on another model, and "n/a" is on any.
  const again = await importSheet("Laptop,SN-1", "Laptop,n/a", "Laptop,SN-2", "Phone,SN-1");

  expect(again).toMatchObject({
    created: 3,
    problems: [
      {
        row: 2,
        problems: [
          { field: "serialNumber", text: "Serial number SN-1 is already on asset 00001." },
        ],
      },
    ],
  });
  expect(await orm.select().from(inventoryAssets)).toHaveLength(5);
});
