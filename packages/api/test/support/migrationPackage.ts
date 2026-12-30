import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { SDK_VERSION } from "@getbroccoli/sdk/module";

export interface PackageCandidate {
  moduleId: string;
  version: string;
  digest: string;
  bytes: Buffer;
  manifest?: { sdk: string; webSdk: string; dependsOn: readonly string[] };
}

/** A small module archive with no build step, using read-only SQL by default. */
export function migrationPackage(
  moduleId: string,
  journal: "declared" | "none" | "legacy" | "missing SQL" = "declared",
  {
    sdk = SDK_VERSION,
    dependsOn = [],
    migrationSql,
    webCode = "export {};",
  }: {
    sdk?: string;
    dependsOn?: readonly string[];
    migrationSql?: string;
    webCode?: string;
  } = {},
): PackageCandidate {
  using folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-migration-package-"));
  const version = "0.1.0";
  const definition = { id: moduleId, version, sdkRange: sdk, dependsOn };
  const requirements = { sdk, webSdk: "^0.1.4", dependsOn };
  const manifest = {
    id: moduleId,
    version,
    ...requirements,
    server: "server/index.mjs",
    web: "web/index.js",
    migrations:
      journal === "legacy"
        ? undefined
        : {
            formatVersion: 1,
            journal: journal === "none" ? null : { root: "drizzle", table: "example_migrations" },
          },
  };
  const files: Record<string, string> = {
    "broccoli-module.json": JSON.stringify(manifest),
    [manifest.server]: `export default { definition: { ...${JSON.stringify(definition)}, create() { return {}; } } };`,
    [manifest.web]: webCode,
  };
  if (manifest.migrations?.journal) {
    files["drizzle/meta/_journal.json"] = JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: [{ idx: 0, version: "7", when: 1, tag: "0000_example", breakpoints: true }],
    });
    if (journal !== "missing SQL") {
      files["drizzle/0000_example.sql"] =
        migrationSql ?? `select 'Café "menu"';\r\n--> statement-breakpoint\nselect '茶';\n`;
    }
  }
  for (const [path, content] of Object.entries(files)) {
    const target = join(folder.path, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const bytes = gzipSync(
    execFileSync(
      "tar",
      ["--format=gnu", "--mtime=@0", "--owner=0", "--group=0", "-cf", "-", ...Object.keys(files)],
      {
        cwd: folder.path,
        env: { ...process.env, TAR_OPTIONS: undefined },
        maxBuffer: Infinity,
      },
    ),
  );
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  return { moduleId, version, digest, bytes, manifest: requirements };
}
