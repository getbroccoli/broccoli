import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFleetPackage } from "./buildFleetPackage";

/** Builds Fleet at the requested version from a temporary copy with its own package.sh. */
export function buildFleetVersion(options: {
  version: string;
  addMigration?: boolean;
  editAppliedMigration?: boolean;
}): { path: string; digest: string } {
  const source = fileURLToPath(new URL("../../", import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), "broccoli-fleet-"));
  process.once("exit", () => rmSync(folder, { recursive: true, force: true }));
  cpSync(source, folder, {
    recursive: true,
    filter: (path) => !["node_modules", "dist"].includes(basename(path)),
  });
  symlinkSync(join(source, "node_modules"), join(folder, "node_modules"), "dir");
  const path = join(folder, "broccoli-module.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as { version: string };
  manifest.version = options.version;
  writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
  if (options.addMigration) addDepots(folder);
  if (options.editAppliedMigration) {
    const migration = join(folder, "drizzle/0001_service_requests.sql");
    const sql = readFileSync(migration, "utf8");
    const details = '\t"details" text NOT NULL,';
    if (!sql.includes(details)) throw new Error("Missing Fleet details column.");
    writeFileSync(migration, sql.replace(details, details + '\n\t"phone" text,'));
  }
  return buildFleetPackage(folder);
}

function addDepots(folder: string) {
  writeFileSync(
    join(folder, "drizzle/0002_depots.sql"),
    'CREATE TABLE "fleet_depots" (\n\t"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,\n\t"name" text NOT NULL\n);\n',
  );
  const path = join(folder, "drizzle/meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as { entries: unknown[] };
  journal.entries.push({
    idx: 2,
    version: "7",
    when: 1796500000000,
    tag: "0002_depots",
    breakpoints: true,
  });
  writeFileSync(path, JSON.stringify(journal, null, 2) + "\n");
}
