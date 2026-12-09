import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { loadLiveBuildPackages } from "@getbroccoli/api";
import { migrationPackage, storedCandidate } from "@getbroccoli/api/testing";
import { buildExampleVersion } from "@getbroccoli/module-example/testing";
import {
  confirmedBuild,
  expect,
  modulePackages,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  startTestBroccoliServer,
  storeSandboxExample,
  tempSandboxFolder,
  testLiveImage,
  waitForStartup,
} from "#test/support";

test(
  "boots the exact confirmed Example archive and refuses its changed applied journal on restart",
  { timeout: 90_000 },
  async ({ live, orm, databaseUrl }) => {
    const selected = await storeSandboxExample(live);
    await storeSandboxExample(live, "0.1.1");
    await seedBuildApproval(orm, [selected.entry.digest], confirmedBuild());
    const loaded = await loadLiveBuildPackages({
      orm,
      logger: live.dependencies.logger,
      dataDir: await tempSandboxFolder(),
      ...testLiveImage,
    });
    try {
      expect(
        loaded.modules.map(({ definition, web }) => [
          definition.id,
          definition.version,
          web?.digest,
        ]),
      ).toEqual([[selected.entry.moduleId, selected.entry.version, selected.entry.digest]]);
      // Ordinary live still accepts edits to built-in migration history.
      await orm.execute(sql`update drizzle.__drizzle_migrations set hash = repeat('0',64)
      where id = (select min(id) from drizzle.__drizzle_migrations)`);
      const boot = () => startTestBroccoliServer(databaseUrl, { modules: loaded.modules });
      const running = await boot();
      try {
        expect(await waitForStartup(running)).toMatchObject({ status: "ready" });
      } finally {
        await running.stop();
      }

      await orm.execute(sql`update drizzle.__example_migrations set hash = repeat('0',64)
      where id = (select min(id) from drizzle.__example_migrations)`);
      await expect(boot().then((server) => server.stop())).rejects.toMatchObject({
        reason: "APPLIED_MIGRATION_DIFFERS",
        moduleId: selected.entry.moduleId,
        journal: "__example_migrations",
      });
    } finally {
      await loaded.removeStaging();
    }
  },
);

test.for([
  { outcome: "applies an appended migration", editAppliedMigration: false },
  { outcome: "refuses an edited applied migration before appending", editAppliedMigration: true },
])(
  "$outcome from the next confirmed Example archive and preserves the unchanged module",
  { timeout: 90_000 },
  async ({ editAppliedMigration }, { live, orm, databaseUrl }) => {
    const example = await storeSandboxExample(live);
    const unchanged = await storedCandidate(live, migrationPackage("acme.unchanged"));
    const packages = [example.entry.digest, unchanged.digest];
    await seedBuildApproval(orm, packages, {
      ...confirmedBuild(),
      build: { release: "0.9", releaseIdentity: "sha256:" + "2".repeat(64), packages },
    });

    const dataDir = await tempSandboxFolder();
    const boot = (digests: string[]) => bootConfirmedPackages(live, databaseUrl, dataDir, digests);
    const journal = async (table: string) => {
      const { rows } = await orm.execute<{ id: number; hash: string; created_at: string }>(sql`
        select id, hash, created_at::text from drizzle.${sql.identifier(table)} order by id
      `);
      return rows;
    };
    const hasNotesTable = async () => {
      const { rows } = await orm.execute<{ present: boolean }>(
        sql`select to_regclass('public.example_notes') is not null as present`,
      );
      return rows[0]!.present;
    };

    await boot(packages);
    const previous = await journal("__example_migrations");
    const unchangedRows = await journal("example_migrations");
    expect(previous).toHaveLength(2);
    expect(unchangedRows).toHaveLength(1);
    expect(await hasNotesTable()).toBe(false);

    const version = "0.1.1";
    using archive = buildExampleVersion({ version, addMigration: true, editAppliedMigration });
    const next = await storedCandidate(live, {
      moduleId: example.entry.moduleId,
      version,
      digest: archive.digest,
      bytes: await readFile(archive.path),
    });
    const nextPackages = [next.digest, unchanged.digest];
    await seedBuildApproval(orm, nextPackages, confirmedBuild(2n));
    if (editAppliedMigration) {
      await expect(boot(nextPackages)).rejects.toMatchObject({
        reason: "APPLIED_MIGRATION_DIFFERS",
        moduleId: "acme.example",
        journal: "__example_migrations",
      });
      expect(await journal("__example_migrations")).toEqual(previous);
    } else {
      await boot(nextPackages);
      const applied = await journal("__example_migrations");
      expect(applied.slice(0, -1)).toEqual(previous);
      expect(applied.at(-1)?.created_at).toBe("1796500000000");
      expect(applied.at(-1)?.hash).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(await hasNotesTable()).toBe(!editAppliedMigration);
    expect(await journal("example_migrations")).toEqual(unchangedRows);
  },
);

test.for(["missing", "different"] as const)(
  "refuses %s confirmed package bytes",
  { timeout: 90_000 },
  async (fault, { live, orm }) => {
    const selected = await storeSandboxExample(live);
    await seedBuildApproval(orm, [selected.entry.digest], confirmedBuild());
    if (fault === "missing") {
      await orm.delete(modulePackages).where(eq(modulePackages.id, selected.packageId));
    } else {
      const other = await storeSandboxExample(live, "0.1.1");
      await orm
        .update(modulePackages)
        .set({ fileId: other.fileId })
        .where(eq(modulePackages.id, selected.packageId));
    }

    const dataDir = await tempSandboxFolder();
    const load = loadLiveBuildPackages({
      orm,
      logger: live.dependencies.logger,
      dataDir,
      ...testLiveImage,
    }).then((loaded) => loaded.removeStaging());
    if (fault === "different") {
      await expect(load).rejects.toMatchObject({
        reason: "DIGEST_MISMATCH",
        digest: selected.entry.digest,
      });
    } else {
      await expect(load).rejects.toThrow(/missing|unavailable|not found/i);
    }
    await expect(load).rejects.not.toThrow(dataDir);
  },
);

async function bootConfirmedPackages(
  live: SandboxLive,
  databaseUrl: string,
  dataDir: string,
  digests: string[],
) {
  const { orm, logger } = live.dependencies;
  const loaded = await loadLiveBuildPackages({ orm, logger, dataDir, ...testLiveImage });
  try {
    expect(loaded.modules.map(({ web }) => web?.digest)).toEqual(digests);
    const server = await startTestBroccoliServer(databaseUrl, {
      modules: loaded.modules,
      dataDir,
      releaseIdentity: testLiveImage.releaseIdentity,
    });
    try {
      expect(await waitForStartup(server)).toMatchObject({ status: "ready" });
    } finally {
      await server.stop();
    }
  } finally {
    await loaded.removeStaging();
  }
}
