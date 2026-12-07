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
const journalFiles: TarEntry[] = [
  {
    path: "drizzle/meta/_journal.json",
    type: "file",
    content: Buffer.from(
      JSON.stringify({
        version: "7",
        dialect: "postgresql",
        entries: [
          { idx: 0, version: "7", when: 1700000000000, tag: "0000_example", breakpoints: true },
        ],
      }),
    ),
  },
  {
    path: "drizzle/0000_example.sql",
    type: "file",
    content: Buffer.from("create table example_items (id integer primary key);"),
  },
];

test("reads the declared journal from a package containing the index and its SQL", () => {
  const declared = { ...manifest, migrations };
  expect(
    parseManifest([...entries(Buffer.from(JSON.stringify(declared))), ...journalFiles]),
  ).toEqual(declared);
});

test("keeps the prepared SQL and its hash when the source bytes change", () => {
  const statements = ["create table example_items (id integer);\n", "\nselect 1;\n"];
  const bytes = Buffer.from(statements.join("--> statement-breakpoint"));
  const hash = createHash("sha256").update(bytes).digest("hex");
  const files = journalFiles.map((file) =>
    file.path.endsWith(".sql") ? { ...file, content: bytes } : file,
  );
  const content = Buffer.from(JSON.stringify({ ...manifest, migrations }));

  const declaration = readPackageDeclaration([...entries(content), ...files]);
  bytes.fill(" ");

  expect(declaration.migrations?.prepared).toMatchObject([{ sql: statements, hash }]);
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

function entries(content: Buffer): TarEntry[] {
  return [
    { path: "broccoli-module.json", type: "file", content },
    { path: manifest.server, type: "file", content: Buffer.alloc(0) },
    { path: manifest.web, type: "file", content: Buffer.alloc(0) },
  ];
}
