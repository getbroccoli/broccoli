import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { valid, validRange } from "semver";
import { z } from "zod";

import type { PreparedMigration } from "../../../core/db";
import { moduleIdSchema } from "../../../utils";

import { migrationPlanEntry } from "./migrationPlan";
import { MANIFEST_PATH, MAX_ENTRIES, MAX_MANIFEST_BYTES, MAX_PATH_BYTES } from "./modulePackage";
import type { TarEntry } from "./tarArchive";

/** A package's `broccoli-module.json`: the module it holds and where its entries are. */
export type PackageManifest = z.infer<typeof manifestSchema>;

/** Reads and validates the package metadata without preparing statements for execution. */
export function parseManifest(entries: readonly TarEntry[]): PackageManifest {
  return readPackageMetadata(entries).manifest;
}

/** Reads and prepares a declared journal with the same SQL bytes Drizzle uses on disk. */
export function readPackageDeclaration(entries: readonly TarEntry[]) {
  const { manifest, journal } = readPackageMetadata(entries);
  return {
    manifest,
    migrations:
      journal &&
      Object.freeze({
        table: journal.table,
        prepared: Object.freeze(
          journal.entries.map((entry) =>
            Object.freeze(
              preparedEntry(entry, Object.freeze(entry.bytes.toString("utf8").split(BREAKPOINT))),
            ),
          ),
        ),
      }),
  };
}

/** Measures one canonical JSON package entry without creating its statement array. */
export function measureMigrationPackage(entries: readonly TarEntry[]) {
  const { manifest, journal } = readPackageMetadata(entries);
  if (manifest.migrations === undefined) return { legacy: true as const };
  const emptyStatements = journal && {
    table: journal.table,
    prepared: journal.entries.map((entry) => preparedEntry(entry, [])),
  };
  const envelope = JSON.stringify(migrationPlanEntry(manifest, emptyStatements));
  const statements =
    journal?.entries.reduce((bytes, entry) => bytes + encodedStatementsBytes(entry.bytes), 0) ?? 0;
  return { encodedBytes: Buffer.byteLength(envelope) + statements };
}

function readPackageMetadata(entries: readonly TarEntry[]) {
  const files = new Map(
    entries.filter(({ type }) => type === "file").map(({ path, content }) => [path, content]),
  );
  const manifest = parseFields(files.get(MANIFEST_PATH));
  if (!files.has(manifest.server) || !files.has(manifest.web)) {
    throw new Error("The manifest names an entry the package does not hold.");
  }
  const declaration = manifest.migrations?.journal;
  return {
    manifest,
    journal: declaration
      ? { table: declaration.table, entries: readJournal(files, declaration.root) }
      : undefined,
  };
}

const semverRange = z.string().refine((range) => validRange(range) !== null);
const journalDeclaration = z
  .object({
    root: z
      .string()
      .max(MAX_PATH_BYTES)
      .regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/),
    table: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/),
  })
  .strict();
const journalIndex = z.object({
  dialect: z.literal("postgresql"),
  entries: z.array(
    z.object({
      tag: z.string().regex(/^[a-zA-Z0-9_-]+$/),
      when: z.number().int().positive(),
      breakpoints: z.boolean(),
    }),
  ),
});
const manifestSchema = z.object({
  id: moduleIdSchema,
  version: z.string().refine((version) => valid(version) !== null),
  sdk: semverRange,
  webSdk: semverRange,
  dependsOn: z.array(z.string()),
  server: z.string().endsWith(".mjs"),
  web: z.string().startsWith("web/").endsWith(".js"),
  migrations: z
    .object({ formatVersion: z.literal(1), journal: journalDeclaration.nullable() })
    .strict()
    .optional(),
});

const MAX_JOURNAL_INDEX_BYTES = 256 * 1024;
const MAX_JOURNAL_STATEMENTS = 64 * 1024;
const BREAKPOINT = "--> statement-breakpoint";

type JournalEntry = z.infer<typeof journalIndex>["entries"][number] & { bytes: Buffer };

function readJournal(files: ReadonlyMap<string, Buffer>, root: string): JournalEntry[] {
  const index = files.get(`${root}/meta/_journal.json`);
  if (!index) throw new Error("The declared migration journal is missing its index.");
  if (index.length > MAX_JOURNAL_INDEX_BYTES) {
    throw new Error("The declared migration journal index is too large.");
  }
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const raw: unknown = JSON.parse(decoder.decode(index));
  const sqlFiles = [...files.keys()].filter(
    (path) =>
      path.startsWith(`${root}/`) && /^[a-zA-Z0-9_-]+\.sql$/.test(path.slice(root.length + 1)),
  );
  if (
    typeof raw !== "object" ||
    !raw ||
    !("entries" in raw) ||
    !Array.isArray(raw.entries) ||
    raw.entries.length > Math.min(MAX_ENTRIES, sqlFiles.length)
  ) {
    throw new Error("The declared migration journal has an invalid entry count.");
  }
  const { entries } = journalIndex.parse(raw);
  const tags = new Set<string>();
  let latest = 0;
  let statements = 0;
  return entries.map((entry) => {
    const { tag, when } = entry;
    const bytes = files.get(`${root}/${tag}.sql`);
    if (when <= latest || tags.has(tag) || !bytes?.length) {
      throw new Error("The declared migration journal has an invalid entry.");
    }
    tags.add(tag);
    latest = when;
    for (const statement of statementBytes(bytes)) {
      if (!isUtf8(statement)) throw new Error("The declared migration SQL is not UTF-8.");
      if (++statements > MAX_JOURNAL_STATEMENTS) {
        throw new Error("The declared migration journal has too many statements.");
      }
    }
    return { ...entry, bytes };
  });
}

function preparedEntry(
  { tag, when, breakpoints, bytes }: JournalEntry,
  sql: readonly string[],
): PreparedMigration {
  return { tag, when, breakpoints, hash: createHash("sha256").update(bytes).digest("hex"), sql };
}

function* statementBytes(bytes: Buffer): Generator<Buffer> {
  let from = 0;
  for (let end = bytes.indexOf(BREAKPOINT); end !== -1; end = bytes.indexOf(BREAKPOINT, from)) {
    yield bytes.subarray(from, end);
    from = end + BREAKPOINT.length;
  }
  yield bytes.subarray(from);
}

/** The contents of the JSON statement array, excluding its two brackets. */
function encodedStatementsBytes(sql: Buffer): number {
  let size = -1; // The first statement has no preceding comma.
  for (const statement of statementBytes(sql)) {
    size += statement.length + 3; // Two quotes and one comma.
    for (const byte of statement) {
      if (
        byte === 0x22 ||
        byte === 0x5c ||
        byte === 8 ||
        byte === 9 ||
        byte === 10 ||
        byte === 12 ||
        byte === 13
      ) {
        size += 1;
      } else if (byte < 0x20) {
        size += 5;
      }
    }
  }
  return size;
}

function parseFields(content: Buffer | undefined): PackageManifest {
  if (content === undefined) throw new Error("The package has no manifest.");
  if (content.length > MAX_MANIFEST_BYTES) {
    throw new Error(`The manifest is larger than ${MAX_MANIFEST_BYTES / 1024} KiB.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(content.toString("utf8"));
  } catch {
    throw new Error("The manifest is not JSON.");
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) throw new Error("The manifest's fields are invalid.");
  return parsed.data;
}
