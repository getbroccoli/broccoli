import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { sql } from "drizzle-orm";
import { MigrationFailed } from "@getbroccoli/api";
import {
  expect,
  startTestBroccoliServer,
  tempSandboxFolder,
  test,
  waitForStartup,
} from "#test/support";
import { INVENTORY_MENU_WARNINGS } from "./inventoryMenuWarnings";

const sandbox = () => ({
  sandboxId: randomUUID(),
  runId: randomUUID(),
  readoutToken: randomUUID(),
  name: "Demo",
  release: "1.0",
});
const coreAndSandboxCounts = sql`
  (select count(*)::int from drizzle.__drizzle_migrations) as core,
  (select count(*)::int from drizzle.__sandbox_migrations) as sandbox`;

const editTimeOffHash = sql`update drizzle.__time_off_migrations set hash = repeat('0',64) where id = (select min(id) from drizzle.__time_off_migrations)`;

test("a sandbox records all migration counts before startup resolves", async ({
  databaseUrl,
  orm,
}) => {
  const dataDir = await tempSandboxFolder();
  const server = await startTestBroccoliServer(databaseUrl, { sandbox: sandbox(), dataDir });
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  const {
    rows: [counts],
  } = await orm.execute<{
    core: number;
    sandbox: number;
    time_off: number;
    expenses: number;
    inventory: number;
  }>(sql`
    select ${coreAndSandboxCounts},
           (select count(*)::int from drizzle.__time_off_migrations) as time_off,
           (select count(*)::int from drizzle.__expenses_migrations) as expenses,
           (select count(*)::int from drizzle.__inventory_migrations) as inventory`);
  expect(JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"))).toEqual({
    journals: [
      { journal: "__drizzle_migrations", applied: counts!.core },
      { journal: "__sandbox_migrations", applied: counts!.sandbox },
      { journal: "__time_off_migrations", applied: counts!.time_off },
      { journal: "__expenses_migrations", applied: counts!.expenses },
      { journal: "__inventory_migrations", applied: counts!.inventory },
    ],
    warnings: INVENTORY_MENU_WARNINGS,
  });
});

test("a changed applied migration records only the completed journals and the differing journal", async ({
  databaseUrl,
  orm,
}) => {
  const dataDir = await tempSandboxFolder();
  await orm.execute(editTimeOffHash);
  await expect(
    startTestBroccoliServer(databaseUrl, { sandbox: sandbox(), dataDir }),
  ).rejects.toBeInstanceOf(MigrationFailed);
  const {
    rows: [counts],
  } = await orm.execute<{ core: number; sandbox: number }>(sql`select ${coreAndSandboxCounts}`);
  expect(JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"))).toEqual({
    journals: [
      { journal: "__drizzle_migrations", applied: counts!.core },
      { journal: "__sandbox_migrations", applied: counts!.sandbox },
    ],
    differs: "__time_off_migrations",
    warnings: INVENTORY_MENU_WARNINGS,
  });
});

test("self-hosted startup leaves the release-step file absent", async ({ databaseUrl }) => {
  const dataDir = await tempSandboxFolder();
  const server = await startTestBroccoliServer(databaseUrl, { dataDir });
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  await expect(readFile(join(dataDir, "release-step.json"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

test("a sandbox becomes ready when its release-step report cannot be written", async ({
  databaseUrl,
}) => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "release-step.json"));
  const server = await startTestBroccoliServer(databaseUrl, { sandbox: sandbox(), dataDir });
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
});

test("a sandbox reports the migration failure when its release-step report cannot be written", async ({
  databaseUrl,
  orm,
}) => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "release-step.json"));
  await orm.execute(editTimeOffHash);
  const startup = startTestBroccoliServer(databaseUrl, { sandbox: sandbox(), dataDir });
  await expect(startup).rejects.toBeInstanceOf(MigrationFailed);
  await expect(startup).rejects.toMatchObject({
    reason: "APPLIED_MIGRATION_DIFFERS",
    journal: "__time_off_migrations",
  });
});
