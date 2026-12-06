/** The example module's migrations, applied after core's. */
export const exampleMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__example_migrations",
};
