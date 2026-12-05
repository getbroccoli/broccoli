import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

import { sql } from "drizzle-orm";
import { beforeAll, onTestFinished } from "vitest";
import {
  createFileStorageService,
  createModulePackageLoader,
  ModulePackageRefused,
} from "@broccoli/api";
import { fleetModule } from "@broccoli/module-fleet";
import { buildFleetPackage } from "@broccoli/module-fleet/testing";

import {
  createLogger,
  databaseFor,
  expect,
  optionalModules,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

let built: ReturnType<typeof buildFleetPackage>;
let bytes: Buffer;

beforeAll(() => {
  built = buildFleetPackage();
  bytes = readFileSync(built.path);
}, 60_000);

test("runs a module package from the file store next to time off", async () => {
  const env = await TestEnv.start({ modules: optionalModules({ timeOff: true }) });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const orm = databaseFor(env);
  const files = createFileStorageService();
  const fileId = await files.storeFile(orm, { content: bytes, mimeType: "application/gzip" });

  await env.restart({ modulePackages: [fleetPackage(fileId)] });

  const sam = await signInEmployee(env, "Sam");
  const response = await sam.browser.graphql(
    "{ enabledModules { id } recordTypes { recordType } }",
  );
  expect(await response.json()).toMatchObject({
    data: {
      enabledModules: expect.arrayContaining([{ id: "timeOff" }]) as unknown,
      recordTypes: expect.arrayContaining([{ recordType: "acme.fleet.Job" }]) as unknown,
    },
  });
  const result = await orm.execute(
    sql`select count(*)::int as count from drizzle.__fleet_migrations`,
  );
  const file = new URL("../../../module-fleet/drizzle/meta/_journal.json", import.meta.url);
  const fleetJournal = JSON.parse(readFileSync(file, "utf8")) as { entries: unknown[] };
  expect(result.rows).toEqual([{ count: fleetJournal.entries.length }]);
  const stored = await files.readFile(orm, fileId);
  expect(digestOf(stored!.content)).toBe(built.digest);
});

test("refuses a package with one changed byte, naming it", async ({ env }) => {
  const orm = databaseFor(env);
  const files = createFileStorageService();
  const original = await files.storeFile(orm, { content: bytes, mimeType: "application/gzip" });
  const changed = Buffer.from(bytes);
  const middle = Math.floor(changed.length / 2);
  changed[middle] = changed[middle]! ^ 1;
  const fileId = await files.storeFile(orm, { content: changed, mimeType: "application/gzip" });

  const restart = env.restart({ modulePackages: [fleetPackage(fileId)] });

  await expect(restart).rejects.toBeInstanceOf(ModulePackageRefused);
  await expect(restart).rejects.toMatchObject({
    reason: "DIGEST_MISMATCH",
    moduleId: "acme.fleet",
    digest: built.digest,
  });
  await expect(restart).rejects.toThrow("acme.fleet");
  await expect(restart).rejects.toThrow(built.digest);
  expect(loadFolders(env.dataDir)).toEqual([]);
  const stored = await files.readFile(orm, original);
  expect(digestOf(stored!.content)).toBe(built.digest);
});

test("keeps the first load's server entry when loading again", async () => {
  const { loader, dataDir } = packageLoader();
  await loader.load([fleetPackage("fleet")]);
  const [first] = loadFolders(dataDir);

  await loader.load([fleetPackage("fleet")]);

  expect(loadFolders(dataDir)).toHaveLength(2);
  expect(statSync(join(first!, "package-0/server/index.mjs")).isFile()).toBe(true);
});

test("removes the failed load and keeps the earlier load when a later file is missing", async () => {
  const { loader, dataDir } = packageLoader((id) => Promise.resolve(id === "fleet" ? bytes : null));
  const fleet = fleetPackage("fleet");
  await loader.load([fleet]);
  const [first] = loadFolders(dataDir);

  await expect(loader.load([fleet, fleetPackage("missing")])).rejects.toMatchObject({
    reason: "PACKAGE_FILE_MISSING",
    fileId: "missing",
  });

  expect(loadFolders(dataDir)).toEqual([first]);
  expect(statSync(join(first!, "package-0/server/index.mjs")).isFile()).toBe(true);
});

test("removes only its own staging and preserves the shared packages", async () => {
  const { loader, dataDir } = packageLoader();
  const fleet = fleetPackage("fleet");
  const first = await loader.load([fleet]);
  const [folder] = loadFolders(dataDir);
  const targets = ["@broccoli/sdk", "zod"].map((name) =>
    realpathSync(join(folder!, "node_modules", name)),
  );
  await loader.load([fleet]);
  const others = loadFolders(dataDir).filter((path) => path !== folder);

  await first.removeStaging();

  expect(others).toHaveLength(1);
  expect(loadFolders(dataDir)).toEqual(others);
  for (const target of targets) expect(statSync(target).isDirectory()).toBe(true);
});

test("an empty selection reads no files and creates no staging", async () => {
  const reads: string[] = [];
  const { loader, dataDir } = packageLoader((id) => {
    reads.push(id);
    return Promise.resolve(bytes);
  });

  await loader.load([]);

  expect(reads).toEqual([]);
  expect(existsSync(join(dataDir, "module-packages"))).toBe(false);
});

test("reads only the selected files in selection order", async () => {
  const reads: string[] = [];
  const { loader } = packageLoader((id) => {
    reads.push(id);
    return Promise.resolve(bytes);
  });

  await loader.load([fleetPackage("second"), fleetPackage("first")]);

  expect(reads).toEqual(["second", "first"]);
});

test("refuses a selected version that differs from the packed manifest", async () => {
  const { loader } = packageLoader();

  await expect(loader.load([{ ...fleetPackage("fleet"), version: "0.1.1" }])).rejects.toMatchObject(
    {
      reason: "MANIFEST_DIFFERS_FROM_BUILD",
    },
  );
});

test("loads the Fleet definition from its genuine archive", async () => {
  const { loader } = packageLoader();

  const { modules } = await loader.load([fleetPackage("fleet")]);

  expect(modules.map(({ definition }) => definition.id)).toEqual(["acme.fleet"]);
});

test("refuses a mismatched tar header checksum even when the package digest matches", async () => {
  const tar = gunzipSync(bytes);
  // Change padding in the first name field so the manifest path itself stays valid.
  tar.write("a", 99);
  const changed = gzipSync(tar);
  const { loader, dataDir } = packageLoader(() => Promise.resolve(changed));

  await expect(
    loader.load([{ ...fleetPackage("fleet"), digest: digestOf(changed) }]),
  ).rejects.toMatchObject({
    reason: "ARCHIVE_INVALID",
  });

  expect(loadFolders(dataDir)).toEqual([]);
});

function fleetPackage(fileId: string) {
  return { moduleId: fleetModule.id, version: fleetModule.version, digest: built.digest, fileId };
}

function digestOf(content: Buffer) {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

function packageLoader(
  readFile: (id: string) => Promise<Buffer | null> = () => Promise.resolve(bytes),
) {
  const dataDir = mkdtempSync(join(tmpdir(), "module-packages-"));
  onTestFinished(() => rmSync(dataDir, { recursive: true, force: true }));
  return {
    loader: createModulePackageLoader({ dataDir, readFile, logger: createLogger("silent") }),
    dataDir,
  };
}

function loadFolders(dataDir: string) {
  const parent = join(dataDir, "module-packages");
  if (!existsSync(parent)) return [];
  return readdirSync(parent)
    .filter((name) => name.startsWith("load-"))
    .map((name) => join(parent, name));
}
