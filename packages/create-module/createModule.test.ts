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

test.each(["--help", "-h"])("prints the usage for %s", (flag) => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));

  const result = createModuleIn(scratch.path, flag);

  expect(result.status).toBe(0);
  expect(result.stdout.trim()).toBe("Usage: npm create @getbroccoli/module <folder>");
  expect(readdirSync(scratch.path)).toEqual([]);
});

test("refuses an option in place of the folder, creating nothing", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));

  const result = createModuleIn(scratch.path, "--sdk=1.2.3");

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe("Usage: npm create @getbroccoli/module <folder>");
  expect(readdirSync(scratch.path)).toEqual([]);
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

test("writes the SDK versions the flags name into the generated module", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const folder = join(scratch.path, "parking");

  const result = createModule(folder, "--sdk", "0.1.20", "--web-sdk", "0.1.28");

  expect(result.status).toBe(0);
  expectSdkVersions(folder, "0.1.20", "0.1.28");
});

test("accepts the flags in the equals form and after an npm separator", () => {
  for (const args of [
    ["--sdk=0.1.20", "--web-sdk=0.1.28"],
    ["--", "--sdk", "0.1.20", "--web-sdk", "0.1.28"],
  ]) {
    using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
    const folder = join(scratch.path, "parking");

    const result = createModule(folder, ...args);

    expect(result.status).toBe(0);
    expectSdkVersions(folder, "0.1.20", "0.1.28");
  }
});

test("refuses a version that is not X.Y.Z, naming the flag, and copies nothing", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const badSdkFolder = join(scratch.path, "bad-sdk");
  const badWebSdkFolder = join(scratch.path, "bad-web-sdk");

  const badSdk = createModule(badSdkFolder, "--sdk", "0.1", "--web-sdk", "0.1.28");
  const badWebSdk = createModule(badWebSdkFolder, "--sdk", "0.1.20", "--web-sdk", "1.2");

  expect(badSdk.status).toBe(1);
  expect(badSdk.stderr).toContain("--sdk");
  expect(existsSync(badSdkFolder) ? readdirSync(badSdkFolder) : []).toEqual([]);
  expect(badWebSdk.status).toBe(1);
  expect(badWebSdk.stderr).toContain("--web-sdk");
  expect(existsSync(badWebSdkFolder) ? readdirSync(badWebSdkFolder) : []).toEqual([]);
});

test("refuses one flag without the other", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const onlySdk = join(scratch.path, "only-sdk");
  const onlyWebSdk = join(scratch.path, "only-web-sdk");

  const withoutWebSdk = createModule(onlySdk, "--sdk", "0.1.20");
  const withoutSdk = createModule(onlyWebSdk, "--web-sdk", "0.1.28");

  expect(withoutWebSdk.status).toBe(1);
  expect(withoutWebSdk.stderr).toContain("--web-sdk");
  expect(withoutSdk.status).toBe(1);
  expect(withoutSdk.stderr).toContain("--sdk");
});

test("keeps the template's ranges without flags", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "create-module-"));
  const folder = join(scratch.path, "parking");
  const templatePackage = readJson("package.json");
  const templateManifest = readJson("broccoli-module.json");

  const result = createModule(folder);

  expect(result.status).toBe(0);
  expect(readJsonAt(folder, "package.json")).toEqual(templatePackage);
  expect(readJsonAt(folder, "broccoli-module.json")).toEqual(templateManifest);
});

function createModule(...args: string[]) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: "utf8" });
}

function createModuleIn(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8" });
}

function expectSdkVersions(folder: string, sdk: string, webSdk: string) {
  const packageJson = readJsonAt<{
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  }>(folder, "package.json");
  const manifest = readJsonAt<{ sdk: string; webSdk: string }>(folder, "broccoli-module.json");

  expect(packageJson.dependencies["@getbroccoli/sdk"]).toBe(`^${sdk}`);
  expect(packageJson.devDependencies["@getbroccoli/web-sdk"]).toBe(`^${webSdk}`);
  expect(manifest.sdk).toBe(`^${sdk}`);
  expect(manifest.webSdk).toBe(`^${webSdk}`);
}

function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .sort();
}

function readJson<T>(file: string): T {
  return readJsonAt<T>(template, file);
}

function readJsonAt<T>(folder: string, file: string): T {
  return JSON.parse(readFileSync(join(folder, file), "utf8")) as T;
}
