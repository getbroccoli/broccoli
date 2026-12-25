import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, inject, it, onTestFinished } from "vitest";

import { coreMigrationsBefore, createEmptyTestDatabase, createLogger } from "#test/support";

import { CORE_JOURNAL_TABLE, connectDatabase } from ".";

const run = inject("testRun");

it("gives every stored working week the code of the nation it named", async () => {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  const database = connectDatabase(db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  await migrate(database.orm, {
    migrationsFolder: coreMigrationsBefore("0077_"),
    migrationsTable: CORE_JOURNAL_TABLE,
  });
  await database.orm.execute(sql`
    insert into working_pattern_versions
      (working_pattern_id, status, revision, monday_minutes, tuesday_minutes, wednesday_minutes,
       thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes, bank_holiday_calendar)
    select id, 'published', revision, 450, 450, 450, 450, 450, 0, 0, calendar
    from working_patterns,
      (values (2, 'scotland'), (3, 'northern_ireland')) as weeks (revision, calendar)
  `);

  await database.migrate([]);

  const { rows } = await database.orm.execute(sql`
    select bank_holiday_calendar as calendar from working_pattern_versions order by revision
  `);
  expect(rows).toEqual([{ calendar: "GB-ENG" }, { calendar: "GB-SCT" }, { calendar: "GB-NIR" }]);
});
