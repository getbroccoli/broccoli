import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { onTestFinished } from "vitest";

/** A folder of core's migrations up to, not including, the one whose tag starts with `prefix`. */
export function coreMigrationsBefore(prefix: string): string {
  const sourceFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), "broccoli-migrations-before-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const journal = JSON.parse(readFileSync(join(sourceFolder, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  } & Record<string, unknown>;
  const end = journal.entries.findIndex(({ tag }) => tag.startsWith(prefix));
  if (end === -1) throw new Error(`No core migration starts with "${prefix}"`);
  const entries = journal.entries.slice(0, end);
  mkdirSync(join(folder, "meta"), { recursive: true });
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const { tag } of entries) {
    copyFileSync(join(sourceFolder, `${tag}.sql`), join(folder, `${tag}.sql`));
  }
  return folder;
}
