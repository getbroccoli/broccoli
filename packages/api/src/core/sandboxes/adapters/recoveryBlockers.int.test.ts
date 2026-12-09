import { sql, type Orm } from "@getbroccoli/sdk/db";

import { expect, test } from "#test/support";
import { recoveryBlockers } from "./recoveryBlockers";

test("a database without large objects or event triggers blocks nothing", async ({ orm }) => {
  expect(await recoveryBlockers(sessionOf(orm))).toEqual({
    largeObjects: false,
    eventTriggers: false,
  });
});

test("a large object blocks recovery", async ({ orm }) => {
  await orm.execute(sql`select pg_catalog.lo_from_bytea(0, 'attachment')`);

  expect(await recoveryBlockers(sessionOf(orm))).toMatchObject({ largeObjects: true });
});

test("an event trigger blocks recovery", async ({ orm }) => {
  await orm.execute(sql`
    create function public.note_ddl() returns event_trigger language plpgsql as 'begin end';
    create event trigger note_ddl on ddl_command_start execute function public.note_ddl();
  `);

  expect(await recoveryBlockers(sessionOf(orm))).toMatchObject({ eventTriggers: true });
});

function sessionOf(orm: Orm) {
  return { executeSql: (text: string) => orm.execute(sql.raw(text)) };
}
