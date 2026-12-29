/** Expenses' own migrations, applied after core's; `../drizzle` resolves from both `src` and `dist`. */
export const expensesMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__expenses_migrations",
};
