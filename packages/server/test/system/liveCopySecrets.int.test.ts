import { sql } from "@getbroccoli/sdk/db";
import type { Orm } from "@getbroccoli/sdk/db";
import { expect, test } from "#test/support";
// The production list is internal to the API. Only the server fixture migrates every built-in module.
// eslint-disable-next-line boundaries/no-unknown-dependencies
import { LIVE_COPY_SECRETS } from "../../../api/src/core/sandboxes/adapters/liveCopySecrets";

test("the strip list accounts for secret-looking columns in the composed database", async ({
  orm,
}) => {
  expect(await unlistedSecretColumns(orm)).toEqual([]);
});

test("the guard reports an unlisted secret-looking column in a new module schema", async ({
  orm,
}) => {
  await orm.execute(sql`create schema sample_module`);
  await orm.execute(sql`create table sample_module.connections (service_credential text)`);

  expect(await unlistedSecretColumns(orm)).toContain(
    "sample_module.connections.service_credential",
  );
});

test("the strip list names only existing tables and columns", async ({ orm }) => {
  const { rows } = await columns(orm);
  const tables = new Set(rows.map(({ table_name }) => table_name));
  const names = new Set(rows.map(({ table_name, column_name }) => `${table_name}.${column_name}`));

  expect(
    Array.from<string>(LIVE_COPY_SECRETS.deleteRows).filter((name) => !tables.has(name)),
  ).toEqual([]);
  expect(
    [...LIVE_COPY_SECRETS.nullColumns, ...Object.keys(LIVE_COPY_SECRETS.allowed)].filter(
      (name) => !names.has(name),
    ),
  ).toEqual([]);
});

async function unlistedSecretColumns(orm: Orm) {
  const { rows } = await columns(orm);
  const deleted = new Set<string>(LIVE_COPY_SECRETS.deleteRows);
  const accountedFor = new Set<string>([
    ...LIVE_COPY_SECRETS.nullColumns,
    ...Object.keys(LIVE_COPY_SECRETS.allowed),
  ]);
  return rows
    .filter(({ column_name }) => /token|secret|password|credential/i.test(column_name))
    .filter(
      ({ table_name, column_name }) =>
        !deleted.has(table_name) && !accountedFor.has(`${table_name}.${column_name}`),
    )
    .map(({ table_name, column_name }) => `${table_name}.${column_name}`);
}

function columns(orm: Orm) {
  return orm.execute<{ table_name: string; column_name: string }>(sql`
    select case when table_schema = 'public' then table_name
                else table_schema || '.' || table_name end as table_name,
           column_name
    from information_schema.columns
    where table_schema not in ('pgboss', 'pg_catalog', 'information_schema')
    order by table_schema, table_name, column_name
  `);
}
