/** The module's own migrations, applied after core's. */
export const parkingMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__parking_migrations",
};
