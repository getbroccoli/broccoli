import { expect, test } from "vitest";

import { parseManifest } from "./packageManifest";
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

function entries(content: Buffer): TarEntry[] {
  return [
    { path: "broccoli-module.json", type: "file", content },
    { path: manifest.server, type: "file", content: Buffer.alloc(0) },
    { path: manifest.web, type: "file", content: Buffer.alloc(0) },
  ];
}
