/** Inventory's own migrations, applied after core's; `../drizzle` resolves from both `src` and `dist`. */
export const inventoryMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__inventory_migrations",
};
