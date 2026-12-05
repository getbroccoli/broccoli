import { isAbsolute, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import type { OptionalModule } from "../../optionalModule";
import type { PackageManifest } from "./packageManifest";

/**
 * The module a package's server entry default-exports, checked for shape only: its code runs
 * later, through the start checks every module passes. Its migrations must lie inside `packageFolder`.
 */
export function parseServerEntry(exported: unknown, packageFolder: string): OptionalModule {
  const parsed = serverEntrySchema.safeParse(exported);
  if (!parsed.success) {
    throw new Error("The server entry does not export a module definition and its migrations.");
  }
  const { migrations } = parsed.data;
  if (migrations && !isInside(migrations.folder, packageFolder)) {
    throw new Error("The server entry's migrations are outside its package.");
  }
  // The shape is checked; what `create` takes and returns, only running it shows.
  return parsed.data as OptionalModule;
}

/** Refuses a definition whose id, version, SDK range or dependencies differ from its manifest's. */
export function checkDefinitionMatchesManifest(
  definition: OptionalModule["definition"],
  manifest: PackageManifest,
): void {
  const declared = [definition.id, definition.version, definition.sdkRange, definition.dependsOn];
  const described = [manifest.id, manifest.version, manifest.sdk, manifest.dependsOn];
  if (!isDeepStrictEqual(declared, described)) {
    throw new Error("The server definition differs from its manifest.");
  }
}

const serverEntrySchema = z.object({
  definition: z.object({
    id: z.string(),
    version: z.string(),
    sdkRange: z.string(),
    dependsOn: z.array(z.string()),
    create: z.custom<(dependencies: never) => unknown>((value) => typeof value === "function"),
  }),
  migrations: z.object({ folder: z.instanceof(URL), table: z.string().min(1) }).optional(),
});

function isInside(folder: URL, packageFolder: string): boolean {
  if (folder.protocol !== "file:") return false;
  const path = relative(packageFolder, fileURLToPath(folder));
  return path !== ".." && !path.startsWith("../") && !isAbsolute(path);
}
