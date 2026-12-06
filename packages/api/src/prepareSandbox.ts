import type { Logger } from "@broccoli/sdk";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import { todayInUtc } from "@broccoli/sdk/dates";

import { connectDatabase, createBeforeCommitBus, transactor } from "./core/db";
import { createEventBus } from "./core/events";
import { createSetupDemoService } from "./core/instance";
import { createJobRunner } from "./core/jobs";
import { createSecretBox, ensureSecret } from "./core/secrets";
import { createModules, type ModuleSettings, type OptionalModule } from "./modules";
import { demoPeople } from "./modules/demo";
import { createEmployeeSetupService } from "./modules/employees";

/** Unused addresses: prepare reaches no service, and a sandbox deployment sends no mail and asks no AI. */
const UNREACHED = "http://127.0.0.1:9";

/**
 * Prepares a new sandbox database as the release does: applies every journal, then in one
 * transaction finishes setup with the demo company, owned by a credentialless user with live's
 * owner id, and gives every demo person a credentialless user. Addresses are `<user id>@sandbox.invalid`.
 */
export async function prepareSandbox({
  databaseUrl,
  dataDir,
  ownerUserId,
  release,
  modules,
  logger,
}: {
  databaseUrl: string;
  dataDir: string;
  ownerUserId: string;
  release: string;
  modules: readonly OptionalModule[];
  logger: Logger;
}): Promise<void> {
  const system = PrincipalSecurityContext.system();
  const database = connectDatabase(databaseUrl, logger);
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(database.orm, createEventBus(logger), beforeCommit);
  const jobRunner = createJobRunner(databaseUrl, logger);
  try {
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
    // Demo changes start processes and approvals as they do in setup; the child works their jobs.
    for (const { eventsBeforeCommit } of created.manifests) {
      if (eventsBeforeCommit) beforeCommit.subscribe(eventsBeforeCommit);
    }
    await jobRunner.start(
      created.manifests.flatMap(({ jobs }) => (jobs ? [jobs] : [])),
      { work: false },
    );
    const startDemo = await created.setupDemo.prepareStart();
    await transact(async (tx) => {
      await createSetupDemoService().startSandboxDemo(system, tx, ownerOf(ownerUserId), startDemo);
      await createEmployeeSetupService().linkDemoPeopleToUsers(system, tx, sandboxEmail);
    });
  } finally {
    await jobRunner.stop();
    await database.close();
  }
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
