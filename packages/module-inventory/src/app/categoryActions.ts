import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { asc, eq, isUniqueViolation, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";

import { inventoryCategories } from "../db";
import { MANAGE_CATEGORIES } from "./names";

/** The unique index on a category's name. */
const NAME_INDEX = "inventory_categories_name_idx";

/** Most characters of a category name. */
const MAX_NAME_LENGTH = 60;

const ADD_CATEGORY = z.strictObject({ name: z.string() });
/** Only what changed: a drawer opened before someone else's change must not write the rest back. */
const CHANGE_CATEGORY = z.strictObject({
  categoryId: z.uuid(),
  name: z.string().optional(),
  active: z.boolean().optional(),
});
const MOVE_CATEGORY = z.strictObject({
  categoryId: z.uuid(),
  direction: z.enum(["UP", "DOWN"]),
});

type AddCategory = z.infer<typeof ADD_CATEGORY>;
type ChangeCategory = z.infer<typeof CHANGE_CATEGORY>;
type MoveCategory = z.infer<typeof MOVE_CATEGORY>;

/** Add, rename and reorder categories. None is ever deleted. */
export function categoryActions(logger: Logger) {
  return {
    "inventory.addCategory": {
      params: ADD_CATEGORY,
      run: async (ctx, tx, { name }) => {
        ctx.require(MANAGE_CATEGORIES);
        const categoryId = await insertCategory(tx, categoryName(name));
        logger.info({ categoryId }, "Category added");
        return { categoryId };
      },
    } satisfies PageActionRegistration<AddCategory>,
    "inventory.changeCategory": {
      params: CHANGE_CATEGORY,
      run: async (ctx, tx, input) => {
        ctx.require(MANAGE_CATEGORIES);
        const categoryId = await updateCategory(tx, input);
        logger.info({ categoryId, active: input.active }, "Category changed");
        return { categoryId };
      },
    } satisfies PageActionRegistration<ChangeCategory>,
    "inventory.moveCategory": {
      params: MOVE_CATEGORY,
      run: async (ctx, tx, { categoryId, direction }) => {
        ctx.require(MANAGE_CATEGORIES);
        const swapped = await swapCategory(tx, categoryId, direction);
        logger.info({ categoryId, direction, swapped }, "Category moved");
        return { categoryId };
      },
    } satisfies PageActionRegistration<MoveCategory>,
  };
}

/** The name with single spaces, or a refusal when it is empty or longer than 60 characters. */
function categoryName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed === "") return refuseName("Name the category.", "required");
  if (trimmed.length > MAX_NAME_LENGTH)
    return refuseName("Name can have at most 60 characters.", "too_long");
  return trimmed;
}

function refuseName(message: string, code: string): never {
  throw new ApplicationError("INVALID_INPUT", message, [{ field: "name", code, message }]);
}

/**
 * Refuses a name another category already has in any case, as a category can never be deleted. A
 * category that already shares its name keeps it, so it can still be made inactive.
 */
async function refuseTakenName(tx: Tx, name: string, categoryId?: string): Promise<void> {
  const same = await ormOf(tx)
    .select({ id: inventoryCategories.id, name: inventoryCategories.name })
    .from(inventoryCategories)
    .where(sql`lower(${inventoryCategories.name}) = lower(${name})`);
  if (same[0] && !same.some(({ id }) => id === categoryId)) throw nameTaken(same[0].name);
}

async function insertCategory(tx: Tx, name: string): Promise<string> {
  await refuseTakenName(tx, name);
  const db = ormOf(tx);
  const [highest] = await db
    .select({ position: sql<number>`coalesce(max(${inventoryCategories.position}), 0)::int` })
    .from(inventoryCategories);
  try {
    const [added] = await db
      .insert(inventoryCategories)
      .values({ id: sql`uuidv7()`, name, active: true, position: (highest?.position ?? 0) + 1 })
      .returning({ id: inventoryCategories.id });
    return added!.id;
  } catch (error) {
    if (isUniqueViolation(error, NAME_INDEX)) throw nameTaken(name);
    throw error;
  }
}

async function updateCategory(
  tx: Tx,
  { categoryId, name, active }: ChangeCategory,
): Promise<string> {
  const trimmed = name === undefined ? undefined : categoryName(name);
  if (trimmed !== undefined) await refuseTakenName(tx, trimmed, categoryId);
  try {
    const [changed] = await ormOf(tx)
      .update(inventoryCategories)
      // The id keeps the update valid when nothing changed.
      .set({ id: categoryId, name: trimmed, active })
      .where(eq(inventoryCategories.id, categoryId))
      .returning({ id: inventoryCategories.id });
    if (!changed) throw missingCategory();
    return changed.id;
  } catch (error) {
    if (trimmed && isUniqueViolation(error, NAME_INDEX)) throw nameTaken(trimmed);
    throw error;
  }
}

/**
 * Swaps the category with its neighbour in `direction`. At an end, nothing moves. Every row is
 * numbered by its place, as two categories added at the same moment share a position.
 */
async function swapCategory(
  tx: Tx,
  categoryId: string,
  direction: "UP" | "DOWN",
): Promise<boolean> {
  const db = ormOf(tx);
  const rows = await db
    .select({
      id: inventoryCategories.id,
      position: inventoryCategories.position,
    })
    .from(inventoryCategories)
    .orderBy(
      asc(inventoryCategories.position),
      asc(inventoryCategories.name),
      asc(inventoryCategories.id),
    );
  const index = rows.findIndex((row) => row.id === categoryId);
  if (index < 0) throw missingCategory();
  const target = index + (direction === "UP" ? -1 : 1);
  const neighbour = rows[target];
  if (!neighbour) return false;
  rows[target] = rows[index]!;
  rows[index] = neighbour;
  for (const [place, { id, position }] of rows.entries()) {
    if (position === place + 1) continue;
    await db
      .update(inventoryCategories)
      .set({ position: place + 1 })
      .where(eq(inventoryCategories.id, id));
  }
  return true;
}

function nameTaken(name: string): ApplicationError {
  const message = `There is already a category called ${name}.`;
  return new ApplicationError("CONFLICT", message, [{ field: "name", code: "taken", message }]);
}

function missingCategory(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "There is no such category.");
}
