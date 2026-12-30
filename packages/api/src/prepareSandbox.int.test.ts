import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ormOf, sql } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { onTestFinished } from "vitest";

import {
  createJobRunner,
  createLogger,
  expect,
  test,
  TEST_SECRET_BOX,
  type TestSeed,
} from "#test/support";
import { connectDatabase, type Database } from "./core/db";
import { permissionProfiles } from "./core/security";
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
      googleRoutesUrl: "https://example.com",
      ecbHistoryUrl: null,
    },
  );
  await database.migrate(build.migrations);
  await build.loadDeclarations();
  await build.loadDeclarations();

  const { rows } = await database.orm.execute(sql`select module from demo_rows order by module`);
  expect(rows).toEqual([{ module: "acme.candidate" }]);
});

test("prepares a live copy whose demo person has no People Partner profile", async ({
  databaseUrl,
  seed,
}) => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-prepare-sandbox-"));
  const held = await heldProfilesAfterPrepare({ databaseUrl, dataDir: folder.path, seed });

  expect(held).toEqual([]);
});

test("never gives a deactivated People Partner profile in a live copy", async ({
  databaseUrl,
  seed,
}) => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-prepare-sandbox-"));
  const held = await heldProfilesAfterPrepare({
    databaseUrl,
    dataDir: folder.path,
    seed,
    beforePrepare: async (database) => {
      await database.orm.insert(permissionProfiles).values({
        key: PEOPLE_PARTNER_KEY,
        builtIn: false,
        active: false,
        label: "People Partner",
        description: "Books and manages time off for everyone, as HR does.",
      });
    },
  });

  expect(held.map(({ profile }) => profile)).not.toContain(PEOPLE_PARTNER_KEY);
});

function samplePackage(id: string, table: string, folder: string) {
  return {
    definition: {
      id,
      version: "0.1.0",
      sdkRange: SDK_VERSION,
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

/** The fixed key of the demo People Partner profile a live may already store, active or not. */
const PEOPLE_PARTNER_KEY = "custom.0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e70";

/** Nadia Hussain, the demo HR person prepare looks up. */
const HR_PERSON_EMAIL = "nadia.hussain@example.com";

/**
 * Prepares a FULL_SNAPSHOT copy of a database holding Nadia Hussain as the demo HR person — running
 * `beforePrepare` on the copy first — and returns the permission profiles she holds afterwards.
 */
async function heldProfilesAfterPrepare({
  databaseUrl,
  dataDir,
  seed,
  beforePrepare = async () => {},
}: {
  databaseUrl: string;
  dataDir: string;
  seed: TestSeed;
  beforePrepare?: (database: Database) => Promise<void>;
}): Promise<{ profile: string }[]> {
  const logger = createLogger("silent");
  const database = connectDatabase(databaseUrl, logger);
  onTestFinished(() => database.close());
  const owner = await seed.owner();
  await seed.employee({
    firstName: "Nadia",
    lastName: "Hussain",
    email: HR_PERSON_EMAIL,
    isDemo: true,
  });
  await beforePrepare(database);
  await prepareSandbox({
    databaseUrl,
    dataDir,
    ownerUserId: owner.user!.userId,
    release: "1.0",
    modules: [],
    logger,
    seed: { startingData: "FULL_SNAPSHOT" },
  });
  const { rows } = await database.orm.execute<{ profile: string }>(
    sql`select profile from user_permission_profiles up
        join employees e on e.user_id = up.user_id
        where e.email = ${HR_PERSON_EMAIL}`,
  );
  return rows;
}
