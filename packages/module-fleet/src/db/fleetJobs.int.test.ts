import { sql } from "@broccoli/sdk/db";

import { expect, test } from "#test/support";

test("the database refuses a job with an unknown status", async ({ orm }) => {
  const insert = orm.execute(sql`
    insert into fleet_jobs (reference, date, status) values ('J-1', '2026-12-04', 'drivng')
  `);

  await expect(insert).rejects.toMatchObject({ cause: { code: "23514" } });
});
