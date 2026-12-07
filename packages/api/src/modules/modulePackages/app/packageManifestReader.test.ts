import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { beforeAll, expect, it } from "vitest";
import { migrationPackage, prepareClaimedPackageMigrations } from "#test/support";
import { MAX_MIGRATION_PLAN_BYTES } from "../domain";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- Package the example fixture without a runtime dependency.
import { buildExamplePackage } from "../../../../../module-example/test/support/buildExamplePackage";
import { measurePackageMigrationPlan, readPackageManifest } from "./packageManifestReader";

let archive: Buffer;
beforeAll(() => {
  using built = buildExamplePackage();
  archive = readFileSync(built.path);
}, 60_000);

it("reads the manifest from Example's packaged archive", async () => {
  const manifest: unknown = JSON.parse(
    readFileSync(
      new URL("../../../../../module-example/broccoli-module.json", import.meta.url),
      "utf8",
    ),
  );
  expect(await readPackageManifest(archive)).toEqual({ manifest });
});

it.each(["declared", "none"] as const)(
  "measures the exact UTF-8 plan entry for a %s journal",
  async (journal) => {
    const pkg = migrationPackage("acme.example", journal);
    const plan = prepareClaimedPackageMigrations([pkg]);
    expect(plan).toHaveLength(1);
    expect(await measurePackageMigrationPlan(pkg.bytes, pkg.digest)).toEqual({
      encodedBytes: Buffer.byteLength(JSON.stringify(plan![0]), "utf8"),
      unpackedBytes: gunzipSync(pkg.bytes).byteLength,
    });
  },
);

it("recognizes legacy metadata only in a valid archive matching the selected digest", async () => {
  const legacy = migrationPackage("acme.example", "legacy");
  const incomplete = migrationPackage("acme.example", "missing SQL");
  expect(await measurePackageMigrationPlan(legacy.bytes, legacy.digest)).toEqual({
    legacy: true,
    unpackedBytes: gunzipSync(legacy.bytes).byteLength,
  });
  expect(await measurePackageMigrationPlan(incomplete.bytes, incomplete.digest)).toEqual({
    refusal: "MANIFEST_INVALID",
  });
  expect(await measurePackageMigrationPlan(legacy.bytes, incomplete.digest)).toEqual({
    refusal: "DIGEST_MISMATCH",
  });
});

it("allows 16 MiB for the encoded migration plan in production", () => {
  expect(MAX_MIGRATION_PLAN_BYTES).toBe(16 * 1024 * 1024);
});

it("refuses a non-gzip body", async () => {
  expect(await readPackageManifest(Buffer.from("service request"))).toEqual({
    refusal: "ARCHIVE_INVALID",
  });
});

it("refuses a gzip stream that exceeds the unpacked size limit", async () => {
  // Extend a valid tar with ordinary trailing padding, so tar validation alone would accept it.
  const tar = Buffer.alloc(64 * 1024 * 1024 + 512);
  gunzipSync(archive).copy(tar);
  expect(await readPackageManifest(gzipSync(tar))).toEqual({ refusal: "ARCHIVE_INVALID" });
});

it("refuses an upload when the worker deadline passes", async () => {
  expect(await readPackageManifest(archive, 1)).toEqual({ refusal: "ARCHIVE_INVALID" });
});
