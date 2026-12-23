import type { SQL } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, inject, it, onTestFinished } from "vitest";

import { sql, type Orm } from "@getbroccoli/sdk/db";
import { coreMigrationsBefore, createEmptyTestDatabase, createLogger } from "#test/support";

import { connectDatabase, CORE_JOURNAL_TABLE } from "../../../core/db";

it("starts a new company without document categories", async () => {
  const database = await databaseBeforeSetup();

  await database.migrate([]);

  expect(await categoryCount(database.orm)).toBe(0);
});

it("keeps the categories of a company that has people", async () => {
  const database = await databaseBeforeSetup();
  await database.orm.execute(sql`
    insert into employees (first_name, last_name, email)
    values ('Ana', 'Silva', 'ana@example.com')`);

  await database.migrate([]);

  expect(await categoryCount(database.orm)).toBe(11);
});

const TRACES_OF_USE: [string, SQL][] = [
  [
    "documents",
    sql`with file as (
          insert into files (content, mime_type) values ('pdf', 'application/pdf') returning id)
        insert into documents
          (category, name, file_id, size_bytes, mime_type, added_at, updated_at)
        select 'handbook', 'Handbook', id, 3, 'application/pdf', now(), now() from file`,
  ],
  [
    "folders",
    sql`insert into document_folders (category, name, created_at, updated_at)
        values ('handbook', '2026', now(), now())`,
  ],
  [
    "a changed category",
    sql`insert into record_history (record_type, record_id, operation, author_kind, cause_kind, changes)
        values ('document_category', 'payslips', 'updated', 'signed_in_user', 'edited_directly', '[]')`,
  ],
];

it.for(TRACES_OF_USE)(
  "keeps the categories of a company without people that has %s",
  async ([, trace]) => {
    const database = await databaseBeforeSetup();
    await database.orm.execute(trace);

    await database.migrate([]);

    expect(await categoryCount(database.orm)).toBe(11);
  },
);

/** A database from before a company chose its categories, when each started with eleven. */
async function databaseBeforeSetup() {
  const created = await createEmptyTestDatabase(inject("testRun"));
  onTestFinished(() => created.drop());
  const database = connectDatabase(created.url, createLogger("silent"));
  onTestFinished(() => database.close());
  await migrate(database.orm, {
    migrationsFolder: coreMigrationsBefore("0072_"),
    migrationsTable: CORE_JOURNAL_TABLE,
  });
  return database;
}

async function categoryCount(orm: Orm): Promise<number> {
  const { rows } = await orm.execute<{ count: number }>(
    sql`select count(*)::int as count from document_categories`,
  );
  return rows[0]!.count;
}
