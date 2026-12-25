import { expect, inventory, test } from "#test/support";
import { CATEGORY } from "../domain";
import { ASSET_RECORD_TYPE, MODEL_RECORD_TYPE } from "./names";

test("refuses text on a model's page that New model would refuse", async ({ orm, seed }) => {
  const { call, as, records, transact } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const lamp = await call(manager, "inventory.addModel", {
    name: "Desk lamp",
    category: CATEGORY.FURNITURE,
  });
  const save = (field: string, value: string) =>
    transact((tx) =>
      records.saveField(manager, tx, {
        recordType: MODEL_RECORD_TYPE,
        recordId: lamp!.id as string,
        field,
        value,
      }),
    );

  await expect(save("name", "x".repeat(201))).rejects.toMatchObject({
    fieldErrors: [{ field: "name", message: "Name can have at most 200 characters." }],
  });
  await expect(save("manufacturer", "x".repeat(201))).rejects.toMatchObject({
    fieldErrors: [
      { field: "manufacturer", message: "Manufacturer can have at most 200 characters." },
    ],
  });
  await expect(save("supportContact", "x".repeat(501))).rejects.toMatchObject({
    fieldErrors: [
      { field: "supportContact", message: "Support contact can have at most 500 characters." },
    ],
  });
  await save("supportContact", "x".repeat(500));
});

test("refuses a serial number on an asset's page that New asset would refuse", async ({
  orm,
  seed,
}) => {
  const { addAsset, as, records, transact } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager);

  const save = transact((tx) =>
    records.saveField(manager, tx, {
      recordType: ASSET_RECORD_TYPE,
      recordId: asset.id,
      field: "serialNumber",
      value: "x".repeat(201),
    }),
  );

  await expect(save).rejects.toMatchObject({
    fieldErrors: [
      { field: "serialNumber", message: "Serial number can have at most 200 characters." },
    ],
  });
});
