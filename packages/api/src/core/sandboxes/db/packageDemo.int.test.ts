import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { createLogger, expect, test, testSandboxDatabases, testTransactor } from "#test/support";
import { connectDatabase, SANDBOX_JOURNAL } from "../../db";
import { claimPackageDemo } from "./packageDemo";

test("each demo key's first claim wins and records when", async ({ databaseUrl }) => {
  const db = await sandboxDatabase(databaseUrl);
  const transact = testTransactor(db.orm);

  const first = await transact((tx) => claimPackageDemo(tx, ["acme_first_migrations"]));
  const second = await transact((tx) =>
    claimPackageDemo(tx, ["acme_first_migrations", "acme.second"]),
  );

  expect(first).toEqual(new Set(["acme_first_migrations"]));
  expect(second).toEqual(new Set(["acme.second"]));
  const { rows } = await db.orm.execute<{ module: string; filled: boolean }>(
    sql`select module, filled_at is not null as filled from sandbox_package_demo`,
  );
  expect(new Set(rows)).toEqual(
    new Set([
      { module: "acme_first_migrations", filled: true },
      { module: "acme.second", filled: true },
    ]),
  );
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
