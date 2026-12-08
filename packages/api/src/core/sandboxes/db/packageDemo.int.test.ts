import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { createLogger, expect, test, testSandboxDatabases, testTransactor } from "#test/support";
import { connectDatabase, SANDBOX_JOURNAL } from "../../db";
import { claimPackageDemo } from "./packageDemo";

test("only the first claim of a sandbox database wins and records when", async ({
  databaseUrl,
}) => {
  const db = await sandboxDatabase(databaseUrl);
  const transact = testTransactor(db.orm);

  const first = await transact((tx) => claimPackageDemo(tx));
  const second = await transact((tx) => claimPackageDemo(tx));

  expect([first, second]).toEqual([true, false]);
  const { rows } = await db.orm.execute<{ filled_at: string | null }>(
    sql`select filled_at from sandbox_package_demo`,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]?.filled_at).not.toBeNull();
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
