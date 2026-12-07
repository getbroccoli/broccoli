import { createHash } from "node:crypto";
import { valid, validRange } from "semver";
import { z } from "zod";

import type { PreparedMigration } from "../../../core/db";

import { MANIFEST_PATH, MAX_MANIFEST_BYTES, MAX_PATH_BYTES } from "./modulePackage";
import type { TarEntry } from "./tarArchive";

/** A package's `broccoli-module.json`: the module it holds and where its entries are. */
export type PackageManifest = z.infer<typeof manifestSchema>;

/** The package's manifest, read once from its entries; refuses one that is missing, too large or wrong. */
export function parseManifest(entries: readonly TarEntry[]): PackageManifest {
  return readPackageDeclaration(entries).manifest;
}

/** Reads and prepares a declared journal with the same SQL bytes Drizzle uses on disk. */
export function readPackageDeclaration(entries: readonly TarEntry[]) {
  const files = new Map(
    entries.filter(({ type }) => type === "file").map(({ path, content }) => [path, content]),
  );
  const manifest = parseFields(files.get(MANIFEST_PATH));
  if (!files.has(manifest.server) || !files.has(manifest.web)) {
    throw new Error("The manifest names an entry the package does not hold.");
  }
  const declared = manifest.migrations?.journal;
  return {
    manifest,
    migrations: declared
      ? Object.freeze({ table: declared.table, prepared: prepareJournal(files, declared.root) })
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
  id: z.string().min(1),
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

function prepareJournal(
  files: ReadonlyMap<string, Buffer>,
  root: string,
): readonly PreparedMigration[] {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const index = files.get(`${root}/meta/_journal.json`);
  if (!index) throw new Error("The declared migration journal is missing its index.");
  const { entries } = journalIndex.parse(JSON.parse(decoder.decode(index)));
  const tags = new Set<string>();
  let latest = 0;
  return Object.freeze(
    entries.map(({ tag, when, breakpoints }) => {
      const bytes = files.get(`${root}/${tag}.sql`);
      if (when <= latest || tags.has(tag) || !bytes?.length) {
        throw new Error("The declared migration journal has an invalid entry.");
      }
      tags.add(tag);
      latest = when;
      return Object.freeze({
        tag,
        when,
        breakpoints,
        hash: createHash("sha256").update(bytes).digest("hex"),
        sql: Object.freeze(decoder.decode(bytes).split("--> statement-breakpoint")),
      });
    }),
  );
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
