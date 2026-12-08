import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { MigrationFailed } from "./migrationFailure";
import type { MigrationJournal } from "./preparedMigrations";

export async function readLineage({
  moduleId,
  journal,
}: {
  moduleId: string | undefined;
  journal: MigrationJournal;
}) {
  if (journal.prepared) {
    return {
      entries: journal.prepared,
      expected: new Set(journal.prepared.map(({ when, hash }) => `${when}:${hash}`)),
    };
  }
  try {
    const folder = fileURLToPath(journal.folder);
    const entries = await readJournalEntries(folder);
    const expected = new Set<string>();
    for (const { tag, when } of entries) {
      const migrationSql = await readFile(join(folder, `${tag}.sql`), "utf8");
      expected.add(`${when}:${createHash("sha256").update(migrationSql).digest("hex")}`);
    }
    return { entries, expected };
  } catch (error) {
    throw new MigrationFailed(
      { journal: journal.table, moduleId, reason: "JOURNAL_APPLY_FAILED" },
      error,
    );
  }
}

export async function readJournalEntries(folder: string): Promise<{ tag: string; when: number }[]> {
  const file = join(folder, "meta", "_journal.json");
  const { entries } = JSON.parse(await readFile(file, "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  return entries;
}
