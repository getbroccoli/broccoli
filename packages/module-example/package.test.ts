import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";

import { buildExamplePackage } from "#test/support";

import exampleJournal from "./drizzle/meta/_journal.json";
import { type exampleMigrations, exampleModule } from "./src";

let built: ReturnType<typeof buildExamplePackage>;
let unpacked: string;
let packageDir: string;
let manifest: { server: string; web: string };

beforeAll(() => {
  built = buildExamplePackage();
  const dist = dirname(built.path);
  packageDir = dirname(dist);
  unpacked = mkdtempSync(join(dist, "unpacked-"));
  execFileSync("tar", ["-xzf", built.path, "-C", unpacked]);
  manifest = JSON.parse(
    readFileSync(join(unpacked, "broccoli-module.json"), "utf8"),
  ) as typeof manifest;
}, 60_000);

afterAll(() => built?.[Symbol.dispose]());

it("names Example, its SDK ranges, dependencies and entries in the packed manifest", () => {
  expect(manifest).toEqual({
    id: "acme.example",
    version: "0.1.10",
    sdk: "^0.2.12",
    webSdk: "^0.1.50",
    dependsOn: [],
    server: "server/index.mjs",
    web: "web/index.js",
    migrations: {
      formatVersion: 1,
      journal: { root: "drizzle", table: "__example_migrations" },
    },
  });
});

it("packs a manifest that matches the Example module definition", () => {
  expect(manifest).toMatchObject({
    id: exampleModule.id,
    version: exampleModule.version,
    sdk: exampleModule.sdkRange,
    dependsOn: exampleModule.dependsOn,
  });
});

it("holds only the manifest, server, web and migrations at the archive root", () => {
  const listing = execFileSync("tar", ["-tzf", built.path], { encoding: "utf8" });
  const roots = listing
    .trimEnd()
    .split("\n")
    .map((entry) => entry.replace(/^\.\//, "").split("/")[0]);

  expect(new Set(roots.filter(Boolean))).toEqual(
    new Set(["broccoli-module.json", "server", "web", "drizzle"]),
  );
});

it("exports the Example definition and its migrations from the packed server entry", async () => {
  const { default: server } = (await import(join(unpacked, manifest.server))) as {
    default: unknown;
  };

  expect(server).toMatchObject({
    definition: { id: "acme.example" },
    migrations: { table: "__example_migrations" },
  });
});

it("ships the Example migration journal and every SQL file it lists", async () => {
  const { default: server } = (await import(join(unpacked, manifest.server))) as {
    default: { migrations: typeof exampleMigrations };
  };
  expect(server.migrations.folder).toBeInstanceOf(URL);
  const folder = resolve(fileURLToPath(server.migrations.folder));
  expect(folder).toBe(join(unpacked, "drizzle"));

  const journal: unknown = JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8"));
  expect(journal).toEqual(exampleJournal);
  for (const { tag } of exampleJournal.entries) {
    expect(statSync(join(folder, `${tag}.sql`)).isFile()).toBe(true);
  }
});

it("exports the Example web module from the packed web entry", async () => {
  const { default: web } = (await import(join(unpacked, manifest.web))) as { default: unknown };

  expect(web).toMatchObject({ id: "acme.example", webSdkRange: "^0.1.50" });
});

it("packs the Example entry, stylesheet and one lazy page chunk", () => {
  expect(readdirSync(join(unpacked, "web")).sort()).toEqual([
    expect.stringMatching(/^ExamplePage-[\w-]+\.js$/),
    "index.js",
    "styles.css",
  ]);
});

it("ships the prefixed decoration-wavy utility for the Example heading", () => {
  expect(readFileSync(join(unpacked, "web/styles.css"), "utf8")).toContain(
    ".acmeexample\\:decoration-wavy{text-decoration-style:wavy}",
  );
});

it("keeps Example styles local except for Tailwind's property initialisers", () => {
  const css = readFileSync(join(unpacked, "web/styles.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const fallback =
    /@layer properties\{@supports [^{}]+\{\*,:before,:after,::backdrop\{([^{}]*)\}\}\}/;
  const block = css.match(fallback);
  if (block) expect(block[1]).toMatch(/^(?:--tw-[\w-]+:[^;]+(?:;|$))+$/);

  const local = css.replace(fallback, "").replaceAll('syntax:"*"', "");
  expect(local).not.toMatch(/\*|:root|\bhtml\b|\bbody\b|--color-|--radius/);
  const selectors = Array.from(local.matchAll(/([^{};]+)\{/g), (match) => match[1]!.trim())
    .filter((rule) => !rule.startsWith("@"))
    .flatMap((rule) => rule.split(","));
  for (const selector of selectors) expect(selector.trim()).toMatch(/^\.acmeexample\\:/);
});

it("keeps Example's utility prefix out of the app and web SDK sources", () => {
  const sources = ["web", "web-sdk"].flatMap((pkg) =>
    readdirSync(resolve(import.meta.dirname, "..", pkg, "src"), {
      recursive: true,
      withFileTypes: true,
    }),
  );
  const files = sources
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

  expect(files.filter((file) => readFileSync(file, "utf8").includes("acmeexample:"))).toEqual([]);
});

it("imports only relative files and shared libraries from the packed web code", () => {
  const folder = join(unpacked, "web");
  const shared = /^(react|@apollo\/client|@tanstack\/react-router|@getbroccoli\/web-sdk)(\/|$)/;
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".js"))) {
    const source = readFileSync(join(folder, file), "utf8");
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!fileName.startsWith("./") && !fileName.startsWith("../"))
        expect(fileName).toMatch(shared);
    }
  }
});

it("adds Example to the app menu and mounts its page under the app frame", async () => {
  const { default: web } = (await import(join(unpacked, manifest.web))) as { default: unknown };

  expect(web).toMatchObject({
    parts: { appMenu: [{ to: "/example", label: "Example module" }] },
    pages: [{ frame: "app", path: "/example", component: expect.any(Function) as unknown }],
  });
});

it("packs only the journal and its listed SQL files under drizzle", () => {
  const listing = execFileSync("tar", ["-tzf", built.path], { encoding: "utf8" });
  const files = listing
    .trimEnd()
    .split("\n")
    .map((entry) => entry.replace(/^\.\//, ""))
    .filter((entry) => entry.startsWith("drizzle/") && !entry.endsWith("/"));
  const expected = [
    "drizzle/meta/_journal.json",
    ...exampleJournal.entries.map(({ tag }) => `drizzle/${tag}.sql`),
  ];

  expect(files.sort()).toEqual(expected.sort());
});

it("prints the absolute archive path and the SHA-256 of its bytes", () => {
  const digest = createHash("sha256").update(readFileSync(built.path)).digest("hex");

  expect(isAbsolute(built.path)).toBe(true);
  expect(built).toMatchObject({
    path: join(packageDir, "dist/broccoli-module.tgz"),
    digest: `sha256:${digest}`,
  });
});

it("rebuilds the same digest in an independent scratch directory and removes it on disposal", () => {
  let scratchDir: string;
  {
    using rebuilt = buildExamplePackage();
    scratchDir = dirname(dirname(rebuilt.path));
    expect(scratchDir).not.toBe(packageDir);
    expect(existsSync(rebuilt.path)).toBe(true);
    expect(rebuilt.digest).toBe(built.digest);
  }
  expect(existsSync(scratchDir)).toBe(false);
}, 60_000);

it("removes the scratch directory when preparing the package fails", () => {
  const failure = new Error("Preparation failed");
  let scratchDir = "";
  expect(() =>
    buildExamplePackage((cwd) => {
      scratchDir = cwd;
      expect(existsSync(cwd)).toBe(true);
      throw failure;
    }),
  ).toThrow(failure);
  expect(existsSync(scratchDir)).toBe(false);
});

describe("packaging with changed inputs", () => {
  it("prints the same digest when GZIP asks for another compression level", () => {
    const rebuilt = pack({ GZIP: "-1" });

    expect(rebuilt).toBe(`${built.path} ${built.digest}\n`);
  }, 60_000);

  it("prints the same digest when TAR_OPTIONS asks for another archive format", () => {
    const tarDir = mkdtempSync(join(tmpdir(), "example-tar-"));
    onTestFinished(() => rmSync(tarDir, { recursive: true, force: true }));
    // Give real tar a ustar default so a missing format pin is visible even on GNU-default hosts.
    writeFileSync(
      join(tarDir, "tar"),
      '#!/bin/sh\nPATH=${PATH#*:} exec tar --format=ustar "$@"\n',
      {
        mode: 0o755,
      },
    );
    const rebuilt = pack({
      TAR_OPTIONS: "--format=ustar --exclude=drizzle",
      PATH: `${tarDir}:${process.env.PATH}`,
    });

    expect(rebuilt).toBe(`${built.path} ${built.digest}\n`);
  }, 60_000);

  it("fails without printing a digest when tar fails", () => {
    const stubDir = mkdtempSync(join(tmpdir(), "example-tar-"));
    onTestFinished(() => rmSync(stubDir, { recursive: true, force: true }));
    writeFileSync(join(stubDir, "tar"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });

    expect(() => pack({ PATH: `${stubDir}:${process.env.PATH}` })).toThrow(
      expect.objectContaining({ stdout: "" }),
    );
  }, 60_000);

  it("leaves an unlisted SQL file out of the archive", () => {
    const entry = "drizzle/9999_unlisted.sql";
    const file = join(packageDir, entry);
    writeFileSync(file, "SELECT 1;\n", { flag: "wx" });
    try {
      pack();
      const listing = execFileSync("tar", ["-tzf", built.path], { encoding: "utf8" });

      expect(listing.split("\n").map((name) => name.replace(/^\.\//, ""))).not.toContain(entry);
    } finally {
      rmSync(file);
    }
  }, 60_000);

  it("fails without printing a digest when the migration journal is invalid JSON", () => {
    const journal = join(packageDir, "drizzle/meta/_journal.json");
    const original = readFileSync(journal, "utf8");
    try {
      writeFileSync(journal, "{");

      expect(() => pack()).toThrow(expect.objectContaining({ stdout: "" }));
    } finally {
      writeFileSync(journal, original);
    }
  }, 60_000);

  it("leaves no upload-ready archive when tar fails partway through writing", () => {
    const stubDir = mkdtempSync(join(tmpdir(), "example-tar-"));
    onTestFinished(() => rmSync(stubDir, { recursive: true, force: true }));
    writeFileSync(
      join(stubDir, "tar"),
      `#!/bin/sh
while [ "$#" -gt 1 ]; do
  case "$1" in
    -*f)
      if [ "$2" != "-" ]; then exec > "$2"; fi
      break
      ;;
  esac
  shift
done
printf partial
exit 1
`,
      { mode: 0o755 },
    );
    rmSync(built.path, { force: true });

    expect(() => pack({ PATH: `${stubDir}:${process.env.PATH}` })).toThrow();
    expect(existsSync(built.path)).toBe(false);
  }, 60_000);
});

function pack(env: NodeJS.ProcessEnv = {}) {
  return execFileSync("./package.sh", {
    cwd: packageDir,
    env: { ...process.env, pnpm_config_verify_deps_before_run: "false", ...env },
    encoding: "utf8",
  });
}
