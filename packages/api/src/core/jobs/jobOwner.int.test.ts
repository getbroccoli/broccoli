import { sql } from "drizzle-orm";
import { expect, test } from "#test/support";

import { acquireJobOwner } from "./jobOwner";

test("builds a valid index concurrently on the job owner session", async ({ databaseUrl, orm }) => {
  await orm.execute(sql`create table public.job_index_fixture (job_id integer)`);
  const owner = await acquireJobOwner(databaseUrl);
  try {
    await owner.db.executeSql(
      "create index concurrently job_index_fixture_id on public.job_index_fixture (job_id)",
    );
    const index = await orm.execute(sql`
      select indisvalid from pg_catalog.pg_index
      where indrelid = 'public.job_index_fixture'::regclass
        and indexrelid = to_regclass('public.job_index_fixture_id')`);
    expect(index.rows).toEqual([{ indisvalid: true }]);
  } finally {
    await owner.close();
  }
});
