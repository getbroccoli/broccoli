/** Time off's own migrations, applied after core's; `../drizzle` resolves from both `src` and `dist`. */
export const timeOffMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__time_off_migrations",
};
