import { ApplicationError } from "@getbroccoli/sdk";
import { eq, ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { inventoryCategories } from "../db";

const INACTIVE = "This category is inactive: choose another.";

/** Refuses a category that is switched off. A missing one is left for the foreign key to refuse. */
export async function refuseInactiveCategory(db: Orm | Tx, categoryId: string): Promise<void> {
  const [row] = await ormOf(db)
    .select({ active: inventoryCategories.active })
    .from(inventoryCategories)
    .where(eq(inventoryCategories.id, categoryId))
    .limit(1);
  if (row?.active === false) throw inactiveCategory();
}

/** The ids of the categories that are switched off. */
export async function inactiveCategories(db: Orm | Tx): Promise<ReadonlySet<string>> {
  const rows = await ormOf(db)
    .select({ id: inventoryCategories.id })
    .from(inventoryCategories)
    .where(eq(inventoryCategories.active, false));
  return new Set(rows.map(({ id }) => id));
}

export function inactiveCategory(): ApplicationError {
  return new ApplicationError("INVALID_INPUT", INACTIVE, [
    { field: "category", code: "inactive", message: INACTIVE },
  ]);
}
