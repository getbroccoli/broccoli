import { sql } from "@getbroccoli/sdk/db";

import { expect, test } from "#test/support";

test("the database refuses an item with an unknown status", async ({ orm }) => {
  const insert = orm.execute(sql`
    insert into example_items (reference, date, status) values ('I-1', '2026-12-04', 'drivng')
  `);

  await expect(insert).rejects.toMatchObject({ cause: { code: "23514" } });
});
