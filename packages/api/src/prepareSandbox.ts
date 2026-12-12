import type { Logger } from "@getbroccoli/sdk";
import { sql } from "drizzle-orm";
import type { Transact } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { todayInUtc } from "@getbroccoli/sdk/dates";

import {
  connectDatabase,
  createBeforeCommitBus,
  MIGRATIONS_SCHEMA,
  postgresName,
  transactor,
} from "./core/db";
import { createEventBus } from "./core/events";
import { createSetupDemoService } from "./core/instance";
import { createJobRunner } from "./core/jobs";
import { claimPackageDemo, prepareSeedError, type PrepareSeed } from "./core/sandboxes";
import { createSecretBox, ensureSecret } from "./core/secrets";
import { createModules, type ModuleSettings, type OptionalModule } from "./modules";
import { demoPeople, prepareDemoPeople } from "./modules/demo";
import { createEmployeeSetupService } from "./modules/employees";
import { demoStartWith } from "./modules/imports";
import { prepareSettingsImport, type SettingsImport, type TimeOffSeedPart } from "./sandboxSeed";

/** Unused addresses: prepare reaches no service, and a sandbox deployment sends no mail and asks no AI. */
const UNREACHED = "http://127.0.0.1:9";

interface PrepareSandboxInput {
  databaseUrl: string;
  dataDir: string;
  ownerUserId: string;
  release: string;
  modules: readonly OptionalModule[];
  logger: Logger;
  seed?: PrepareSeed;
  timeOffSeed?: TimeOffSeedPart;
}

/**
 * Prepares a new sandbox database as the release does: applies every journal, then either sets up demo
 * people on the selected settings or, for a copy of live, links its demo people and claims the demo
 * parts of the modules it already runs. The credentialless sample owner takes live's owner id. All
 * user addresses are `<user id>@sandbox.invalid`.
 */
export async function prepareSandbox(input: PrepareSandboxInput): Promise<void> {
  const { databaseUrl, dataDir, ownerUserId, release, modules, logger } = input;
  const importSettings = prepareSettingsImport(
    input.seed ?? { startingData: "DEMO_DATA" },
    input.timeOffSeed,
  );
  const database = connectDatabase(databaseUrl, logger);
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(database.orm, createEventBus(logger), beforeCommit);
  const jobRunner = createJobRunner(databaseUrl, logger);
  try {
    // Read before migrating, which would add the rows this detection looks for.
    const liveCopy = input.seed?.startingData === "FULL_SNAPSHOT";
    const liveModuleIds = await modulesLiveRuns(database.orm, modules, liveCopy);
    const created = createModules(
      {
        dataDir,
        orm: database.orm,
        transact,
        logger,
        secretBox: createSecretBox(await ensureSecret(dataDir, "encryption-key")),
        jobs: jobRunner.queue,
      },
      sandboxSettings(release, modules),
    );
    await database.migrate(created.migrations);
    // Setup uses the release's normal before-commit handlers. Jobs wait for the serving process.
    for (const { eventsBeforeCommit } of created.manifests) {
      if (eventsBeforeCommit) beforeCommit.subscribe(eventsBeforeCommit);
    }
    await jobRunner.start(
      created.manifests.flatMap(({ jobs }) => (jobs ? [jobs] : [])),
      { work: false },
    );
    if (liveModuleIds) {
      // The copy holds live's people and settings: its demo people sign in, and only a module live
      // doesn't run yet gets sample data.
      await prepareLiveCopy(transact, liveModuleIds, modules);
      return;
    }
    const startDemo = importSettings
      ? await prepareSettingsDemo(importSettings)
      : await created.setupDemo.prepareStart();
    await startSandboxDemo(transact, ownerUserId, startDemo);
  } finally {
    try {
      await jobRunner.stop();
    } finally {
      await database.close();
    }
  }
}

type SandboxDemoStart = Parameters<
  ReturnType<typeof createSetupDemoService>["startSandboxDemo"]
>[3];

/**
 * A copy of live keeps its people and settings: links its demo people to sandbox users, and claims
 * the demo part of every module it already runs. Sample data may run only beside demo people, so
 * without them every module is claimed and none runs.
 */
async function prepareLiveCopy(
  transact: Transact,
  liveModuleIds: readonly string[],
  modules: readonly OptionalModule[],
) {
  const setup = createEmployeeSetupService();
  const system = PrincipalSecurityContext.system();
  await transact(async (tx) => {
    const hasDemoPeople = await setup.hasDemoEmployees(system, tx);
    const moduleIds = modules.map(({ definition: { id } }) => id);
    await claimPackageDemo(tx, hasDemoPeople ? liveModuleIds : moduleIds);
    await setup.linkDemoPeopleToUsers(system, tx, sandboxEmail);
  });
}

/**
 * The modules the copied database already runs, read before migrating: each module that ran live
 * recorded its journal, so only a module new to live has none. Null when the sandbox starts fresh.
 */
async function modulesLiveRuns(
  orm: ReturnType<typeof connectDatabase>["orm"],
  modules: readonly OptionalModule[],
  liveCopy: boolean,
): Promise<readonly string[] | null> {
  if (!liveCopy) return null;
  await requireCopiedData(orm);
  const { rows } = await orm.execute<{ table_name: string }>(
    sql`select table_name from information_schema.tables
        where table_schema = ${MIGRATIONS_SCHEMA}`,
  );
  const recorded = new Set(rows.map(({ table_name }) => table_name));
  return modules.flatMap(({ definition: { id }, migrations }) =>
    migrations && recorded.has(postgresName(migrations.table)) ? [id] : [],
  );
}

async function startSandboxDemo(
  transact: Transact,
  ownerUserId: string,
  startDemo: SandboxDemoStart,
) {
  const system = PrincipalSecurityContext.system();
  await transact(async (tx) => {
    await createSetupDemoService().startSandboxDemo(system, tx, ownerOf(ownerUserId), startDemo);
    await createEmployeeSetupService().linkDemoPeopleToUsers(system, tx, sandboxEmail);
  });
}

/** A snapshot seed keeps the copy's data; a destination with none must fail before migrating it. */
async function requireCopiedData(orm: ReturnType<typeof connectDatabase>["orm"]): Promise<void> {
  const { rows } = await orm.execute(
    sql`select to_regclass('public.employees') is not null as found`,
  );
  if (!rows[0]?.found) throw prepareSeedError("SEED_SOURCE_FAILED");
}

async function prepareSettingsDemo(importSettings: SettingsImport) {
  const fillPeople = await prepareDemoPeople();
  return demoStartWith(async (tx) => {
    await importSettings(tx);
    await fillPeople(tx);
  });
}

/** What prepare composes: a sandbox, which reaches no integration, running `modules`. */
function sandboxSettings(release: string, modules: readonly OptionalModule[]): ModuleSettings {
  return {
    // Only its mode and release matter here.
    deployment: {
      mode: "sandbox",
      sandboxId: "",
      runId: "",
      readoutToken: "",
      name: "",
      release,
      slot: "AGENT",
    },
    brandLookupUrl: null,
    slack: null,
    openRouter: { url: UNREACHED, key: null },
    broccoliAiUrl: null,
    resendApiUrl: UNREACHED,
    modules: [...modules],
    release,
  };
}

/** The sandbox's owner: live's owner id, named as the demo company's owner person. */
function ownerOf(userId: string): { id: string; name: string; email: string } {
  const { firstName, lastName } = demoPeople(todayInUtc()).find(({ isOwner }) => isOwner)!.employee;
  return { id: userId, name: `${firstName} ${lastName}`, email: sandboxEmail(userId) };
}

function sandboxEmail(userId: string): string {
  return `${userId}@sandbox.invalid`;
}
