import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, inject, it, onTestFinished } from "vitest";

import { coreMigrationsBefore, createEmptyTestDatabase, createLogger } from "#test/support";

import { CORE_JOURNAL_TABLE, connectDatabase } from ".";

const run = inject("testRun");

it("keeps the access every token had, in each of its areas", async () => {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  const database = connectDatabase(db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  await migrate(database.orm, {
    migrationsFolder: coreMigrationsBefore("0082_"),
    migrationsTable: CORE_JOURNAL_TABLE,
  });
  await database.orm.execute(sql`
    insert into "user" (id, name, email) values ('sam', 'Sam', 'sam@example.com')
  `);
  await database.orm.execute(sql`
    insert into agent_tokens (user_id, name, secret_hash, modules, access, expires_at) values
      ('sam', 'Reader', 'a', '{timeOff,employees}', 'READ_ONLY', now()),
      ('sam', 'Writer', 'b', '{timeOff,employees}', 'READ_AND_WRITE', now())
  `);

  await database.migrate([]);

  const { rows } = await database.orm.execute(sql`
    select name, modules, write_modules from agent_tokens order by name
  `);
  const modules = ["timeOff", "employees"];
  expect(rows).toEqual([
    { name: "Reader", modules, write_modules: [] },
    { name: "Writer", modules, write_modules: modules },
  ]);
});
