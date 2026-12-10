import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import {
  type Connection,
  isUniqueViolation,
  type Orm,
  type PageArgs,
  type Transact,
  type Tx,
} from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type ModuleBuild,
  moduleBuildsRepository,
  ONE_RELEASE_IN_PROGRESS,
  sandboxRepository,
} from "../db";
import {
  changedModules,
  PreviewChangedError,
  type PreviewState,
  previewStateOf,
  requireBuildOwner,
  SANDBOX_NOT_FOUND,
  type SandboxBuild,
} from "../domain";
import type { CatalogPackage, ModulePackageCatalog } from "../ports";
import { buildApprovalRefusal } from "./buildApprovalRefusal";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import { readReleasePreflight, type ReleaseCapability } from "./buildReleasePreflight";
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
    state: PreviewState;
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
  clock = () => new Date(),
}: LiveImage & {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  packages: ModulePackageCatalog;
  releaseCapability?: ReleaseCapability;
  clock?: () => Date;
}): BuildApprovals {
  const image = { release, releaseIdentity };
  const revert = createBuildRevert({ orm, transact, image, releaseCapability, logger, clock });
  return {
    async publishVersion(ctx, input) {
      const owner = requireBuildOwner(ctx, "Only the owner can publish a version.");
      const { sandboxId } = input;
      if (!identifier.safeParse(sandboxId).success)
        throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
      const preflight = await readReleasePreflight(releaseIdentity, releaseCapability);
      const releaseTransact = releaseCapability ? releaseCapability.transact : transact;
      const result = await releaseTransact(async (tx) => {
        return requestPublish(tx, { owner, input, preflight, image, packages, clock });
      }).catch((error: unknown) => {
        const code = refusalCodeOf(error);
        if (code) logger.warn({ ...input, code, byAgent: false }, "Version publish refused");
        if (isUniqueViolation(error, ONE_RELEASE_IN_PROGRESS)) throw conflict(RELEASE_IN_PROGRESS);
        throw error;
      });
      const { attempt } = result;
      if (result.created) {
        logger.info(
          {
            buildId: attempt.id,
            releaseId: attempt.releaseId,
            sandboxId,
            runId: input.runId,
            byAgent: false,
          },
          "Version publish requested",
        );
      } else {
        logger.info({ buildId: attempt.id, sandboxId }, "Version publish already pending");
      }
      return result;
    },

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
      const [only, ...others] = changed;
      return {
        runId: run && !run.endedAt ? run.id : null,
        buildDigest: run?.buildDigest ?? sandbox.buildDigest,
        module: others.length === 0 ? (only?.module ?? null) : null,
        version: others.length === 0 ? (only?.version ?? null) : null,
        state: previewStateOf({
          run: run ?? null,
          liveBuild: live,
          changedModules: changed.map(({ module }) => module),
        }),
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

interface PublishRequest {
  owner: { userId: string };
  input: VersionPublishInput;
  preflight: Awaited<ReturnType<typeof readReleasePreflight>>;
  image: LiveImage;
  packages: ModulePackageCatalog;
  clock: () => Date;
}

/** One release transaction: records the attempt for the previewed run, or returns the pending one. */
async function requestPublish(
  tx: Tx,
  { owner, input, preflight, image, packages, clock }: PublishRequest,
) {
  const { sandboxId } = input;
  const releases = moduleBuildsRepository(tx);
  await releases.lockReleases();
  const pending = await releases.pendingRelease();
  if (pending?.testedInRun === input.runId && pending.buildDigest === input.buildDigest) {
    return { attempt: pending, created: false };
  }
  if ("error" in preflight) throw preflight.error;
  if (preflight.refusal !== null) throw new ApplicationError("UNAVAILABLE", preflight.refusal);
  const sandboxes = sandboxRepository(tx);
  const sandbox = await sandboxes.lock(sandboxId);
  if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
  const run = await sandboxes.findLiveRun(sandbox.id);
  if (!run || run.id !== input.runId || run.buildDigest !== input.buildDigest) {
    throw new PreviewChangedError();
  }
  const live = await effectiveLiveBuildOf(tx, image);
  const refusal = await buildApprovalRefusal(tx, packages, run, live);
  if (refusal) throw conflict(refusal);
  if (pending || (await releases.pendingRevert())) throw conflict(RELEASE_IN_PROGRESS);
  const { module, version } = await changedVersion(tx, packages, run.build, live.build);
  const now = clock();
  const attempt = await releases.insertPublishAttempt({
    id: randomUUID(),
    build: { ...run.build, releaseIdentity: run.build.releaseIdentity! },
    buildDigest: run.buildDigest,
    testedInRun: run.id,
    sandboxName: sandbox.name,
    startingData: sandbox.startingData,
    startedByAgent: run.viaAgentConnection !== null,
    approvedBy: owner.userId,
    approvedAt: now,
    baseReleasedBuildId: run.baseReleasedBuildId,
    baseBuildDigest: run.baseBuildDigest!,
    module,
    version,
    requestedByAgent: false,
    releaseId: randomUUID(),
    releaseRequestedBy: owner.userId,
    releaseRequestedAt: now,
  });
  tx.publish("sandboxes.version_publish_requested", {
    buildId: attempt.id,
    sandboxId: sandbox.id,
    byAgent: false,
  });
  return { attempt, created: true };
}

function conflict(message: string) {
  return new ApplicationError("CONFLICT", message);
}

/** The modules the build changes against live, each with its version in the build. */
async function changedVersions(
  db: Orm | Tx,
  catalog: ModulePackageCatalog,
  build: SandboxBuild,
  live: SandboxBuild,
) {
  const rows = await catalog.findByDigests(db, [...build.packages, ...live.packages]);
  const entry = (digest: string) => rows.find((row) => row.digest === digest)!;
  return changedModules(live.packages.map(entry), build.packages.map(entry)).map((module) => ({
    module,
    version: rows.find((row) => build.packages.includes(row.digest) && row.module === module)!
      .version,
  }));
}

async function changedVersion(
  tx: Tx,
  catalog: ModulePackageCatalog,
  build: SandboxBuild,
  live: SandboxBuild,
) {
  const [changed, ...others] = await changedVersions(tx, catalog, build, live);
  if (!changed || others.length > 0) throw conflict(NOT_ONE_MODULE);
  return changed;
}

function refusalCodeOf(error: unknown) {
  if (error instanceof PreviewChangedError) return error.code;
  return error instanceof ApplicationError &&
    (error.code === "CONFLICT" || error.code === "UNAVAILABLE")
    ? error.code
    : null;
}

const NOT_ONE_MODULE = "This preview doesn’t change exactly one module.";
const RELEASE_IN_PROGRESS = "Another build is being released.";
