import { isAbsolute, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import type { OptionalModule } from "../../optionalModule";
import type { PackageManifest } from "./packageManifest";

type ServerEntry = Omit<OptionalModule, "migrations"> & {
  migrations?: { folder: URL; table: string };
};

/**
 * The module a package's server entry default-exports, checked for shape only: its code runs
 * later, through the start checks every module passes. Its migrations must lie inside `packageFolder`.
 */
export function parseServerEntry(
  exported: unknown,
  packageFolder: string,
  declaredMigrations = false,
): ServerEntry {
  if (declaredMigrations) {
    return {
      definition: definitionOnly.parse(exported).definition as OptionalModule["definition"],
    };
  }
  const parsed = serverEntrySchema.safeParse(exported);
  if (!parsed.success) {
    throw new Error("The server entry does not export a module definition and its migrations.");
  }
  // The shape is checked; what `create` takes and returns, only running it shows.
  const definition = parsed.data.definition as OptionalModule["definition"];
  const { migrations } = parsed.data;
  if (!migrations) return { definition };
  // A copy, so the folder checked is the folder used even if the package changes its URL later.
  const folder = new URL(migrations.folder.href);
  if (!isInside(folder, packageFolder)) {
    throw new Error("The server entry's migrations are outside its package.");
  }
  return { definition, migrations: { folder, table: migrations.table } };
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
const definitionOnly = serverEntrySchema.pick({ definition: true });

function isInside(folder: URL, packageFolder: string): boolean {
  if (folder.protocol !== "file:") return false;
  const path = relative(packageFolder, fileURLToPath(folder));
  return path !== ".." && !path.startsWith("../") && !isAbsolute(path);
}
