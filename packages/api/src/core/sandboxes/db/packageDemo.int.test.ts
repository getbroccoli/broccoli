import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { createLogger, expect, test, testSandboxDatabases, testTransactor } from "#test/support";
import { connectDatabase, SANDBOX_JOURNAL } from "../../db";
import { claimPackageDemo } from "./packageDemo";

test("each module's first claim wins and records when", async ({ databaseUrl }) => {
  const db = await sandboxDatabase(databaseUrl);
  const transact = testTransactor(db.orm);

  const first = await transact((tx) => claimPackageDemo(tx, ["acme.first"]));
  const second = await transact((tx) => claimPackageDemo(tx, ["acme.first", "acme.second"]));

  expect(first).toEqual(new Set(["acme.first"]));
  expect(second).toEqual(new Set(["acme.second"]));
  const { rows } = await db.orm.execute<{ module_id: string; filled: boolean }>(
    sql`select module_id, filled_at is not null as filled
        from sandbox_package_demo order by module_id`,
  );
  expect(rows).toEqual([
    { module_id: "acme.first", filled: true },
    { module_id: "acme.second", filled: true },
  ]);
});

async function sandboxDatabase(databaseUrl: string) {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID();
  await databases.create(id, "demo-test");
  const db = connectDatabase(databases.roleUrl(id, "demo-test"), createLogger("silent"));
  onTestFinished(() => db.close());
  await db.migrate([SANDBOX_JOURNAL]);
  return db;
}
