import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { type Connection, type Orm, type PageArgs, type Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type ModuleBuild, sandboxRepository } from "../db";
import {
  type PreviewState,
  previewStateOf,
  requireBuildOwner,
  reviewMenuLabel,
  SANDBOX_NOT_FOUND,
  type SandboxBuild,
  type SandboxStartingDatabase,
} from "../domain";
import type { CatalogPackage, ModulePackageCatalog } from "../ports";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import type { ReleaseCapability } from "./buildReleasePreflight";
import {
  type BuildReleaseReadback,
  type BuildReleaseReadbackOptions,
  readBuildRelease,
  readPublishAttemptPage,
} from "./buildReleaseReadback";
import {
  createBuildRevert,
  type ReleaseRevertInput,
  type ReleaseRevertPreview,
} from "./buildRevert";
import { changedVersions, createPublisher, onlyChange } from "./publishRequest";
import type { SandboxReadoutService } from "./sandboxReadoutService";

const identifier = z.uuid();

export interface VersionPublishInput {
  sandboxId: string;
  runId: string;
  buildDigest: string;
}

/** Owners publish the exact preview they tried and undo a publish in a supported live installation. */
export interface BuildApprovals {
  /** Approves and requests the release of the run's version in one step; a repeat returns the pending attempt. */
  publishVersion(
    ctx: SecurityContext,
    input: VersionPublishInput,
  ): Promise<{ attempt: ModuleBuild; created: boolean }>;
  /** What live would lose by reverting this release; it changes nothing. */
  revertPreview(ctx: SecurityContext, releaseId: string): Promise<ReleaseRevertPreview>;
  /** Records one revert request; retries return the same pending request. */
  revertRelease(
    ctx: SecurityContext,
    input: ReleaseRevertInput,
  ): Promise<{ release: ModuleBuild; created: boolean }>;
  liveBuild(ctx: SecurityContext): Promise<SandboxBuild>;
  releaseReadback(
    ctx: SecurityContext,
    options?: BuildReleaseReadbackOptions,
  ): Promise<BuildReleaseReadback>;
  /** What a preview changes against live and its state, for the owner's Studio. */
  previewFacts(
    ctx: SecurityContext,
    sandboxId: string,
  ): Promise<{
    runId: string | null;
    buildDigest: string;
    module: string | null;
    version: string | null;
    /** The module's menu label in the preview's build; null when live or the preview names it neither. */
    menuLabel: string | null;
    state: PreviewState;
    startedByAgent: boolean;
    /** How the current run's database started; null before the first run. */
    startingDatabase: SandboxStartingDatabase | null;
    /** The version of the preview's module that live runs; null when live lacks it. */
    liveVersion: string | null;
  }>;
  /** The sandbox a run belonged to, or null once it is deleted. */
  sandboxIdOfRun(ctx: SecurityContext, runId: string): Promise<string | null>;
  approvals(ctx: SecurityContext, page: PageArgs): Promise<Connection<ModuleBuild>>;
  packageEntries(ctx: SecurityContext, digests: readonly string[]): Promise<CatalogPackage[]>;
  people(
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<{ id: string; name: string; email: string }[]>;
}

export function createBuildApprovals({
  orm,
  transact,
  logger,
  packages,
  release,
  releaseIdentity,
  releaseCapability,
  liveMenuPaths = [],
  readouts,
  clock = () => new Date(),
}: LiveImage & {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  packages: ModulePackageCatalog;
  releaseCapability?: ReleaseCapability;
  /** Live's app menu paths, which the preview's menu adds to. */
  liveMenuPaths?: readonly string[];
  /** The readout that serves the preview run's app menu. */
  readouts?: Pick<SandboxReadoutService, "readAppMenu">;
  clock?: () => Date;
}): BuildApprovals {
  const image = { release, releaseIdentity };
  const revert = createBuildRevert({ orm, transact, image, releaseCapability, logger, clock });
  const publish = createPublisher({
    transact,
    logger,
    image,
    releaseCapability,
    packages,
    clock,
  });

  return {
    publishVersion: async (ctx, input) =>
      publish(requireBuildOwner(ctx, "Only the owner can publish a version."), input),

    revertPreview: revert.preview,

    revertRelease: revert.request,

    async liveBuild(ctx) {
      requireBuildOwner(ctx, "Only the owner can review the live build.");
      return (await effectiveLiveBuildOf(orm, image)).build;
    },

    async releaseReadback(ctx, options) {
      requireBuildOwner(ctx, "Only the owner can review build releases.");
      return readBuildRelease({ orm, image, releaseCapability, logger }, options);
    },

    async previewFacts(ctx, sandboxId) {
      requireBuildOwner(ctx, "Only the owner can review previews.");
      const sandboxes = sandboxRepository(orm);
      const sandbox = await sandboxes.find(sandboxId);
      if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
      const [run] = await sandboxes.findCurrentRuns([sandboxId]);
      const live = await effectiveLiveBuildOf(orm, image);
      const changed = run ? await changedVersions(orm, packages, run.build, live.build) : [];
      const only = onlyChange(changed);
      const state = previewStateOf({
        run: run ?? null,
        liveBuild: live,
        changedModules: changed.map(({ module }) => module),
      });
      const menu =
        state === "PREVIEW_READY_TO_PUBLISH" && run
          ? await readouts?.readAppMenu(ctx, { runId: run.id }).catch(() => null)
          : null;
      return {
        runId: run && !run.endedAt ? run.id : null,
        buildDigest: run?.buildDigest ?? sandbox.buildDigest,
        module: only?.module ?? null,
        version: only?.version ?? null,
        menuLabel: menu?.entries
          ? reviewMenuLabel(liveMenuPaths, menu.entries, only?.module ?? null)
          : null,
        state,
        startedByAgent: !!run?.viaAgentConnection,
        startingDatabase: run?.startingDatabase ?? null,
        liveVersion: only ? await liveVersionOf(orm, packages, live.build, only.module) : null,
      };
    },

    async sandboxIdOfRun(ctx, runId) {
      requireBuildOwner(ctx, "Only the owner can review publish attempts.");
      if (!identifier.safeParse(runId).success) return null;
      const run = await sandboxRepository(orm).findRun(runId);
      return run?.sandboxId ?? null;
    },

    approvals(ctx, page) {
      requireBuildOwner(ctx, "Only the owner can review build approvals.");
      return readPublishAttemptPage(orm, page);
    },

    packageEntries(ctx, digests) {
      requireBuildOwner(ctx, "Only the owner can review build packages.");
      return packages.findByDigests(orm, digests);
    },

    people(ctx, ids) {
      requireBuildOwner(ctx, "Only the owner can review approval provenance.");
      return sandboxRepository(orm).findCreators(ids);
    },
  };
}

/** The version of `module` in live's build; null when live lacks it. */
async function liveVersionOf(
  orm: Orm,
  catalog: ModulePackageCatalog,
  live: SandboxBuild,
  module: string,
) {
  const rows = await catalog.findByDigests(orm, live.packages);
  return rows.find((row) => row.module === module)?.version ?? null;
}
