import type { Orm, Tx } from "@getbroccoli/sdk/db";

import type { StoredSandboxRun } from "../db";
import { buildDigest, RELEASE_IDENTITY } from "../domain";
import type { ModulePackageCatalog } from "../ports";
import { type EffectiveLiveBuild, keepsActiveModules, matchesBaseline } from "./buildBaseline";
import { hasCurrentMigrationWitness } from "./sandboxMigrationWitness";

export async function buildApprovalRefusal(
  db: Orm | Tx,
  catalog: ModulePackageCatalog,
  run: StoredSandboxRun,
  live: EffectiveLiveBuild,
): Promise<string | null> {
  const { build } = run;
  if (
    run.state !== "READY" ||
    run.endedAt !== null ||
    run.migrations?.releaseStep !== "APPLIED" ||
    !build.releaseIdentity ||
    !RELEASE_IDENTITY.test(build.releaseIdentity) ||
    run.attestedReleaseIdentity !== build.releaseIdentity ||
    buildDigest(build) !== run.buildDigest
  )
    return BUILD_CHANGED;
  if (build.releaseIdentity !== live.build.releaseIdentity || !matchesBaseline(run, live.baseline))
    return "Start a new sandbox with this build on the current live release before approving it.";
  if (run.buildDigest === live.baseline.baseBuildDigest) return "This build already runs on live.";
  if (build.packages.length > 0 && !hasCurrentMigrationWitness(run)) {
    return "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.";
  }
  const rows = await catalog.findByDigests(db, [...build.packages, ...live.build.packages]);
  const modules = new Map(rows.map(({ digest, module }) => [digest, module]));
  let previous: string | undefined;
  for (const digest of build.packages) {
    const name = modules.get(digest);
    if (name === undefined || (previous !== undefined && previous >= name)) return BUILD_CHANGED;
    previous = name;
  }
  if (!keepsActiveModules(modules, build.packages, live.build.packages)) {
    return "This build is missing a module that runs on live. Start a new sandbox test.";
  }
  return null;
}

export const BUILD_CHANGED =
  "This sandbox run changed or ended. Review the current run or start a new sandbox test.";
