import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildExamplePackage, examplePackageDirectory } from "./buildExamplePackage";

/** Builds the example module at the requested version from a temporary copy with its own package.sh. */
export function buildExampleVersion(options: {
  version: string;
  addMigration?: boolean;
  editAppliedMigration?: boolean;
}): { path: string; digest: string } {
  const folder = examplePackageDirectory();
  const path = join(folder, "broccoli-module.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as { version: string };
  manifest.version = options.version;
  writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
  if (options.addMigration) addNotes(folder);
  if (options.editAppliedMigration) {
    const migration = join(folder, "drizzle/0001_requests.sql");
    const sql = readFileSync(migration, "utf8");
    const details = '\t"details" text NOT NULL,';
    if (!sql.includes(details)) throw new Error("Missing example request details column.");
    writeFileSync(migration, sql.replace(details, details + '\n\t"phone" text,'));
  }
  return buildExamplePackage(folder);
}

function addNotes(folder: string) {
  writeFileSync(
    join(folder, "drizzle/0002_notes.sql"),
    'CREATE TABLE "example_notes" (\n\t"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,\n\t"name" text NOT NULL\n);\n',
  );
  const path = join(folder, "drizzle/meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as { entries: unknown[] };
  journal.entries.push({
    idx: 2,
    version: "7",
    when: 1796500000000,
    tag: "0002_notes",
    breakpoints: true,
  });
  writeFileSync(path, JSON.stringify(journal, null, 2) + "\n");
}
