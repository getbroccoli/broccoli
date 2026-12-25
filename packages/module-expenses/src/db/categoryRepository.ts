import { ApplicationError } from "@getbroccoli/sdk";
import { asc, eq, inArray, isUniqueViolation, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { expenseCategories } from "./expenseCategoriesTable";

export type ExpenseCategory = typeof expenseCategories.$inferSelect;

/** A category's fields as an admin sets them, including a limit that is wholly set or wholly absent. */
export type CategoryFields = Pick<
  ExpenseCategory,
  "name" | "ledgerCode" | "active" | "limitAmountMinor" | "limitBasis" | "limitAction"
>;

export interface CategoryRepository {
  /** Every category, by name. */
  list(): Promise<ExpenseCategory[]>;
  findByIds(ids: readonly string[]): Promise<ExpenseCategory[]>;
  /** Refuses a name another category holds, whatever its case, as CONFLICT. */
  insert(fields: CategoryFields): Promise<ExpenseCategory>;
  /** The changed category, or null when there is none with the id; a taken name as `insert`. */
  update(id: string, fields: Partial<CategoryFields>): Promise<ExpenseCategory | null>;
}

const NAME_UNIQUE = "expense_categories_name_unique";

export function categoryRepository(db: Orm | Tx): CategoryRepository {
  const orm = () => ormOf(db);
  return {
    list: () => orm().select().from(expenseCategories).orderBy(asc(expenseCategories.name)),
    findByIds: async (ids) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expenseCategories)
            .where(inArray(expenseCategories.id, [...ids])),
    insert: (fields) =>
      nameChecked(async () => {
        const [row] = await orm().insert(expenseCategories).values(fields).returning();
        return row!;
      }),
    update: (id, fields) =>
      nameChecked(async () => {
        const [row] = await orm()
          .update(expenseCategories)
          .set(fields)
          .where(eq(expenseCategories.id, id))
          .returning();
        return row ?? null;
      }),
  };
}

async function nameChecked<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!isUniqueViolation(error, NAME_UNIQUE)) throw error;
    throw new ApplicationError("CONFLICT", "Another category has this name.", [
      { field: "name", code: "taken" },
    ]);
  }
}
