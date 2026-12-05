// The worker `readPackageManifest` runs: it reads bytes and JSON only, and runs no package code.
import { parentPort, workerData } from "node:worker_threads";

import { MAX_UNPACKED_BYTES, parseManifest, readTarArchive } from "../domain";
import { gunzipWithin } from "../helpers";
import type { ManifestReading } from "./packageManifestReader";

function readManifest(bytes: Buffer): ManifestReading {
  let entries;
  try {
    entries = readTarArchive(gunzipWithin(bytes, MAX_UNPACKED_BYTES));
  } catch {
    return { refusal: "ARCHIVE_INVALID" };
  }
  try {
    return { manifest: parseManifest(entries) };
  } catch {
    return { refusal: "MANIFEST_INVALID" };
  }
}

parentPort?.postMessage(readManifest(Buffer.from(workerData as Uint8Array)));
