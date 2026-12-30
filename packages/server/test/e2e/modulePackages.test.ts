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
import { createModulePackageLoader, ModulePackageRefused } from "@getbroccoli/api";
import { fileStorage as files } from "@getbroccoli/api/testing";
import { buildExamplePackage, exampleModule } from "@getbroccoli/module-example/testing";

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
  WEB_SDK_VERSION,
} from "#test/support";

const mimeType = "application/gzip";
let built: ReturnType<typeof buildExamplePackage>;
let bytes: Buffer;
let prefix: string;

beforeAll(() => {
  built = buildExamplePackage();
  bytes = readFileSync(built.path);
  prefix = `/module-packages/${built.digest.slice("sha256:".length)}`;
}, 60_000);
afterAll(() => built?.[Symbol.dispose]());

test("runs a module package from the file store next to time off", async () => {
  const env = await TestEnv.start({ modules: optionalModules({ timeOff: true }) });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const orm = databaseFor(env);
  const fileId = await files.storeFile(orm, { content: bytes, mimeType });

  await env.restart({ modulePackages: [examplePackage(fileId)] });

  const sam = await signInEmployee(env, "Sam");
  const query = "{ enabledModules { id } recordTypes { recordType } appMenu { path } }";
  const response = await sam.browser.graphql(query);
  expect(await response.json()).toMatchObject({
    data: {
      enabledModules: expect.arrayContaining([{ id: "timeOff" }]) as unknown,
      recordTypes: expect.arrayContaining([{ recordType: "acme.example.Item" }]) as unknown,
      appMenu: [{ path: "/assets" }, { path: "/my-inventory" }],
    },
  });
  const result = await orm.execute(
    sql`select count(*)::int as count from drizzle.__example_migrations`,
  );
  const file = new URL("../../../module-example/drizzle/meta/_journal.json", import.meta.url);
  const exampleJournal = JSON.parse(readFileSync(file, "utf8")) as { entries: unknown[] };
  expect(result.rows).toEqual([{ count: exampleJournal.entries.length }]);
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

  const restart = env.restart({ modulePackages: [examplePackage(fileId)] });

  await expect(restart).rejects.toBeInstanceOf(ModulePackageRefused);
  await expect(restart).rejects.toMatchObject({
    reason: "DIGEST_MISMATCH",
    moduleId: "acme.example",
    digest: built.digest,
  });
  await expect(restart).rejects.toThrow("acme.example");
  await expect(restart).rejects.toThrow(built.digest);
  expect(loadFolders(env.dataDir)).toEqual([]);
  const stored = await files.readFile(orm, original);
  expect(digestOf(stored!.content)).toBe(built.digest);
});

test("keeps the first load's server entry when loading again", async () => {
  const { loader, dataDir } = packageLoader();
  await loader.load([examplePackage("example")]);
  const [first] = loadFolders(dataDir);

  await loader.load([examplePackage("example")]);

  expect(loadFolders(dataDir)).toHaveLength(2);
  expect(statSync(join(first!, "package-0/server/index.mjs")).isFile()).toBe(true);
});

test("removes the failed load and keeps the earlier load when a later file is missing", async () => {
  const { loader, dataDir } = packageLoader((id) => Promise.resolve(id === "file" ? bytes : null));
  const example = examplePackage("file");
  await loader.load([example]);
  const [first] = loadFolders(dataDir);

  await expect(loader.load([example, examplePackage("missing")])).rejects.toMatchObject({
    reason: "PACKAGE_FILE_MISSING",
    fileId: "missing",
  });

  expect(loadFolders(dataDir)).toEqual([first]);
  expect(statSync(join(first!, "package-0/server/index.mjs")).isFile()).toBe(true);
});

test("removes only its own staging and preserves the shared packages", async () => {
  const { loader, dataDir } = packageLoader();
  const example = examplePackage("example");
  const first = await loader.load([example]);
  const [folder] = loadFolders(dataDir);
  const targets = ["@getbroccoli/sdk", "zod"].map((name) =>
    realpathSync(join(folder!, "node_modules", name)),
  );
  await loader.load([example]);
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

  await loader.load([examplePackage("second"), examplePackage("first")]);

  expect(reads).toEqual(["second", "first"]);
});

test("refuses a selected version that differs from the packed manifest", async () => {
  const { loader } = packageLoader();

  await expect(
    loader.load([{ ...examplePackage("example"), version: "0.1.0" }]),
  ).rejects.toMatchObject({
    reason: "MANIFEST_DIFFERS_FROM_BUILD",
  });
});

test("loads the Example definition from its genuine archive", async () => {
  const { loader } = packageLoader();

  const { modules } = await loader.load([examplePackage("example")]);

  expect(modules.map(({ definition }) => definition.id)).toEqual(["acme.example"]);
});

test("refuses a mismatched tar header checksum even when the package digest matches", async () => {
  const tar = gunzipSync(bytes);
  // Change padding in the first name field so the manifest path itself stays valid.
  tar.write("a", 99);
  const changed = gzipSync(tar);
  const { loader, dataDir } = packageLoader(() => Promise.resolve(changed));

  await expect(
    loader.load([{ ...examplePackage("example"), digest: digestOf(changed) }]),
  ).rejects.toMatchObject({
    reason: "ARCHIVE_INVALID",
  });

  expect(loadFolders(dataDir)).toEqual([]);
});

describe("with Example selected in the web app", () => {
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
      await env.restart({ modulePackages: [examplePackage(fileId)], webDir });
    } finally {
      await db.close();
    }
  });

  afterAll(() => env?.stop());

  const shellPaths = ["/", "/index.html", "/%69ndex.html", "/people/123"];
  test.each(shellPaths)("lists Example in the HTML at %s", async (path) => {
    const response = await fetch(env.url + path);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/html\b/);
    const web = { entry: `${prefix}/web/index.js`, stylesheet: `${prefix}/web/styles.css` };
    const json = JSON.stringify([{ id: "acme.example", version: exampleModule.version, ...web }]);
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

  test("serves the Example stylesheet as CSS", async () => {
    const response = await fetch(`${env.url}${prefix}/web/styles.css`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css; charset=utf-8");
  });

  test("serves the lazy Example page imported by the packed entry, compressed", async () => {
    const chunk = /import\(\s*["']\.\/(ExamplePage-[\w-]+\.js)["']\s*\)/.exec(entry.toString());
    expect(chunk).not.toBeNull();

    const response = await fetch(`${env.url}${prefix}/web/${chunk![1]}`, {
      headers: { "Accept-Encoding": "gzip" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-encoding")).toBe("gzip");
    const packed = execFileSync("tar", ["-xOzf", built.path, `web/${chunk![1]}`]);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(packed);
  });

  test("serves the app's own built file unchanged with Example selected", async () => {
    const response = await fetch(`${env.url}/app.js`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(asset);
  });

  test.each([
    ["a missing web file", "web/missing.js"],
    ["the server entry", "server/index.mjs"],
    ["a migration", "drizzle/0000_example.sql"],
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

test("serves the Example entry from a relative data directory", async ({ orm, databaseUrl }) => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "example-data-"));
  const fileId = await files.storeFile(orm, { content: bytes, mimeType });
  const server = await startTestBroccoliServer(databaseUrl, {
    dataDir: relative(process.cwd(), folder.path),
    modulePackages: [examplePackage(fileId)],
  });
  try {
    const response = await fetch(`${server.url}${prefix}/web/index.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/javascript\b/);
  } finally {
    await server.stop();
  }
});

test("returns 404 for the Example entry when Example is not selected", async ({ env }) => {
  const webDir = mkdtempSync(join(env.dataDir, "web-"));
  writeFileSync(join(webDir, "index.html"), "<html><head></head><body></body></html>");
  await env.restart({ webDir });

  const response = await fetch(`${env.url}${prefix}/web/index.js`);

  expect(response.status).toBe(404);
});

test("refuses an incompatible Example web SDK range and removes its staging", async ({ env }) => {
  const incompatible = archiveWithWebSdk(bytes, env.dataDir, "^9.0.0");
  const fileId = await files.storeFile(databaseFor(env), { content: incompatible, mimeType });
  const digest = digestOf(incompatible);

  const restart = env.restart({ modulePackages: [{ ...examplePackage(fileId), digest }] });

  await expect(restart).rejects.toBeInstanceOf(ModulePackageRefused);
  await expect(restart).rejects.toMatchObject({
    reason: "WEB_SDK_RANGE_UNMET",
    message: `Module package acme.example ${exampleModule.version} (${digest}) was refused: its web SDK range doesn't include this server's web SDK ${WEB_SDK_VERSION}.`,
  });
  expect(loadFolders(env.dataDir)).toEqual([]);
}, 60_000);

function examplePackage(fileId: string) {
  const { id: moduleId, version } = exampleModule;
  return { moduleId, version, digest: built.digest, fileId };
}

function packageLoader(
  readFile: (id: string) => Promise<Buffer | null> = () => Promise.resolve(bytes),
) {
  const dataDir = mkdtempSync(join(tmpdir(), "module-packages-"));
  onTestFinished(() => rmSync(dataDir, { recursive: true, force: true }));
  const loader = createModulePackageLoader({ dataDir, readFile, logger: createLogger("silent") });
  return { loader, dataDir };
}
