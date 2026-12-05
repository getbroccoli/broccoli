import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempDisposableSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { get, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, onTestFinished } from "vitest";
import { createModulePackageLoader, ModulePackageRefused } from "@broccoli/api";
import { fileStorage as files } from "@broccoli/api/testing";
import { buildFleetPackage, fleetModule } from "@broccoli/module-fleet/testing";

import {
  archiveWithWebSdk,
  connectDatabase,
  createLogger,
  databaseFor,
  digestOf,
  expect,
  loadFolders,
  optionalModules,
  signInEmployee,
  startTestBroccoliServer,
  test,
  TestEnv,
} from "#test/support";

const mimeType = "application/gzip";
let built: ReturnType<typeof buildFleetPackage>;
let bytes: Buffer;
let prefix: string;

beforeAll(() => {
  built = buildFleetPackage();
  bytes = readFileSync(built.path);
  prefix = `/module-packages/${built.digest.slice("sha256:".length)}`;
}, 60_000);

test("runs a module package from the file store next to time off", async () => {
  const env = await TestEnv.start({ modules: optionalModules({ timeOff: true }) });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const orm = databaseFor(env);
  const fileId = await files.storeFile(orm, { content: bytes, mimeType });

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
  const original = await files.storeFile(orm, { content: bytes, mimeType });
  const changed = Buffer.from(bytes);
  const middle = Math.floor(changed.length / 2);
  changed[middle] = changed[middle]! ^ 1;
  const fileId = await files.storeFile(orm, { content: changed, mimeType });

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

describe("with Fleet selected in the web app", () => {
  let env: TestEnv;
  let entry: Buffer;
  const shell = '<html><head><script src="/app.js"></script></head><body></body></html>';
  const asset = "console.log('app');";

  beforeAll(async () => {
    env = await TestEnv.start();
    const webDir = mkdtempSync(join(env.dataDir, "web-"));
    writeFileSync(join(webDir, "index.html"), shell);
    writeFileSync(join(webDir, "app.js"), asset);
    entry = execFileSync("tar", ["-xOzf", built.path, "web/index.js"]);

    const db = connectDatabase(env.db.url, createLogger("silent"));
    try {
      const fileId = await files.storeFile(db.orm, { content: bytes, mimeType });
      await env.restart({ modulePackages: [fleetPackage(fileId)], webDir });
    } finally {
      await db.close();
    }
  });

  afterAll(() => env?.stop());

  const shellPaths = ["/", "/index.html", "/%69ndex.html", "/people/123"];
  test.each(shellPaths)("lists Fleet in the HTML at %s", async (path) => {
    const response = await fetch(env.url + path);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/html\b/);
    const entry = `${prefix}/web/index.js`;
    const stylesheet = `${prefix}/web/styles.css`;
    const json = JSON.stringify([{ id: "acme.fleet", entry, stylesheet }]);
    const meta = `<meta name="broccoli-module-packages" content="${json.replaceAll('"', "&quot;")}">`;
    expect(await response.text()).toBe(shell.replace("</head>", meta + "</head>"));
  });

  test.each(["/", "/index.html"])("returns 404 without the app shell for POST %s", async (path) => {
    const response = await fetch(env.url + path, { method: "POST" });

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("broccoli-module-packages");
  });

  test("serves the packed entry as immutable JavaScript with sniffing disabled", async () => {
    const response = await fetch(`${env.url}${prefix}/web/index.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(entry);
  });

  test("serves the Fleet stylesheet as CSS", async () => {
    const response = await fetch(`${env.url}${prefix}/web/styles.css`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css; charset=utf-8");
  });

  test("serves the lazy Fleet page imported by the packed entry", async () => {
    const chunk = /import\(\s*["']\.\/(FleetPage-[\w-]+\.js)["']\s*\)/.exec(entry.toString());
    expect(chunk).not.toBeNull();

    const response = await fetch(`${env.url}${prefix}/web/${chunk![1]}`);

    expect(response.status).toBe(200);
    const packed = execFileSync("tar", ["-xOzf", built.path, `web/${chunk![1]}`]);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(packed);
  });

  test("serves the app's own built file unchanged with Fleet selected", async () => {
    const response = await fetch(`${env.url}/app.js`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(asset);
  });

  test.each([
    ["a missing web file", "web/missing.js"],
    ["the server entry", "server/index.mjs"],
    ["a migration", "drizzle/0000_fleet.sql"],
    ["the package manifest", "broccoli-module.json"],
    ["a malformed percent escape", "web/%E0%A4%A.js"],
    ["an encoded slash", "web%2Findex.js"],
    ["an encoded parent segment", "web/%2E%2E/broccoli-module.json"],
  ])("returns a plain-text 404 for %s", async (_, file) => {
    // Pass the path directly so the HTTP client preserves the encoded segments.
    const path = `${prefix}/${file}`;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get(env.url, { path }, resolve).on("error", reject);
    });
    response.resume();

    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toMatch(/^text\/plain\b/);
  });

  test("returns a non-HTML 404 for an unknown package digest", async () => {
    const response = await fetch(`${env.url}/module-packages/${"0".repeat(64)}/web/index.js`);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type") ?? "").not.toContain("text/html");
  });
});

test("serves the Fleet entry from a relative data directory", async ({ orm, databaseUrl }) => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "fleet-data-"));
  const fileId = await files.storeFile(orm, { content: bytes, mimeType });
  const server = await startTestBroccoliServer(databaseUrl, {
    dataDir: relative(process.cwd(), folder.path),
    modulePackages: [fleetPackage(fileId)],
  });
  try {
    const response = await fetch(`${server.url}${prefix}/web/index.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/javascript\b/);
  } finally {
    await server.stop();
  }
});

test("returns 404 for the Fleet entry when Fleet is not selected", async ({ env }) => {
  const webDir = mkdtempSync(join(env.dataDir, "web-"));
  writeFileSync(join(webDir, "index.html"), "<html><head></head><body></body></html>");
  await env.restart({ webDir });

  const response = await fetch(`${env.url}${prefix}/web/index.js`);

  expect(response.status).toBe(404);
});

test("refuses an incompatible Fleet web SDK range and removes its staging", async ({ env }) => {
  const incompatible = archiveWithWebSdk(bytes, env.dataDir, "^9.0.0");
  const fileId = await files.storeFile(databaseFor(env), { content: incompatible, mimeType });
  const digest = digestOf(incompatible);

  const restart = env.restart({ modulePackages: [{ ...fleetPackage(fileId), digest }] });

  await expect(restart).rejects.toBeInstanceOf(ModulePackageRefused);
  await expect(restart).rejects.toMatchObject({
    reason: "WEB_SDK_RANGE_UNMET",
    message: `Module package acme.fleet 0.1.0 (${digest}) was refused: its web SDK range doesn't include this server's web SDK 0.1.4.`,
  });
  expect(loadFolders(env.dataDir)).toEqual([]);
}, 60_000);

function fleetPackage(fileId: string) {
  return { moduleId: fleetModule.id, version: fleetModule.version, digest: built.digest, fileId };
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
