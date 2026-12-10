import type { Logger } from "@getbroccoli/sdk";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { connectDatabase, createBeforeCommitBus, transactor } from "./db";
import type { Env } from "./env";
import { createEventBus } from "./events";
import { createJobRunner } from "./jobs";
import type { Modules } from "./moduleManifest";
import { createSecretBox, ensureSecret } from "./secrets";

/**
 * Runs `createModules` and its start checks without serving, for a sandbox package check: its
 * database is never reached, since module creation queries nothing and the job runner never starts.
 */
export async function checkModules(
  env: Pick<Env, "databaseUrl" | "dataDir">,
  logger: Logger,
  createModules: (dependencies: ModuleDependencies) => Modules | Promise<Modules>,
): Promise<void> {
  const database = connectDatabase(env.databaseUrl, logger);
  try {
    await createModules({
      dataDir: env.dataDir,
      orm: database.orm,
      transact: transactor(database.orm, createEventBus(logger), createBeforeCommitBus()),
      logger,
      secretBox: createSecretBox(await ensureSecret(env.dataDir, "encryption-key")),
      jobs: createJobRunner(env.databaseUrl, logger).queue,
    });
  } finally {
    await database.close();
  }
}
