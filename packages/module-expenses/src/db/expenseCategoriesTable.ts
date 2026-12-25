import { bigint, boolean, check, pgTable, sql, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

/** Where an expense line's money went, such as Meals: the seeded UK list or the company's own. */
export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    /** The company's account code for exports; free text, never checked. */
    ledgerCode: text("ledger_code"),
    /** Whether employees can pick it; a used category is retired this way, never deleted. */
    active: boolean("active").notNull().default(true),
    /** Minor units of the company currency. Set together with the basis and the action, or not at all. */
    limitAmountMinor: bigint("limit_amount_minor", { mode: "bigint" }),
    limitBasis: text("limit_basis", {
      enum: ["per_expense", "per_person", "per_day", "per_month"],
    }),
    limitAction: text("limit_action", { enum: ["warn", "pay_up_to_limit", "block"] }),
  },
  // "Meals" and " meals" are one category.
  (table) => [
    uniqueIndex("expense_categories_name_unique").on(sql`lower(btrim(${table.name}))`),
    check(
      "expense_categories_limit_complete",
      sql`(${table.limitAmountMinor} is null) = (${table.limitBasis} is null) and (${table.limitAmountMinor} is null) = (${table.limitAction} is null)`,
    ),
    check(
      "expense_categories_limit_positive",
      sql`${table.limitAmountMinor} is null or ${table.limitAmountMinor} > 0`,
    ),
    check(
      "expense_categories_limit_basis_known",
      sql`${table.limitBasis} is null or ${table.limitBasis} in ('per_expense', 'per_person', 'per_day', 'per_month')`,
    ),
    check(
      "expense_categories_limit_action_known",
      sql`${table.limitAction} is null or ${table.limitAction} in ('warn', 'pay_up_to_limit', 'block')`,
    ),
  ],
);
