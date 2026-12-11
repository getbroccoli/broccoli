import type { Tx } from "@getbroccoli/sdk/db";

import type { ModulePackageCatalog } from "../ports";
import type { SandboxBuild } from "../domain";
import { effectiveLiveBuildOf, LiveBuildRefused, type LiveImage } from "./buildBaseline";
import { changedVersions, onlyChange } from "./publishRequest";

/** The one version the build changes against live, or null: none, several or live in flux. */
export async function changedVersionOf(
  tx: Tx,
  dependencies: LiveImage,
  catalog: ModulePackageCatalog,
  build: SandboxBuild,
) {
  try {
    const live = await effectiveLiveBuildOf(tx, dependencies);
    return onlyChange(await changedVersions(tx, catalog, build, live.build));
  } catch (error) {
    if (error instanceof LiveBuildRefused) return null;
    throw error;
  }
}
