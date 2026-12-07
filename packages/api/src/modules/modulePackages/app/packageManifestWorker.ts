// The worker `readPackageManifest` runs: it reads bytes and JSON only, and runs no package code.
import { parentPort, workerData } from "node:worker_threads";

import {
  digestOf,
  MAX_UNPACKED_BYTES,
  measureMigrationPackage,
  parseManifest,
  readTarArchive,
} from "../domain";
import { gunzipWithin } from "../helpers";
import type { ArchiveInspection, ManifestReading, PlanReading } from "./packageManifestReader";

function readArchive({
  bytes: raw,
  expectedDigest,
}: ArchiveInspection): ManifestReading | PlanReading {
  const bytes = Buffer.from(raw);
  if (expectedDigest !== undefined && digestOf(bytes) !== expectedDigest) {
    return { refusal: "DIGEST_MISMATCH" };
  }
  let entries;
  let unpackedBytes;
  try {
    const tar = gunzipWithin(bytes, MAX_UNPACKED_BYTES);
    unpackedBytes = tar.length;
    entries = readTarArchive(tar);
  } catch {
    return { refusal: "ARCHIVE_INVALID" };
  }
  try {
    return expectedDigest === undefined
      ? { manifest: parseManifest(entries) }
      : { ...measureMigrationPackage(entries), unpackedBytes };
  } catch {
    return { refusal: "MANIFEST_INVALID" };
  }
}

parentPort?.postMessage(readArchive(workerData as ArchiveInspection));
