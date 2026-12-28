import { expect, inventory, test } from "#test/support";
import { inventoryModels } from "../db";
import { CATEGORY } from "../domain";
import { MODEL_RECORD_TYPE } from "./names";

const LAPTOP = { name: "Dell XPS 13", category: CATEGORY.ELECTRONIC_DEVICE };
const TAKEN = "There is already a model called Dell XPS 13.";

test("refuses adding a model under a taken name", async ({ orm, seed }) => {
  const { create, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", LAPTOP);

  await expect(create(manager, "inventory.Model", LAPTOP)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken", message: TAKEN }],
  });
  await expect(
    create(manager, "inventory.Model", { ...LAPTOP, name: "DELL xps 13" }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "name", message: TAKEN }] });
});

test("importing the same models again creates none of them twice", async ({ orm, seed }) => {
  const { create, imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", LAPTOP);
  const sheet = [
    "Name,Category",
    "dell xps 13,Electronic device",
    "Desk lamp,Furniture",
    "desk LAMP,Furniture",
  ].join("\n");

  const file = await imports.readFile(manager, MODEL_RECORD_TYPE, new TextEncoder().encode(sheet));
  const reviewed = await imports.review(manager, MODEL_RECORD_TYPE, file);
  const result = await imports.create(manager, MODEL_RECORD_TYPE, file);

  expect(reviewed.rows.map(({ problems }) => problems.map(({ text }) => text))).toEqual([
    [TAKEN],
    [],
    ["desk LAMP is in this file twice."],
  ]);
  expect(result.created).toBe(1);
  expect(await orm.select().from(inventoryModels)).toHaveLength(2);
});

test("refuses renaming a model to a taken name, but not to its own in another case", async ({
  orm,
  seed,
}) => {
  const { create, records, transact, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", LAPTOP);
  const lamp = await create(manager, "inventory.Model", {
    name: "Desk lamp",
    category: CATEGORY.FURNITURE,
  });
  const rename = (value: string) =>
    transact((tx) =>
      records.saveField(manager, tx, {
        recordType: MODEL_RECORD_TYPE,
        recordId: lamp.id,
        field: "name",
        value,
      }),
    );

  await expect(rename("DELL xps 13")).rejects.toMatchObject({
    fieldErrors: [
      { field: "name", code: "taken", message: "Another model already has this name." },
    ],
  });
  await rename("DESK LAMP");
});
