import type { Logger } from "@getbroccoli/sdk";
import { sql } from "drizzle-orm";
import type { Transact } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { todayInUtc } from "@getbroccoli/sdk/dates";

import { connectDatabase, createBeforeCommitBus, transactor } from "./core/db";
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
 * Prepares a new sandbox database as the release does: applies every journal, then in one
 * transaction sets up demo people on the selected settings. The credentialless sample owner
 * takes live's owner id. All user addresses are `<user id>@sandbox.invalid`.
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
    if (input.seed?.startingData === "FULL_SNAPSHOT") await requireCopiedData(database.orm);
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
    if (input.seed?.startingData === "FULL_SNAPSHOT") {
      // The copy holds live's people and settings; only the package demo claim is made, no demo.
      await transact((tx) => claimPackageDemo(tx));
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
