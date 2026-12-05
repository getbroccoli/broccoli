import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { expect, inject, it, onTestFinished } from "vitest";

import { createEmptyTestDatabase, createLogger } from "#test/support";
import { connectDatabase, MigrationFailed } from ".";

const run = inject("testRun");

it("names core when a core migration fails to apply", async () => {
  const database = await emptyDatabase();
  await database.orm.execute(sql`create table account (id text)`);

  const migration = database.migrate([]);

  await expect(migration).rejects.toBeInstanceOf(MigrationFailed);
  await expect(migration).rejects.toMatchObject({
    journal: "__drizzle_migrations",
    moduleId: undefined,
    reason: "JOURNAL_APPLY_FAILED",
    sqlState: "42P07",
    message: "Core migrations failed",
  });
});

it("names the module when its journal cannot be read", async () => {
  const database = await emptyDatabase();

  const migration = database.migrate([
    {
      moduleId: "acme.broken",
      journal: { folder: new URL("https://example.com/drizzle"), table: "__broken_migrations" },
    },
  ]);

  await expect(migration).rejects.toBeInstanceOf(MigrationFailed);
  await expect(migration).rejects.toMatchObject({
    journal: "__broken_migrations",
    moduleId: "acme.broken",
    reason: "JOURNAL_APPLY_FAILED",
    message: "Migrations of module acme.broken failed",
  });
});

it("names the missing core migration when its journal history is incomplete", async () => {
  const database = await emptyDatabase();
  await database.migrate([]);
  const tag = "0001_employees";
  const file = new URL("../../../drizzle/meta/_journal.json", import.meta.url);
  const journal = JSON.parse(readFileSync(file, "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  const entry = journal.entries.find((entry) => entry.tag === tag)!;
  await database.orm.execute(
    sql`delete from drizzle.__drizzle_migrations where created_at = ${entry.when}`,
  );

  const migration = database.migrate([]);

  await expect(migration).rejects.toBeInstanceOf(MigrationFailed);
  await expect(migration).rejects.toMatchObject({
    journal: "__drizzle_migrations",
    moduleId: undefined,
    reason: "KNOWN_MIGRATION_NOT_APPLIED",
    missingTag: tag,
    message: `Core migrations are incomplete; ${tag} is not applied`,
  });
});

it.each([
  [
    "hash",
    sql`update drizzle.__drizzle_migrations set hash = repeat('0',64) where id = (select min(id) from drizzle.__drizzle_migrations)`,
  ],
  [
    "timestamp",
    sql`update drizzle.__drizzle_migrations set created_at = created_at + 1 where id = (select min(id) from drizzle.__drizzle_migrations)`,
  ],
] as const)("refuses an edited %s when checking migration lineage", async (_, edit) => {
  const database = await emptyDatabase();
  await database.migrate([]);
  await database.orm.execute(edit);
  const migration = database.migrate([], { checkLineage: true });
  await expect(migration).rejects.toBeInstanceOf(MigrationFailed);
  await expect(migration).rejects.toMatchObject({ reason: "APPLIED_MIGRATION_DIFFERS" });
});

it("accepts an edited hash when lineage checking is omitted", async () => {
  const database = await emptyDatabase();
  await database.migrate([]);
  await database.orm.execute(sql`update drizzle.__drizzle_migrations set hash = repeat('0',64)`);
  await expect(database.migrate([])).resolves.toBeUndefined();
});

async function emptyDatabase() {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  const database = connectDatabase(db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  return database;
}
