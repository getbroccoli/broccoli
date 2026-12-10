import type { Tx } from "@getbroccoli/sdk/db";

import { changedModules } from "../domain";
import { effectiveLiveBuildOf, LiveBuildRefused, type LiveImage } from "./buildBaseline";
import type { BuildPackageEntry, createSandboxBuilds } from "./sandboxBuilds";

/** The one version the build changes against live, or null: none, several or live in flux. */
export async function changedVersionOf(
  tx: Tx,
  dependencies: LiveImage,
  builds: ReturnType<typeof createSandboxBuilds>,
  entries: BuildPackageEntry[],
) {
  try {
    const live = await effectiveLiveBuildOf(tx, dependencies);
    const changed = changedModules(await builds.entriesOf(tx, live.build.packages), entries);
    return changed.length === 1
      ? (entries.find(({ module }) => module === changed[0])?.version ?? null)
      : null;
  } catch (error) {
    if (error instanceof LiveBuildRefused) return null;
    throw error;
  }
}
