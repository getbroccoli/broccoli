import { ADMIN, expect, inventory, test, testTransactor } from "#test/support";
import { CATEGORY } from "../domain";

test("saves a van's VIN and a Settings field, and reads both back", async ({ orm, seed }) => {
  const { as, addAsset, customFields, ports, records } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const field = await customFields.settings.createCustomField(ADMIN, {
    recordType: "inventory.Asset",
    type: "text",
    label: "Cost centre",
  });
  const van = await addAsset(manager, { name: "Ford Transit Custom", category: CATEGORY.VEHICLE });
  const save = (name: string, value: string) =>
    testTransactor(orm)((tx) =>
      records.saveField(manager, tx, {
        recordType: "inventory.Asset",
        recordId: van.id,
        field: name,
        value,
      }),
    );

  await save("inventory.vin", "WF0XXXTTGXKA12345");
  await save(field.id, "Fleet");

  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [van.id]);
  expect(row!.values).toMatchObject({ "inventory.vin": "WF0XXXTTGXKA12345", [field.id]: "Fleet" });
});
