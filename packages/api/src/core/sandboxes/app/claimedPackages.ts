import type { Orm } from "@getbroccoli/sdk/db";

import type { SandboxBuild } from "../domain";
import type { ModulePackageCatalog } from "../ports";
import type { ClaimedRun } from "./slotControlService";

/** The build's packages as the runner fetches them; packages are never deleted, so each is stored. */
export async function packagesOf(
  catalog: ModulePackageCatalog,
  orm: Orm,
  build: SandboxBuild,
): Promise<ClaimedRun["packages"]> {
  const stored = await catalog.findByDigests(orm, build.packages);
  return build.packages.map((digest) => {
    const found = stored.find((entry) => entry.digest === digest);
    if (!found) throw new Error(`The build names a package that isn't stored: ${digest}`);
    return { moduleId: found.module, version: found.version, digest };
  });
}
