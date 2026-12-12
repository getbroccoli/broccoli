import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ormOf, sql } from "@getbroccoli/sdk/db";
import { onTestFinished } from "vitest";

import { createJobRunner, createLogger, expect, test, TEST_SECRET_BOX } from "#test/support";
import { connectDatabase } from "./core/db";
import { createModules, type OptionalModule } from "./modules";
import { prepareSandbox } from "./prepareSandbox";

test("a live copy fills only the package whose journal is new to the copy", async ({
  databaseUrl,
  seed,
  transact,
}) => {
  const logger = createLogger("silent");
  const database = connectDatabase(databaseUrl, logger);
  onTestFinished(() => database.close());
  using folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-prepare-sandbox-"));
  const owner = await seed.owner();
  await seed.employee({ isDemo: true });
  await database.orm.execute(sql`create table demo_rows (module text not null)`);
  const released = samplePackage(
    "acme.released",
    `released_${"journal_".repeat(7)}migrations`,
    folder.path,
  );
  const candidate = samplePackage("acme.candidate", "candidate_migrations", folder.path);
  await database.migrate([{ moduleId: released.definition.id, journal: released.migrations }]);

  await prepareSandbox({
    databaseUrl,
    dataDir: folder.path,
    ownerUserId: owner.user!.userId,
    release: "1.0",
    modules: [],
    logger,
    seed: { startingData: "FULL_SNAPSHOT" },
  });
  const build = createModules(
    {
      dataDir: folder.path,
      orm: database.orm,
      transact,
      logger,
      secretBox: TEST_SECRET_BOX,
      jobs: createJobRunner(databaseUrl, logger).queue,
    },
    {
      deployment: {
        mode: "sandbox",
        sandboxId: "",
        runId: "",
        readoutToken: "",
        name: "",
        release: "1.0",
        slot: "AGENT",
      },
      release: "1.0",
      modules: [released, candidate],
      brandLookupUrl: null,
      slack: null,
      broccoliAiUrl: null,
      openRouter: { url: "https://example.com", key: null },
      resendApiUrl: "https://example.com",
    },
  );
  await database.migrate(build.migrations);
  await build.loadDeclarations();
  await build.loadDeclarations();

  const { rows } = await database.orm.execute(sql`select module from demo_rows order by module`);
  expect(rows).toEqual([{ module: "acme.candidate" }]);
});

function samplePackage(id: string, table: string, folder: string) {
  return {
    definition: {
      id,
      version: "0.1.0",
      sdkRange: "^0.1.0",
      dependsOn: [],
      create: () => ({
        name: id,
        parts: {
          demo: {
            fill: async (_ctx, tx) => {
              await ormOf(tx).execute(sql`insert into demo_rows (module) values (${id})`);
            },
          },
        },
      }),
    },
    migrations: {
      table,
      prepared: [
        { tag: "0000_initial", when: 1, hash: "initial", breakpoints: false, sql: ["select 1"] },
      ],
    },
    web: { digest: `sha256:${"0".repeat(64)}`, folder, entry: "web/index.js", files: [] },
  } satisfies OptionalModule;
}
