import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { beforeAll, expect, it } from "vitest";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- Package the example fixture without a runtime dependency.
import { buildExamplePackage } from "../../../../../module-example/test/support/buildExamplePackage";
import { readPackageManifest } from "./packageManifestReader";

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
