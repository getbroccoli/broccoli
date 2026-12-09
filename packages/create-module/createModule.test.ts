import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

const bin = fileURLToPath(new URL("./index.mjs", import.meta.url));
const template = fileURLToPath(new URL("./template/", import.meta.url));

test("copies the template into a new folder, naming its ignore file .gitignore", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const folder = join(scratch.path, "modules", "parking");

  const result = createModule(folder);

  expect(result.status).toBe(0);
  const expected = filesIn(template).map((file) => (file === "gitignore" ? ".gitignore" : file));
  expect(filesIn(folder)).toEqual(expected.sort());
});

test("refuses a folder that already holds a file, leaving it untouched", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  writeFileSync(join(folder.path, "notes.txt"), "mine");

  const result = createModule(folder.path);

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe(`${folder.path} already exists and is not empty.`);
  expect(readdirSync(folder.path)).toEqual(["notes.txt"]);
  expect(readFileSync(join(folder.path, "notes.txt"), "utf8")).toBe("mine");
});

test("refuses to run without a folder", () => {
  const result = createModule();

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe("Usage: npm create @getbroccoli/module <folder>");
});

test("asks npm for the SDK ranges the manifest declares", () => {
  const manifest = readJson<{ sdk: string; webSdk: string }>("broccoli-module.json");
  const packageJson = readJson<{
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  }>("package.json");

  expect(packageJson.dependencies["@getbroccoli/sdk"]).toBe(manifest.sdk);
  expect(packageJson.devDependencies["@getbroccoli/web-sdk"]).toBe(manifest.webSdk);
});

function createModule(...args: string[]) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: "utf8" });
}

function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .sort();
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(template, file), "utf8")) as T;
}
