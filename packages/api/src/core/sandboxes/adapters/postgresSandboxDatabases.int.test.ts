import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import pg from "pg";
import { sql } from "drizzle-orm";

import { expect, sandboxRows, test, testSandboxDatabases } from "#test/support";
import { createPostgresSandboxDatabases } from "../adapters";
import { sandboxDatabaseName } from "../domain";

test("creates one login with bounded privileges when creation is repeated", async ({
  databaseUrl,
  orm,
}) => {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID();
  await databases.create(id, "first-password");
  await databases.create(id, "first-password");
  const { rows } = await orm.execute(
    sql`select rolsuper, rolcreatedb, rolcreaterole, rolinherit, rolreplication, rolbypassrls, rolcanlogin, rolconnlimit from pg_roles where rolname=${sandboxDatabaseName(id)}`,
  );
  expect(rows).toEqual([
    {
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolinherit: false,
      rolreplication: false,
      rolbypassrls: false,
      rolcanlogin: true,
      rolconnlimit: 10,
    },
  ]);
});

test("grants the sandbox role a connection only to its own sandbox", async ({
  orm,
  databaseUrl,
}) => {
  const databases = testSandboxDatabases(databaseUrl);
  const first = randomUUID(),
    second = randomUUID();
  await databases.create(first, "first-password");
  await databases.create(second, "second-password");
  const own = sandboxDatabaseName(first),
    other = sandboxDatabaseName(second);
  const { rows } =
    await orm.execute(sql`select datname, has_database_privilege(${own},oid,'CONNECT') as allowed,
 exists(select from aclexplode(coalesce(datacl,acldefault('d',datdba))) where grantee=0 and privilege_type='CONNECT') as public
 from pg_database where datname in (${own},${other},'postgres','template1')`);
  expect(rows).toHaveLength(4);
  expect(rows).toEqual(
    expect.arrayContaining(
      [own, other, "postgres", "template1"].map((datname) => ({
        datname,
        allowed: datname === own,
        public: false,
      })),
    ),
  );
});

test("creates twenty sandboxes at once, five times over, each reachable only by its own role", async ({
  orm,
  databaseUrl,
}) => {
  const databases = testSandboxDatabases(databaseUrl);
  const ids = Array.from({ length: 20 }, () => randomUUID());
  const names = ids.map(sandboxDatabaseName);
  // Each round starts like a fresh server, where PUBLIC may connect, so the creates really revoke and race.
  for (let round = 0; round < 5; round++) {
    await orm.execute(sql`grant connect on database postgres to public`);
    await orm.execute(sql`grant connect on database template1 to public`);
    await Promise.all(ids.map((id, index) => databases.create(id, `password-${index}`)));
  }

  for (const role of names) {
    const { rows } = await orm.execute(sql`select datname from pg_database
 where datname in (${sql.join(
   [...names, "postgres", "template1"].map((name) => sql`${name}`),
   sql`,`,
 )})
 and has_database_privilege(${role},oid,'CONNECT')`);
    expect(rows).toEqual([{ datname: role }]);
  }
});

test("ending login disables the role and closes its sessions", async ({ orm, databaseUrl }) => {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID(),
    role = sandboxDatabaseName(id);
  await databases.create(id, "first-password");
  await databases.allowLogin(id, "next-password");
  const client = new pg.Client({ connectionString: databases.roleUrl(id, "next-password") });
  client.on("error", () => {}); // Postgres terminates this connection when the login ends.
  await client.connect();
  try {
    expect((await client.query("select current_user")).rows).toEqual([{ current_user: role }]);
    await databases.endLogin(id);
    await databases.endLogin(id);
    await expect(
      sandboxRows(databases.roleUrl(id, "next-password"), "select 1"),
    ).rejects.toMatchObject({ code: "28000" });
    expect(
      (await orm.execute(sql`select rolcanlogin from pg_roles where rolname=${role}`)).rows,
    ).toEqual([{ rolcanlogin: false }]);
    await expect
      .poll(
        async () =>
          (await orm.execute(sql`select pid from pg_stat_activity where usename=${role}`)).rows,
      )
      .toEqual([]);
  } finally {
    await client.end();
  }
});

test("dropping a sandbox twice removes its database and login", async ({ databaseUrl, orm }) => {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID(),
    name = sandboxDatabaseName(id);
  await databases.create(id, "first-password");
  await databases.drop(id);
  await databases.drop(id);
  await databases.endLogin(id);
  expect(
    (await orm.execute(sql`select datname from pg_database where datname=${name}`)).rows,
  ).toEqual([]);
  expect((await orm.execute(sql`select rolname from pg_roles where rolname=${name}`)).rows).toEqual(
    [],
  );
});

test("reports free bytes on the filesystem holding its data folder", async ({ databaseUrl }) => {
  const url = new URL(databaseUrl);
  const databases = createPostgresSandboxDatabases({
    dataFolder: tmpdir(),
    server: { host: url.hostname, port: Number(url.port || 5432) },
    admin: () =>
      Promise.resolve({
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
      }),
  });
  expect(await databases.freeBytes()).toBeGreaterThan(0);
});
