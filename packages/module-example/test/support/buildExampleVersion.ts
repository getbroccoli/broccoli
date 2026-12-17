import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildExamplePackage } from "./buildExamplePackage";

/** Builds the example module at the requested version from a temporary copy with its own package.sh. */
export function buildExampleVersion(options: {
  version: string;
  addMigration?: boolean;
  editAppliedMigration?: boolean;
}): ReturnType<typeof buildExamplePackage> {
  return buildExamplePackage((folder) => {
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
  });
}

/** Example's own migrations in order, as its Drizzle journal lists them. */
export function exampleJournal(): { tag: string; when: number }[] {
  const file = new URL("../../drizzle/meta/_journal.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string; when: number }[] })
    .entries;
}

/** Adds a notes table as the migration after Example's last one. */
function addNotes(folder: string) {
  const path = join(folder, "drizzle/meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as {
    entries: { when: number; [key: string]: unknown }[];
  };
  const idx = journal.entries.length;
  const tag = `${String(idx).padStart(4, "0")}_notes`;
  writeFileSync(
    join(folder, `drizzle/${tag}.sql`),
    'CREATE TABLE "example_notes" (\n\t"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,\n\t"name" text NOT NULL\n);\n',
  );
  journal.entries.push({
    idx,
    version: "7",
    when: journal.entries.at(-1)!.when + 1,
    tag,
    breakpoints: true,
  });
  writeFileSync(path, JSON.stringify(journal, null, 2) + "\n");
}
