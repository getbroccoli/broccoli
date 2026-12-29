import { readFileSync } from "node:fs";

import { eq, sql, type Orm } from "@getbroccoli/sdk/db";

import { expect, inventory, test } from "#test/support";
import { CATEGORY } from "./domain";
import { inventoryMigrations } from "./migrations";
import { inventoryAssets, inventoryCategories, inventoryModels } from "./db";

test("numbers the later of alike tags, past a number in use, and retitles them", async ({
  orm,
  seed,
}) => {
  const { model } = await beforeUniqueNames(orm, seed);
  await addTags(orm, model.id, ["BR-1", "br-1", "BR-1 (2)", "Br-1", "BR-2"]);

  await makeNamesUnique(orm);

  const rows = await orm.select().from(inventoryAssets).orderBy(inventoryAssets.createdAt);
  expect(rows.map(({ tag }) => tag)).toEqual(["BR-1", "br-1 (3)", "BR-1 (2)", "Br-1 (4)", "BR-2"]);
  expect(rows.map(({ title }) => title)).toEqual(rows.map(({ tag }) => `Dell XPS 13 · ${tag}`));
});

test("keeps a numbered tag within 40 characters", async ({ orm, seed }) => {
  const { model } = await beforeUniqueNames(orm, seed);
  await addTags(orm, model.id, ["X".repeat(40), "x".repeat(40)]);

  await makeNamesUnique(orm);

  const rows = await orm.select().from(inventoryAssets).orderBy(inventoryAssets.createdAt);
  expect(rows.map(({ tag }) => tag)).toEqual(["X".repeat(40), `${"x".repeat(36)} (2)`]);
});

test("numbers the later of alike models and retitles its assets", async ({ orm, seed }) => {
  const { model } = await beforeUniqueNames(orm, seed);
  const [later] = await orm
    .insert(inventoryModels)
    .values({ name: "DELL XPS 13", categoryId: CATEGORY.OTHER, createdAt: new Date("2100-01-01") })
    .returning();
  await addTags(orm, later!.id, ["BR-1"]);

  await makeNamesUnique(orm);

  const names = await orm
    .select({ id: inventoryModels.id, name: inventoryModels.name })
    .from(inventoryModels)
    .orderBy(inventoryModels.createdAt);
  expect(names).toEqual([
    { id: model.id, name: "Dell XPS 13" },
    { id: later!.id, name: "DELL XPS 13 (2)" },
  ]);
  const [asset] = await orm.select().from(inventoryAssets);
  expect(asset!.title).toBe("DELL XPS 13 (2) · BR-1");
});

test("numbers a category alike a seeded one, which keeps its name", async ({ orm, seed }) => {
  await beforeUniqueNames(orm, seed);
  const id = "0197a000-0000-7000-8000-000000000001";
  const nameOf = async (categoryId: string) =>
    (await orm.select().from(inventoryCategories).where(eq(inventoryCategories.id, categoryId)))[0]!
      .name;
  const seeded = await nameOf(CATEGORY.FURNITURE);
  await orm.insert(inventoryCategories).values({ id, name: seeded.toUpperCase() });

  await makeNamesUnique(orm);

  expect(await nameOf(CATEGORY.FURNITURE)).toBe(seeded);
  expect(await nameOf(id)).toBe(`${seeded.toUpperCase()} (2)`);
});

/** A workspace whose tags and names are unique only as written, as before the migration. */
async function beforeUniqueNames(orm: Orm, seed: Parameters<typeof inventory>[1]) {
  await inventory(orm, seed);
  await orm.execute(sql`drop index inventory_models_unique_name_idx`);
  await orm.execute(sql`drop index inventory_assets_tag_idx`);
  await orm.execute(sql`drop index inventory_categories_name_idx`);
  await orm.execute(sql`create unique index inventory_assets_tag_idx on inventory_assets (tag)`);
  await orm.execute(
    sql`create unique index inventory_categories_name_idx on inventory_categories (name)`,
  );
  const [model] = await orm
    .insert(inventoryModels)
    .values({ name: "Dell XPS 13", categoryId: CATEGORY.ELECTRONIC_DEVICE })
    .returning();
  return { model: model! };
}

/** Adds in-stock assets one minute apart, in this order. */
async function addTags(orm: Orm, modelId: string, tags: readonly string[]) {
  await orm.insert(inventoryAssets).values(
    tags.map((tag, minute) => ({
      tag,
      modelId,
      title: `Dell XPS 13 · ${tag}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 9, minute)),
    })),
  );
}

async function makeNamesUnique(orm: Orm) {
  const file = new URL(`${inventoryMigrations.folder.href}/0004_unique_names.sql`);
  const statements = readFileSync(file, "utf8").split("--> statement-breakpoint");
  for (const statement of statements) await orm.execute(sql.raw(statement));
}
