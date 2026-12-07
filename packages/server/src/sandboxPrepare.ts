// Prepares a new sandbox database; live runs it as a process of its own with exactly
// DATABASE_URL (the sandbox role's), DATA_DIR (a temporary folder) and PREPARE_OWNER_USER_ID.
import { readFileSync } from "node:fs";

import {
  applySandboxPackageMigrations,
  createLogger,
  MigrationFailed,
  migrationExitCode,
  prepareSandbox,
} from "@broccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { optionalModules } from "./modules";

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
    });
    process.exit(0);
  } catch (error) {
    process.exit(error instanceof MigrationFailed ? migrationExitCode(error.reason) : 1);
  } finally {
    clearTimeout(deadline);
  }
} else if (!DATABASE_URL || !DATA_DIR || !PREPARE_OWNER_USER_ID) {
  process.stderr.write("DATABASE_URL, DATA_DIR and PREPARE_OWNER_USER_ID are required\n");
  process.exit(2);
}
const logger = createLogger("info");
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
  logger,
});
