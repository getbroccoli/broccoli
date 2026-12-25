import { expect, handOut, inventory, test } from "#test/support";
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

test("refuses a location on a handed-out asset as a value it can't take", async ({ orm, seed }) => {
  const { addAsset, as, records, transact } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const office = await seed.location("London office");
  const asset = await addAsset(manager);
  await handOut(orm, asset.id, (await seed.employee()).id);

  const save = transact((tx) =>
    records.saveField(manager, tx, {
      recordType: ASSET_RECORD_TYPE,
      recordId: asset.id,
      field: "location",
      value: office.id,
    }),
  );

  await expect(save).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This asset can't take that Location as it is now.",
    fieldErrors: [{ field: "location", code: "not_allowed_now" }],
  });
});

test("refuses to save a field an asset shows from its model", async ({ orm, seed }) => {
  const { addAsset, as, records, transact } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager);

  const save = transact((tx) =>
    records.saveField(manager, tx, {
      recordType: ASSET_RECORD_TYPE,
      recordId: asset.id,
      field: "category",
      value: CATEGORY.FURNITURE,
    }),
  );

  await expect(save).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Category comes from the linked Model. Change it there.",
    fieldErrors: [{ field: "category", code: "not_editable" }],
  });
});

test("a refused location leaves the caller's transaction usable", async ({ orm, seed }) => {
  const { addAsset, as, records, transact } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const office = await seed.location("London office");
  const asset = await addAsset(manager);
  await handOut(orm, asset.id, (await seed.employee()).id);
  const target = { recordType: ASSET_RECORD_TYPE, recordId: asset.id } as const;

  const saved = transact(async (tx) => {
    const refused = records.saveField(manager, tx, {
      ...target,
      field: "location",
      value: office.id,
    });
    await expect(refused).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await records.saveField(manager, tx, { ...target, field: "serialNumber", value: "SN-1" });
  });

  await expect(saved).resolves.toBeUndefined();
});
