import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { sql } from "drizzle-orm";
import {
  expect,
  migrationPackage,
  prepareClaimedPackageMigrations,
  sandboxRows,
  test,
  testSandboxDatabases,
} from "#test/support";
import { MigrationFailed, MigrationRun, type PreparedMigration } from "./core/db";
import { liveDatabaseCopy } from "./core/sandboxes";
import { applySandboxPackageMigrations } from "./sandboxMigrations";

const first = {
  definition: { id: "acme.first", sdkRange: "*", dependsOn: [] },
  migrations: { table: "first_migrations", prepared: [migration(1, [1, 2]), migration(2, [3])] },
};
const second = {
  definition: { id: "acme.second", sdkRange: "*", dependsOn: ["acme.first"] },
  migrations: { table: "second_migrations", prepared: [migration(1, [4, 5])] },
};

test("fresh preparation applies the sandbox journal for a module named sandbox declaring no migrations", async ({
  databaseUrl,
  orm,
}) => {
  const plan = prepareClaimedPackageMigrations([migrationPackage("sandbox", "none")]);
  await applySandboxPackageMigrations({
    databaseUrl,
    modules: [],
    input: Readable.from([Buffer.from(JSON.stringify(plan))]),
    appliedPackageJournalsAllowed: false,
  });
  const applied = await orm.execute(
    sql`select exists(select 1 from drizzle.__sandbox_migrations) as applied`,
  );
  expect(applied.rows).toEqual([{ applied: true }]);
});

test("fresh preparation executes every declared statement in dependency and journal order on one connection", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(createSteps);
  await prepare(databaseUrl);

  const { rows } = await orm.execute<{ step: number; connection: number }>(
    sql`select step, connection from preparation_steps order by ordinal`,
  );
  expect(rows.map(({ step }) => step)).toEqual([1, 2, 3, 4, 5]);
  expect(new Set(rows.map(({ connection }) => connection)).size).toBe(1);
});

test("fresh preparation refuses a declared journal already applied by an ordinary migration", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(createSteps);
  const migrateOrdinary = () =>
    new MigrationRun({ connectionString: databaseUrl }).apply([
      { moduleId: second.definition.id, journal: second.migrations },
    ]);
  await migrateOrdinary();
  const steps = sql`select step from preparation_steps order by ordinal`;
  const journal = sql`select hash, created_at from drizzle.second_migrations order by created_at`;
  expect((await orm.execute(steps)).rows).toEqual([{ step: 4 }, { step: 5 }]);
  const before = (await orm.execute(journal)).rows;

  const preparation = prepare(databaseUrl);
  await expect(preparation).rejects.toBeInstanceOf(MigrationFailed);
  await expect(preparation).rejects.toMatchObject({
    journal: "second_migrations",
    moduleId: "acme.second",
    reason: "APPLIED_MIGRATION_DIFFERS",
  });
  expect((await orm.execute(steps)).rows).toEqual([{ step: 4 }, { step: 5 }]);
  expect((await orm.execute(journal)).rows).toEqual(before);

  await migrateOrdinary();
  expect((await orm.execute(steps)).rows).toEqual([{ step: 4 }, { step: 5 }]);
  expect((await orm.execute(journal)).rows).toEqual(before);
});

test("preparation of a live copy applies only the pending package migration", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(createSteps);
  await new MigrationRun({ connectionString: databaseUrl }).apply([
    { moduleId: first.definition.id, journal: first.migrations },
  ]);
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID();
  const password = randomBytes(32).toString("base64url");
  await databases.create(id, password);
  await databases.allowLogin(id, password);
  const targetUrl = databases.roleUrl(id, password);
  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  const updated = {
    ...first,
    migrations: {
      ...first.migrations,
      prepared: [...first.migrations.prepared, migration(3, [4])],
    },
  };
  const preparation = {
    databaseUrl: targetUrl,
    modules: [],
    input: Readable.from([Buffer.from(JSON.stringify([updated]))]),
    appliedPackageJournalsAllowed: true,
  };
  await applySandboxPackageMigrations(preparation);

  expect(
    await sandboxRows(targetUrl, "select step from preparation_steps order by ordinal"),
  ).toEqual([{ step: 1 }, { step: 2 }, { step: 3 }, { step: 4 }]);
});

const createSteps = sql`create table preparation_steps (
  ordinal integer generated always as identity, step integer not null,
  connection integer not null default pg_backend_pid()
)`;

function migration(when: number, steps: number[]): PreparedMigration {
  const statements = steps.map((step) => `insert into preparation_steps(step) values (${step})`);
  return {
    tag: `step_${when}`,
    when,
    hash: createHash("sha256").update(statements.join("--> statement-breakpoint")).digest("hex"),
    breakpoints: true,
    sql: statements,
  };
}

function prepare(databaseUrl: string) {
  return applySandboxPackageMigrations({
    databaseUrl,
    modules: [],
    input: Readable.from([Buffer.from(JSON.stringify([second, first]))]),
    appliedPackageJournalsAllowed: false,
  });
}
