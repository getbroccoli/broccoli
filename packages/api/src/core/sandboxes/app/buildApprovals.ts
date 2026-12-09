import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import {
  type Connection,
  isUniqueViolation,
  type Orm,
  type PageArgs,
  type Transact,
} from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type ModuleBuild,
  moduleBuildsRepository,
  ONE_RELEASE_IN_PROGRESS,
  sandboxRepository,
  type StoredSandboxRun,
} from "../db";
import { SANDBOX_NOT_FOUND, type SandboxBuild } from "../domain";
import type { CatalogPackage, ModulePackageCatalog } from "../ports";
import { BUILD_CHANGED, buildApprovalRefusal } from "./buildApprovalRefusal";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import { requireBuildOwner } from "./buildOwner";
import { readReleasePreflight, type ReleaseCapability } from "./buildReleasePreflight";
import {
  type BuildReleaseReadback,
  type BuildReleaseReadbackOptions,
  canStartReleaseAttempt,
  readApprovalPage,
  readBuildRelease,
  readBuildReleaseAttempt,
  releaseTargetRefusal,
} from "./buildReleaseReadback";
import {
  createBuildRevert,
  type ReleaseRevertInput,
  type ReleaseRevertPreview,
} from "./buildRevert";

const identifier = z.uuid();

export interface BuildApprovalInput {
  sandboxId: string;
  runId: string;
  buildDigest: string;
}

/** Owners retain tested builds and can request release in a supported live installation. */
export interface BuildApprovals {
  approveBuild(ctx: SecurityContext, input: BuildApprovalInput): Promise<ModuleBuild>;
  /** Records intent. Requesting a refused approval again can create a fresh attempt. */
  releaseBuild(
    ctx: SecurityContext,
    input: { approvedBuildId: string },
  ): Promise<{ attempt: ModuleBuild; created: boolean }>;
  /** What live would lose by reverting this release; it changes nothing. */
  revertPreview(ctx: SecurityContext, releaseId: string): Promise<ReleaseRevertPreview>;
  /** Records one revert request; retries return the same pending request. */
  revertRelease(
    ctx: SecurityContext,
    input: ReleaseRevertInput,
  ): Promise<{ release: ModuleBuild; created: boolean }>;
  approvalForSandbox(
    ctx: SecurityContext,
    sandboxId: string,
    expectedRunId?: string | null,
  ): Promise<{
    run: StoredSandboxRun;
    approval: ModuleBuild | null;
    refusal: string | null;
  } | null>;
  liveBuild(ctx: SecurityContext): Promise<SandboxBuild>;
  releaseReadback(
    ctx: SecurityContext,
    options?: BuildReleaseReadbackOptions,
  ): Promise<BuildReleaseReadback>;
  releaseAttempt(ctx: SecurityContext, approvedBuildId: string): Promise<ModuleBuild | null>;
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
    async approveBuild(ctx, input) {
      const owner = requireBuildOwner(ctx, "Only the owner can approve a build.");
      if (!identifier.safeParse(input.sandboxId).success)
        throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
      const result = await transact(async (tx) => {
        // Start, end, Ready and approval all hold the sandbox lock.
        const sandboxes = sandboxRepository(tx);
        const sandbox = await sandboxes.lock(input.sandboxId);
        if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
        const run = await sandboxes.findLiveRun(sandbox.id);
        if (!run || run.id !== input.runId || run.buildDigest !== input.buildDigest)
          throw conflict(BUILD_CHANGED);
        const live = await effectiveLiveBuildOf(tx, image);
        const refusal = await buildApprovalRefusal(tx, packages, run, live);
        if (refusal) throw conflict(refusal);
        const identity = run.build.releaseIdentity;
        if (!identity || !run.baseBuildDigest) {
          throw conflict(BUILD_CHANGED);
        }
        const approvals = moduleBuildsRepository(tx);
        const existing = await approvals.approvalForRun(run.id);
        if (existing) return { approval: existing, created: false };
        const approval = await approvals.approve({
          id: randomUUID(),
          build: { ...run.build, releaseIdentity: identity },
          buildDigest: run.buildDigest,
          testedInRun: run.id,
          sandboxName: sandbox.name,
          startingData: sandbox.startingData,
          startedByAgent: run.viaAgentConnection !== null,
          approvedBy: owner.userId,
          approvedAt: clock(),
          baseReleasedBuildId: run.baseReleasedBuildId,
          baseBuildDigest: run.baseBuildDigest,
        });
        return { approval, created: true };
      });
      if (result.created) {
        logger.info(
          { buildId: result.approval.id, runId: input.runId, sandboxId: input.sandboxId },
          "Sandbox build approved",
        );
      }
      return result.approval;
    },

    async releaseBuild(ctx, input) {
      const owner = requireBuildOwner(ctx, "Only the owner can release a build.");
      const buildId = parseApprovalId(input.approvedBuildId);
      const seen = await moduleBuildsRepository(orm).findApproval(buildId);
      if (!seen) throw approvalNotFound();

      const preflight = await readReleasePreflight(
        releaseIdentity,
        hasDurableAttempt(seen) ? undefined : releaseCapability,
      );

      const releaseTransact = releaseCapability ? releaseCapability.transact : transact;
      const result = await releaseTransact(async (tx) => {
        const releases = moduleBuildsRepository(tx);
        await releases.lockReleases();
        const approved = await releases.findApproval(buildId);
        if (!approved) throw approvalNotFound();
        if (hasDurableAttempt(approved)) return { attempt: approved, created: false };
        if ("error" in preflight) throw preflight.error;
        if (approved.phase !== seen.phase || approved.releaseId !== seen.releaseId) {
          throw conflict(ATTEMPT_CHANGED);
        }
        if (preflight.refusal !== null) {
          throw new ApplicationError("UNAVAILABLE", preflight.refusal);
        }
        if (!canStartReleaseAttempt(approved)) throw conflict(ATTEMPT_CHANGED);
        const targetRefusal = releaseTargetRefusal(approved, await effectiveLiveBuildOf(tx, image));
        if (targetRefusal) throw conflict(targetRefusal);
        if (await releases.pendingRelease()) throw conflict(RELEASE_IN_PROGRESS);
        if (await releases.pendingRevert()) throw conflict(RELEASE_IN_PROGRESS);

        const attempt = await releases.requestRelease(buildId, approved.releaseId, {
          releaseId: randomUUID(),
          releaseRequestedBy: owner.userId,
          releaseRequestedAt: clock(),
        });
        if (!attempt) throw conflict(ATTEMPT_CHANGED);
        return { attempt, created: true };
      }).catch((error: unknown) => {
        if (isUniqueViolation(error, ONE_RELEASE_IN_PROGRESS)) throw conflict(RELEASE_IN_PROGRESS);
        if (error instanceof ApplicationError && error.code === "UNAVAILABLE") {
          logger.warn({ buildId, outcome: error.code }, "Build release request refused");
        }
        throw error;
      });
      if (result.created) {
        logger.info({ buildId, releaseId: result.attempt.releaseId }, "Build release requested");
      }
      return result;
    },

    revertPreview: revert.preview,

    revertRelease: revert.request,

    async approvalForSandbox(ctx, sandboxId, expectedRunId) {
      requireBuildOwner(ctx, "Only the owner can review build approvals.");
      if (expectedRunId === null) return null;
      const runs = sandboxRepository(orm);
      const run =
        expectedRunId === undefined
          ? (await runs.findCurrentRuns([sandboxId]))[0]
          : await runs.findRun(expectedRunId);
      if (!run?.build.releaseIdentity || run.sandboxId !== sandboxId) return null;
      const [approval, live] = await Promise.all([
        moduleBuildsRepository(orm).approvalForRun(run.id),
        effectiveLiveBuildOf(orm, image),
      ]);
      return { run, approval, refusal: await buildApprovalRefusal(orm, packages, run, live) };
    },

    async liveBuild(ctx) {
      requireBuildOwner(ctx, "Only the owner can review the live build.");
      return (await effectiveLiveBuildOf(orm, image)).build;
    },

    async releaseReadback(ctx, options) {
      requireBuildOwner(ctx, "Only the owner can review build releases.");
      return readBuildRelease({ orm, image, releaseCapability, logger }, options);
    },

    async releaseAttempt(ctx, approvedBuildId) {
      requireBuildOwner(ctx, "Only the owner can review build releases.");
      return readBuildReleaseAttempt(orm, parseApprovalId(approvedBuildId));
    },

    approvals(ctx, page) {
      requireBuildOwner(ctx, "Only the owner can review build approvals.");
      return readApprovalPage(orm, page);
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

function conflict(message: string) {
  return new ApplicationError("CONFLICT", message);
}

function approvalNotFound() {
  return new ApplicationError("NOT_FOUND", "This approval doesn't exist.");
}

function parseApprovalId(value: string) {
  const id = identifier.safeParse(value);
  if (!id.success) throw approvalNotFound();
  return id.data;
}

function hasDurableAttempt(build: ModuleBuild) {
  return (
    build.phase === "RELEASE_REQUESTED" ||
    build.phase === "RELEASE_ACTIVATED" ||
    build.phase === "RELEASED" ||
    (build.phase === "RELEASE_FAILED" && build.activationOrder !== null)
  );
}

const ATTEMPT_CHANGED = "This release attempt changed. Review its status before trying again.";
const RELEASE_IN_PROGRESS = "Another build is being released.";
