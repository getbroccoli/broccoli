// Prepares a new sandbox database; live runs it as a process of its own with exactly
// DATABASE_URL (the sandbox role's), DATA_DIR (a temporary folder) and PREPARE_OWNER_USER_ID.
import { readFileSync } from "node:fs";

import { createLogger, prepareSandbox } from "@broccoli/api";

import { ENABLED_MODULES } from "./enabledModules";
import { optionalModules } from "./modules";

const { DATABASE_URL, DATA_DIR, PREPARE_OWNER_USER_ID } = process.env;
if (!DATABASE_URL || !DATA_DIR || !PREPARE_OWNER_USER_ID) {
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
