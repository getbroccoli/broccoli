import { createHash } from "node:crypto";
import { expect, test } from "vitest";

import { parseManifest, readPackageDeclaration } from "./packageManifest";
import type { TarEntry } from "./tarArchive";

const manifest = {
  id: "x",
  version: "0.1.0",
  sdk: "^0.1.0",
  webSdk: "^0.1.0",
  dependsOn: [],
  server: "server/index.mjs",
  web: "web/index.js",
};

test("refuses a package missing its manifest", () => {
  expect(() => parseManifest([])).toThrow("The package has no manifest.");
});

test("refuses a manifest larger than 64 KiB", () => {
  expect(() => parseManifest(entries(Buffer.alloc(65537, " ")))).toThrow(
    "The manifest is larger than 64 KiB.",
  );
});

test("refuses a manifest that is not JSON", () => {
  expect(() => parseManifest(entries(Buffer.from("example")))).toThrow("The manifest is not JSON.");
});

test.each([
  ["a non-semver version", { version: "soon" }],
  ["an invalid SDK range", { sdk: "soon" }],
  ["a server entry without the .mjs extension", { server: "web/index.js" }],
])("refuses %s", (_, change) => {
  const content = Buffer.from(JSON.stringify({ ...manifest, ...change }));

  expect(() => parseManifest(entries(content))).toThrow("The manifest's fields are invalid.");
});

test.each([
  ["server", { server: "server/missing.mjs" }],
  ["web", { web: "web/missing.js" }],
])("refuses a manifest naming a missing %s file", (_, change) => {
  const content = Buffer.from(JSON.stringify({ ...manifest, ...change }));

  expect(() => parseManifest(entries(content))).toThrow(
    "The manifest names an entry the package does not hold.",
  );
});

test.each(["index.js", "web/index.mjs", "server/x.js"])(
  "refuses the web entry %s even when the file is in the package",
  (web) => {
    const content = Buffer.from(JSON.stringify({ ...manifest, web }));
    const archive = [
      ...entries(content),
      { path: web, type: "file" as const, content: Buffer.alloc(0) },
    ];

    expect(() => parseManifest(archive)).toThrow();
  },
);

test("accepts a web/index.js entry present in the package", () => {
  expect(parseManifest(entries(Buffer.from(JSON.stringify(manifest)))).web).toBe("web/index.js");
});

test("accepts a manifest with an unknown key and omits that key", () => {
  const content = Buffer.from(JSON.stringify({ ...manifest, note: "example" }));

  expect(parseManifest(entries(content))).toEqual(manifest);
});

const migrations = { formatVersion: 1, journal: { root: "drizzle", table: "example_migrations" } };
const journalEntries = [
  { idx: 0, version: "7", when: 1700000000000, tag: "0000_example", breakpoints: true },
  { idx: 1, version: "7", when: 1700000000001, tag: "0001_labels", breakpoints: true },
];
const firstSql = "create table example_items (id integer primary key);\n";
const labelStatements = [`select 'Café "menu"';\r\n`, "\nselect '茶';\n"];
const labelSql = labelStatements.join("--> statement-breakpoint");
const sqlFiles: TarEntry[] = [
  { path: "drizzle/0001_labels.sql", type: "file", content: Buffer.from(labelSql) },
  { path: "drizzle/0000_example.sql", type: "file", content: Buffer.from(firstSql) },
];
const declared = { ...manifest, migrations };
const declaredFiles = entries(Buffer.from(JSON.stringify(declared)));
const journalFiles = [journalIndex(journalEntries), ...sqlFiles];

test("reads the declared journal from a package containing the index and its SQL", () => {
  expect(parseManifest([...declaredFiles, ...journalFiles])).toEqual(declared);
});

test("refuses an out-of-order journal in upload metadata even when every SQL file exists", () => {
  const index = journalIndex([...journalEntries].reverse());
  expect(() => parseManifest([...declaredFiles, index, ...sqlFiles])).toThrow();
});

test("keeps the original UTF-8 SQL and hashes in journal order when the archive bytes change", () => {
  const files = journalFiles.map((file) => ({ ...file, content: Buffer.from(file.content) }));
  const declaration = readPackageDeclaration([...declaredFiles, ...files]);
  for (const file of files) file.content.fill(" ");

  expect(declaration.migrations?.prepared).toEqual([
    {
      tag: "0000_example",
      when: 1700000000000,
      breakpoints: true,
      hash: createHash("sha256").update(firstSql).digest("hex"),
      sql: [firstSql],
    },
    {
      tag: "0001_labels",
      when: 1700000000001,
      breakpoints: true,
      hash: createHash("sha256").update(labelSql).digest("hex"),
      sql: labelStatements,
    },
  ]);
});

test("preserves an explicit declaration of no migrations", () => {
  const declared = { ...manifest, migrations: { formatVersion: 1, journal: null } };
  expect(parseManifest(entries(Buffer.from(JSON.stringify(declared))))).toEqual(declared);
});

test.each([
  ["an unsupported format", { ...migrations, formatVersion: 2 }],
  [
    "an invalid table name",
    { ...migrations, journal: { ...migrations.journal, table: "example records" } },
  ],
])("refuses a migration declaration with %s", (_, declaration) => {
  const content = Buffer.from(JSON.stringify({ ...manifest, migrations: declaration }));
  expect(() => parseManifest([...entries(content), ...journalFiles])).toThrow();
});

test.each(journalFiles.map((file) => file.path))(
  "refuses a declared journal missing %s",
  (path) => {
    const content = Buffer.from(JSON.stringify({ ...manifest, migrations }));
    const archive = [...entries(content), ...journalFiles.filter((file) => file.path !== path)];
    expect(() => parseManifest(archive)).toThrow();
  },
);

function journalIndex(records: typeof journalEntries): TarEntry {
  return {
    path: "drizzle/meta/_journal.json",
    type: "file",
    content: Buffer.from(JSON.stringify({ version: "7", dialect: "postgresql", entries: records })),
  };
}

function entries(content: Buffer): TarEntry[] {
  return [
    { path: "broccoli-module.json", type: "file", content },
    { path: manifest.server, type: "file", content: Buffer.alloc(0) },
    { path: manifest.web, type: "file", content: Buffer.alloc(0) },
  ];
}
