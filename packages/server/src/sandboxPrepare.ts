// The trusted prepare child receives the sandbox role, a temporary folder, and the owner ID.
// The release's starting data comes from a bounded stdin message.
import { readFileSync } from "node:fs";

import {
  APPLIED_MIGRATION_DIFFERS_EXIT_CODE,
  applySandboxPackageMigrations,
  createLogger,
  MigrationFailed,
  migrationExitCode,
  prepareSandbox,
  readPrepareSeed,
} from "@getbroccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { builtInTimeOffSeed, optionalModules } from "./modules";

const { DATABASE_URL, DATA_DIR, PREPARE_OWNER_USER_ID } = process.env;
if (process.argv[2] === "--declared-migrations") {
  if (!DATABASE_URL || !process.connected) process.exit(2);
  const deadline = setTimeout(() => process.exit(1), 50_000);
  process.once("disconnect", () => process.exit(1));
  process.on("message", (message) => {
    if (message === "cancel") process.exit(1);
  });
  try {
    await applySandboxPackageMigrations({
      databaseUrl: DATABASE_URL,
      modules: optionalModules(ENABLED_MODULES),
      input: process.stdin as AsyncIterable<Buffer>,
      appliedPackageJournalsAllowed: process.env.APPLIED_PACKAGE_JOURNALS_ALLOWED === "true",
    });
    process.exit(0);
  } catch (error) {
    if (!(error instanceof MigrationFailed)) process.exit(1);
    if (error.reason === "KNOWN_MIGRATION_NOT_APPLIED") {
      process.exit(APPLIED_MIGRATION_DIFFERS_EXIT_CODE);
    }
    process.exit(migrationExitCode(error.reason));
  } finally {
    clearTimeout(deadline);
  }
} else if (!DATABASE_URL || !DATA_DIR || !PREPARE_OWNER_USER_ID) {
  process.stderr.write("DATABASE_URL, DATA_DIR and PREPARE_OWNER_USER_ID are required\n");
  process.exit(2);
}

try {
  const seed = await readPrepareSeed(process.stdin);
  await prepareSandbox({
    databaseUrl: DATABASE_URL,
    dataDir: DATA_DIR,
    ownerUserId: PREPARE_OWNER_USER_ID,
    release: (
      JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
        version: string;
      }
    ).version,
    modules: optionalModules(ENABLED_MODULES),
    seed,
    timeOffSeed: builtInTimeOffSeed(ENABLED_MODULES),
    logger: createLogger("silent"),
  });
} catch (error) {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  const outcome = code === "SEED_TOO_LARGE" || code === "INVALID_SEED" ? code : "PREPARE_FAILED";
  process.stderr.write(`${outcome}\n`);
  process.exitCode = 1;
}
