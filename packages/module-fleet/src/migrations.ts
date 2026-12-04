/** The fleet's own migrations, applied after core's. */
export const fleetMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__fleet_migrations",
};
