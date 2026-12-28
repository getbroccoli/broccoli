import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { createRecordHistoryReaderService, expect, inventory, signedIn, test } from "#test/support";
import { inventoryAssets, inventoryModels } from "../db";
import { CATEGORY } from "../domain";

const ASSET_TYPE = "inventory.Asset";
const MODEL_TYPE = "inventory.Model";

test("refuses an employee who may not create assets", async ({ orm, seed }) => {
  const { imports, as, create } = await inventory(orm, seed);
  const employee = await as("EMPLOYEE");

  await expect(
    imports.readFile(employee, ASSET_TYPE, bytes("Model\nLaptop")),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(create(employee, ASSET_TYPE, { model: crypto.randomUUID() })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await orm.select().from(inventoryAssets)).toEqual([]);
});

test("reports a missing model instead of creating it when the importer may not create models", async ({
  orm,
  seed,
}) => {
  const { imports, module } = await inventory(orm, seed);
  const caller = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...module.permissions.grants!.EMPLOYEE!,
      {
        key: "asset.write",
        object: "inventory.asset",
        actions: ["create", "read", "update"],
        scope: "all",
      },
    ],
  });
  const file = await imports.readFile(caller, ASSET_TYPE, bytes("Model\nMystery"));

  const reviewed = await imports.review(caller, ASSET_TYPE, file);

  expect(reviewed.newRecords).toEqual([]);
  expect(reviewed.rows[0]!.problems).toEqual([
    { field: "model", code: "LINKED_RECORD_NOT_FOUND", text: "Mystery" },
  ]);
});

test("refuses a holder at Review when the importer may not hand out assets", async ({
  orm,
  seed,
}) => {
  const { imports, create, as, module } = await inventory(orm, seed);
  await create(await as("inventory.MANAGER"), MODEL_TYPE, {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  await seed.employee({ email: "sam@example.com" });
  const caller = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...module.permissions.grants!.EMPLOYEE!,
      {
        key: "asset.add",
        object: "inventory.asset",
        actions: ["create", "read"],
        scope: "all",
      },
    ],
  });
  const sheet = "Model,Holder\nLaptop,sam@example.com\nLaptop,";
  const file = await imports.readFile(caller, ASSET_TYPE, bytes(sheet));

  const reviewed = await imports.review(caller, ASSET_TYPE, file);

  expect(reviewed.rows.map(({ problems }) => problems)).toEqual([
    [
      {
        field: "holder",
        code: "RECORD_REFUSED",
        text: "You can't hand out assets, so leave Holder empty.",
      },
    ],
    [],
  ]);
});

test("keeps the tag of an asset the person may not read out of the refusal", async ({
  orm,
  seed,
}) => {
  const { as, create, module } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const { id: model } = await create(manager, MODEL_TYPE, { name: "Laptop" });
  await create(manager, ASSET_TYPE, { model, serialNumber: "SN-1" });
  const caller = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...module.permissions.grants!.EMPLOYEE!,
      { key: "asset.add", object: "inventory.asset", actions: ["create"], scope: "all" },
      { key: "model.read", object: "inventory.model", actions: ["read"], scope: "all" },
    ],
  });

  await expect(create(caller, ASSET_TYPE, { model, serialNumber: "SN-1" })).rejects.toMatchObject({
    message: "Another asset of this model has serial number SN-1.",
  });
});

test("matches columns by their header names when AI is off", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Tag,Holder,Model manufacturer,Model category\nLaptop,,,Apple,Other";

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));

  expect(file).toMatchObject({
    mappedBy: "MAPPED_BY_HEADER_NAMES",
    mapping: { model: 0, tag: 1, holder: 2, "model.manufacturer": 3, "model.category": 4 },
  });
});

test("creates a model with no category as Other and records that it was created", async ({
  orm,
  seed,
}) => {
  const { as, create, registry } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");

  const { id } = await create(manager, MODEL_TYPE, { name: "Widget" });

  const [model] = await orm.select().from(inventoryModels);
  expect(model).toMatchObject({ id, name: "Widget", categoryId: CATEGORY.OTHER });
  const history = await createRecordHistoryReaderService(orm, registry).readHistory(
    manager,
    MODEL_TYPE,
    id,
    {},
  );
  expect(history.edges.map(({ node }) => node.operation)).toContain("CREATED");
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
