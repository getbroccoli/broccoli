import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { sql } from "drizzle-orm";
import { MigrationFailed } from "@broccoli/api";
import {
  expect,
  startTestBroccoliServer,
  tempSandboxFolder,
  test,
  waitForStartup,
} from "#test/support";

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
  } = await orm.execute<{ core: number; sandbox: number; time_off: number }>(sql`
    select ${coreAndSandboxCounts},
           (select count(*)::int from drizzle.__time_off_migrations) as time_off`);
  expect(JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"))).toEqual({
    journals: [
      { journal: "__drizzle_migrations", applied: counts!.core },
      { journal: "__sandbox_migrations", applied: counts!.sandbox },
      { journal: "__time_off_migrations", applied: counts!.time_off },
    ],
  });
});

test("a changed applied migration records only the completed journals and the differing journal", async ({
  databaseUrl,
  orm,
}) => {
  const dataDir = await tempSandboxFolder();
  await orm.execute(
    sql`update drizzle.__time_off_migrations set hash = repeat('0',64) where id = (select min(id) from drizzle.__time_off_migrations)`,
  );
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
