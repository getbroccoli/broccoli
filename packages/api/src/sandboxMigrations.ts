import { spawn } from "node:child_process";

import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE, MigrationRun, SANDBOX_JOURNAL } from "./core/db";
import { SANDBOX_CHILD_UID, SandboxMigrationProofFailed } from "./core/sandboxes";
import {
  encodeMigrationPlan,
  prepareClaimedPackageMigrations,
  readMigrationPlan,
} from "./modules/modulePackages";
import { orderOptionalModules, type OptionalModule } from "./modules/optionalModule";

type Packages = Parameters<typeof prepareClaimedPackageMigrations>[0];

/** Proves archive-declared SQL before handover. False selects ordinary legacy browsing. */
export async function proveSandboxMigrations(
  [executable, ...args]: readonly string[],
  packages: Packages,
  databaseUrl: string,
  signal: AbortSignal,
  appliedPackageJournalsAllowed: boolean,
): Promise<boolean> {
  signal.throwIfAborted();
  const declared = prepareClaimedPackageMigrations(packages);
  if (!declared) return false;
  const input = encodeMigrationPlan(declared);
  signal.throwIfAborted();
  const child = spawn(executable!, args, {
    uid: SANDBOX_CHILD_UID,
    gid: SANDBOX_CHILD_UID,
    env: {
      DATABASE_URL: databaseUrl,
      ...(appliedPackageJournalsAllowed && { APPLIED_PACKAGE_JOURNALS_ALLOWED: "true" }),
    },
    stdio: ["pipe", "ignore", "ignore", "ipc"],
  });
  const cancel = () => {
    if (child.connected) child.send("cancel", () => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await new Promise<void>((resolve, reject) => {
      const failed = () => reject(new Error("Sandbox package migration stopped"));
      child.once("error", failed);
      child.once("close", (code) => {
        if (code === 0) return resolve();
        if (code === APPLIED_MIGRATION_DIFFERS_EXIT_CODE && !signal.aborted)
          return reject(new SandboxMigrationProofFailed("APPLIED_MIGRATION_DIFFERS"));
        failed();
      });
      child.stdin?.once("error", failed);
      child.stdin?.end(input);
    });
    signal.throwIfAborted();
    return true;
  } finally {
    if (child.connected) cancel();
    signal.removeEventListener("abort", cancel);
  }
}

/** The trusted sandbox process reads only the parent's bounded, prepared input. */
export async function applySandboxPackageMigrations({
  databaseUrl,
  modules,
  input,
  appliedPackageJournalsAllowed,
}: {
  databaseUrl: string;
  modules: readonly OptionalModule[];
  input: AsyncIterable<Buffer>;
  appliedPackageJournalsAllowed: boolean;
}): Promise<void> {
  const declared = await readMigrationPlan(input);
  const freshPackageJournals = new Set(
    declared.flatMap(({ migrations }) => (migrations ? [migrations] : [])),
  );
  const ordered = orderOptionalModules([...modules, ...declared]);
  const migrations = ordered.flatMap(({ definition, migrations }) =>
    migrations ? [{ moduleId: definition.id, journal: migrations }] : [],
  );
  await new MigrationRun({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    lock_timeout: 5_000,
    statement_timeout: 20_000,
  }).apply([SANDBOX_JOURNAL, ...migrations], {
    checkLineage: true,
    freshPackageJournals,
    // A copy of live or a kept database holds applied journals: lineage checks them and only new entries run.
    appliedPackageJournalsAllowed,
  });
}
