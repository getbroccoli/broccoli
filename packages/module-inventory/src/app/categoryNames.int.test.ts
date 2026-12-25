import { eq } from "@getbroccoli/sdk/db";

import { expect, inventory, test } from "#test/support";
import { inventoryCategories } from "../db";

test("refuses an empty, overlong or duplicate category name", async ({ orm, seed }) => {
  const { call, asAdmin } = await inventory(orm, seed);
  const admin = await asAdmin();
  await call(admin, "inventory.addCategory", { name: "Lab equipment" });

  await expect(call(admin, "inventory.addCategory", { name: "   " })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Name the category.",
    fieldErrors: [{ field: "name", message: "Name the category." }],
  });
  await expect(
    call(admin, "inventory.addCategory", { name: "x".repeat(61) }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Name can have at most 60 characters.",
    fieldErrors: [{ field: "name" }],
  });
  await expect(
    call(admin, "inventory.addCategory", { name: "lab  EQUIPMENT" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "There is already a category called Lab equipment.",
    fieldErrors: [{ field: "name" }],
  });
});

test("a category can take its own name in another case", async ({ orm, seed }) => {
  const { call, asAdmin } = await inventory(orm, seed);
  const admin = await asAdmin();
  const lab = await call(admin, "inventory.addCategory", { name: "Lab equipment" });

  const renamed = { categoryId: lab!.categoryId, name: "Lab Equipment", active: true };

  await expect(call(admin, "inventory.changeCategory", renamed)).resolves.toEqual(lab);
});

test("renaming a category in a stale drawer keeps it switched off", async ({ orm, seed }) => {
  const { call, asAdmin } = await inventory(orm, seed);
  const admin = await asAdmin();
  const lab = await call(admin, "inventory.addCategory", { name: "Lab equipment" });
  const { categoryId } = lab!;

  await call(admin, "inventory.changeCategory", { categoryId, active: false });
  await call(admin, "inventory.changeCategory", { categoryId, name: "Laboratory" });

  const [row] = await orm
    .select()
    .from(inventoryCategories)
    .where(eq(inventoryCategories.id, categoryId as string));
  expect(row).toMatchObject({ name: "Laboratory", active: false });
});
