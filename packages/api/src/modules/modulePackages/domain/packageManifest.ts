import { valid, validRange } from "semver";
import { z } from "zod";

import { MANIFEST_PATH, MAX_MANIFEST_BYTES } from "./modulePackage";
import type { TarEntry } from "./tarArchive";

/** A package's `broccoli-module.json`: the module it holds and where its entries are. */
export type PackageManifest = z.infer<typeof manifestSchema>;

/** The package's manifest, read once from its entries; refuses one that is missing, too large or wrong. */
export function parseManifest(entries: readonly TarEntry[]): PackageManifest {
  const files = new Map(
    entries.filter(({ type }) => type === "file").map(({ path, content }) => [path, content]),
  );
  const manifest = parseFields(files.get(MANIFEST_PATH));
  if (!files.has(manifest.server) || !files.has(manifest.web)) {
    throw new Error("The manifest names an entry the package does not hold.");
  }
  return manifest;
}

const semverRange = z.string().refine((range) => validRange(range) !== null);
const manifestSchema = z.object({
  id: z.string().min(1),
  version: z.string().refine((version) => valid(version) !== null),
  sdk: semverRange,
  webSdk: semverRange,
  dependsOn: z.array(z.string()),
  server: z.string().endsWith(".mjs"),
  web: z.string().startsWith("web/").endsWith(".js"),
});

function parseFields(content: Buffer | undefined): PackageManifest {
  if (content === undefined) throw new Error("The package has no manifest.");
  if (content.length > MAX_MANIFEST_BYTES) {
    throw new Error(`The manifest is larger than ${MAX_MANIFEST_BYTES / 1024} KiB.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(content.toString("utf8"));
  } catch {
    throw new Error("The manifest is not JSON.");
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) throw new Error("The manifest's fields are invalid.");
  return parsed.data;
}
