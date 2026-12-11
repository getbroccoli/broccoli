import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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

test("copies the template into a folder that holds other files, keeping them", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  writeFileSync(join(folder.path, "notes.txt"), "mine");

  const result = createModule(folder.path);

  expect(result.status).toBe(0);
  expect(readFileSync(join(folder.path, "notes.txt"), "utf8")).toBe("mine");
  const expected = filesIn(template).map((file) => (file === "gitignore" ? ".gitignore" : file));
  expect(filesIn(folder.path)).toEqual([...expected, "notes.txt"].sort());
});

test("refuses a folder holding files the template would write, naming them and copying nothing", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  writeFileSync(join(folder.path, "package.json"), "mine");
  writeFileSync(join(folder.path, ".gitignore"), "mine");

  const result = createModule(folder.path);

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe(
    `${folder.path} already holds .gitignore, package.json, which the template would overwrite.`,
  );
  expect(readdirSync(folder.path).sort()).toEqual([".gitignore", "package.json"]);
  expect(readFileSync(join(folder.path, ".gitignore"), "utf8")).toBe("mine");
  expect(readFileSync(join(folder.path, "package.json"), "utf8")).toBe("mine");
});

test("refuses a folder where a file stands at a folder the template writes into, copying nothing", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  writeFileSync(join(folder.path, "src"), "mine");

  const result = createModule(folder.path);

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe(
    `${folder.path} already holds src, which the template would overwrite.`,
  );
  expect(readdirSync(folder.path)).toEqual(["src"]);
  expect(readFileSync(join(folder.path, "src"), "utf8")).toBe("mine");
});

test("refuses a dangling link at a file the template writes, writing nothing through it", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const moduleFolder = join(scratch.path, "module");
  const outside = join(scratch.path, "outside");
  mkdirSync(moduleFolder);
  symlinkSync(outside, join(moduleFolder, ".gitignore"));

  const result = createModule(moduleFolder);

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe(
    `${moduleFolder} already holds .gitignore, which the template would overwrite.`,
  );
  expect(existsSync(outside)).toBe(false);
  expect(readdirSync(moduleFolder)).toEqual([".gitignore"]);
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
