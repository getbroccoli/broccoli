import { expect, test } from "vitest";

import { checkDefinitionMatchesManifest, parseServerEntry } from "./serverEntry";

const packageFolder = "/packages/fleet";
const definition = {
  id: "x",
  version: "0.1.0",
  sdkRange: "^0.1.0",
  dependsOn: ["employees", "records"],
  create: () => ({ name: "x" }),
};
const manifest = {
  id: "x",
  version: "0.1.0",
  sdk: "^0.1.0",
  webSdk: "^0.1.0",
  dependsOn: ["employees", "records"],
  server: "server/index.mjs",
  web: "web/index.js",
};

test.each([
  ["a missing definition", {}],
  ["a create property that is not a function", { definition: { ...definition, create: "x" } }],
  ["a dependency that is not a string", { definition: { ...definition, dependsOn: [1] } }],
  [
    "a migrations folder given as a string",
    {
      definition,
      migrations: { folder: "file:///packages/fleet/drizzle", table: "__fleet_migrations" },
    },
  ],
])("refuses a server entry with %s", (_, entry) => {
  expect(() => parseServerEntry(entry, packageFolder)).toThrow(
    "The server entry does not export a module definition and its migrations.",
  );
});

test("refuses a migrations folder outside the package", () => {
  const migrations = {
    folder: new URL("file:///packages/fleet-other/drizzle"),
    table: "__fleet_migrations",
  };

  expect(() => parseServerEntry({ definition, migrations }, packageFolder)).toThrow(
    "The server entry's migrations are outside its package.",
  );
});

test("returns the definition and its migrations inside the package", () => {
  const migrations = {
    folder: new URL("file:///packages/fleet/drizzle"),
    table: "__fleet_migrations",
  };

  expect(parseServerEntry({ definition, migrations }, packageFolder)).toEqual({
    definition,
    migrations,
  });
});

test("keeps the parsed migrations folder when the exported URL changes", () => {
  const folder = new URL("file:///packages/fleet/drizzle");
  const originalHref = folder.href;
  const migrations = { folder, table: "__fleet_migrations" };

  const parsed = parseServerEntry({ definition, migrations }, packageFolder);
  folder.pathname = "/elsewhere";

  expect(parsed.migrations?.folder.href).toBe(originalHref);
});

test.each([
  ["version", { version: "0.1.1" }],
  ["SDK range", { sdkRange: "^0.2.0" }],
  ["dependency order", { dependsOn: ["records", "employees"] }],
])("refuses a definition whose %s differs from the manifest", (_, change) => {
  expect(() => checkDefinitionMatchesManifest({ ...definition, ...change }, manifest)).toThrow(
    "The server definition differs from its manifest.",
  );
});
