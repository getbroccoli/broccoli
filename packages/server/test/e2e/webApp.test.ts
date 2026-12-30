import { importMapHash } from "@getbroccoli/api";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { afterAll, beforeAll, describe, expect, inject, it, onTestFinished } from "vitest";

import {
  createTestDatabase,
  type RunningServer,
  startTestBroccoliServer,
  type TestDatabase,
} from "#test/support";

const run = inject("testRun");
let database: TestDatabase;
const INDEX_HTML =
  '<html><head><script type="importmap">\n {"imports": {}} \n</script></head><body></body></html>';
const ASSET = "console.log('app');";
const HASHED_FILE = "/assets/index-a1b2c3d4.js";
const LARGE_ASSET = ASSET.repeat(100);

beforeAll(async () => {
  database = await createTestDatabase(run);
});

afterAll(() => database.drop());

describe("with a web app folder", () => {
  let webDir: string;
  let server: RunningServer;

  beforeAll(async () => {
    webDir = await mkdtemp(join(tmpdir(), "broccoli-web-"));
    await writeFile(join(webDir, "index.html"), INDEX_HTML);
    await writeFile(join(webDir, "app.js"), ASSET);
    await mkdir(join(webDir, "assets"));
    await writeFile(join(webDir, HASHED_FILE), LARGE_ASSET);
    server = await startTestBroccoliServer(database.url, { webDir });
  });

  afterAll(async () => {
    await server.stop();
    await rm(webDir, { recursive: true, force: true });
  });

  it("serves the web app at the root", async () => {
    const response = await fetch(`${server.url}/`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(INDEX_HTML);
  });

  it("serves index.html byte for byte without selected module packages", async () => {
    const response = await fetch(`${server.url}/index.html`);

    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(Buffer.from(INDEX_HTML));
  });

  it("serves the web app for a page link, so the router can show it", async () => {
    const response = await fetch(`${server.url}/people/123`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(INDEX_HTML);
  });

  it("serves a web app file as it is", async () => {
    const response = await fetch(`${server.url}/app.js`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(ASSET);
  });

  it("sends a built file compressed, to be kept for a year", async () => {
    const response = await fetch(server.url + HASHED_FILE, {
      headers: { "Accept-Encoding": "gzip" },
    });

    expect(response.headers.get("content-encoding")).toBe("gzip");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await response.text()).toBe(LARGE_ASSET);
  });

  it.each(["/", "/index.html", "/app.js", "/assets/laptop-1", "/assets/dell-latitude.5"])(
    "keeps no copy of %s, whose contents change under the same address",
    async (path) => {
      const response = await fetch(server.url + path);

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control") ?? "").not.toContain("immutable");
    },
  );

  // A page left open across an update asks for the old build's files; a 404 makes it load afresh.
  it("returns 404 for a built file that is gone", async () => {
    const response = await fetch(`${server.url}/assets/index-gone0000.js`);

    expect(response.status).toBe(404);
  });

  it("returns 404 instead of the web app for an unknown API path", async () => {
    const response = await fetch(`${server.url}/api/unknown`);

    expect(response.status).toBe(404);
    expect(await response.text()).not.toBe(INDEX_HTML);
  });

  it("keeps answering health checks", async () => {
    const response = await fetch(`${server.url}/healthz`);

    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("with a sandbox web app folder", () => {
  const script = '<script src="/zod-config.js"></script>';
  let webDir: string;
  let server: RunningServer;
  beforeAll(async () => {
    webDir = await mkdtemp(join(tmpdir(), "broccoli-sandbox-web-"));
    await writeFile(join(webDir, "index.html"), INDEX_HTML);
    server = await startTestBroccoliServer(database.url, {
      webDir,
      sandbox: {
        sandboxId: "00000000-0000-4000-8000-000000000001",
        runId: "00000000-0000-4000-8000-000000000002",
        name: "Demo",
        release: "1.0",
        readoutToken: "fixture",
      },
    });
  });
  afterAll(async () => {
    await server?.stop();
    await rm(webDir, { recursive: true, force: true });
  });
  it.each(["/", "/index.html", "/%69ndex.html", "/people/123"])(
    "loads zod configuration once in the head at %s and preserves the import map",
    async (path) => {
      const response = await fetch(server.url + path);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html.split(script)).toHaveLength(2);
      expect(html.indexOf(script)).toBeGreaterThan(html.indexOf("<head>"));
      expect(html.indexOf(script)).toBeLessThan(html.indexOf("</head>"));
      expect(importMapHash(html)).toBe(importMapHash(INDEX_HTML));
      // The web app skips its service worker on this marker.
      expect(html).toContain('<meta name="broccoli-sandbox">');
    },
  );
});

it("serves page links from a relative web app folder inside a hidden folder", async () => {
  const webDir = await mkdtemp(join(tmpdir(), ".broccoli-web-"));
  onTestFinished(() => rm(webDir, { recursive: true, force: true }));
  await writeFile(join(webDir, "index.html"), INDEX_HTML);
  const server = await startTestBroccoliServer(database.url, {
    webDir: relative(process.cwd(), webDir),
  });
  onTestFinished(() => server.stop());

  expect(await (await fetch(`${server.url}/people/123`)).text()).toBe(INDEX_HTML);
});

it("serves no web app without a web app folder", async () => {
  const server = await startTestBroccoliServer(database.url);
  onTestFinished(() => server.stop());

  expect((await fetch(`${server.url}/`)).status).toBe(404);
});
