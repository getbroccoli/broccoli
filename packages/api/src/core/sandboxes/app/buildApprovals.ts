import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import {
  type Connection,
  isUniqueViolation,
  type Orm,
  type PageArgs,
  paginate,
  type Transact,
  type Tx,
} from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";

import {
  type ModuleBuild,
  moduleBuildsRepository,
  ONE_RELEASE_IN_PROGRESS,
  sandboxRepository,
  type StoredSandboxRun,
} from "../db";
import { buildDigest, RELEASE_IDENTITY, SANDBOX_NOT_FOUND, type SandboxBuild } from "../domain";
import type { CatalogPackage, ModulePackageCatalog } from "../ports";
import { type LiveImage, liveBuildOf, matchesBaseline } from "./buildBaseline";
import { readReleasePreflight, type ReleaseCapability } from "./buildReleasePreflight";
import { hasCurrentMigrationWitness } from "./sandboxMigrationWitness";

const CHANGED =
  "This sandbox run changed or ended. Review the current run or start a new sandbox test.";
const FRESH_TEST =
  "Start a new sandbox with this build on the current live release before approving it.";
const ALREADY_LIVE = "This build already runs on live.";
const identifier = z.uuid();

export interface BuildApprovalInput {
  sandboxId: string;
  runId: string;
  buildDigest: string;
}

/** Owners retain tested builds and can request release in a supported live installation. */
export interface BuildApprovals {
  approveBuild(ctx: SecurityContext, input: BuildApprovalInput): Promise<ModuleBuild>;
  releaseBuild(
    ctx: SecurityContext,
    input: { approvedBuildId: string },
  ): Promise<{ attempt: ModuleBuild; created: boolean }>;
  approvalForSandbox(
    ctx: SecurityContext,
    sandboxId: string,
    expectedRunId?: string | null,
  ): Promise<{
    run: StoredSandboxRun;
    approval: ModuleBuild | null;
    refusal: string | null;
  } | null>;
  liveBuild(ctx: SecurityContext): SandboxBuild;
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
  /** Before wiring a live caller, bind the release transaction to the held writer through commit. */
  releaseCapability?: ReleaseCapability;
  clock?: () => Date;
}): BuildApprovals {
  const live = liveBuildOf({ release, releaseIdentity });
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
          throw conflict(CHANGED);
        const refusal = approvalRefusal(run, live);
        if (refusal) throw conflict(refusal);
        const identity = run.build.releaseIdentity;
        if (!identity || !run.baseBuildDigest || !(await completeBuild(tx, packages, run.build))) {
          throw conflict(CHANGED);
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
      const selection = identifier.safeParse(input.approvedBuildId);
      if (!selection.success) throw approvalNotFound();
      const buildId = selection.data;
      const seen = await moduleBuildsRepository(orm).findApproval(buildId);
      if (!seen) throw approvalNotFound();

      const preflight = await readReleasePreflight(
        releaseIdentity,
        hasDurableAttempt(seen) ? undefined : releaseCapability,
      );

      const result = await transact(async (tx) => {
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
        const refusedReleaseId = approved.phase === "RELEASE_REFUSED" ? approved.releaseId : null;
        if (approved.phase !== null && refusedReleaseId === null) throw conflict(ATTEMPT_CHANGED);
        requireCurrentRelease(approved, await releases.latestActivation(), live);
        if (await releases.pendingRelease()) throw conflict(RELEASE_IN_PROGRESS);

        const attempt = await releases.requestRelease(buildId, refusedReleaseId, {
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

    async approvalForSandbox(ctx, sandboxId, expectedRunId) {
      requireBuildOwner(ctx, "Only the owner can review build approvals.");
      if (expectedRunId === null) return null;
      const runs = sandboxRepository(orm);
      const run =
        expectedRunId === undefined
          ? (await runs.findCurrentRuns([sandboxId]))[0]
          : await runs.findRun(expectedRunId);
      if (!run?.build.releaseIdentity || run.sandboxId !== sandboxId) return null;
      const approval = await moduleBuildsRepository(orm).approvalForRun(run.id);
      return { run, approval, refusal: approvalRefusal(run, live) };
    },

    liveBuild(ctx) {
      requireBuildOwner(ctx, "Only the owner can review the live build.");
      return live.build;
    },

    approvals(ctx, page) {
      requireBuildOwner(ctx, "Only the owner can review build approvals.");
      return paginate(page, {
        order: { field: "APPROVED_AT", direction: "DESC" },
        keysetValues: { APPROVED_AT: z.tuple([z.iso.datetime(), z.uuid()]) },
        fetch: async ({ limit, after }) => {
          const rows = await moduleBuildsRepository(orm).approvals(
            limit,
            after ? { approvedAt: new Date(after[0]), id: after[1] } : undefined,
          );
          return rows.map((node) => ({ node, values: [node.approvedAt.toISOString(), node.id] }));
        },
      });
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

/** Build approval and release require the owner’s own session. */
function requireBuildOwner(ctx: SecurityContext, refusal: string) {
  ctx.requireOwnIdentity();
  if (!ctx.user?.isOwner || ctx.agentConnection) throw new ApplicationError("FORBIDDEN", refusal);
  return ctx.user;
}

function approvalRefusal(run: StoredSandboxRun, live: ReturnType<typeof liveBuildOf>) {
  if (
    run.state !== "READY" ||
    run.endedAt !== null ||
    run.migrations?.releaseStep !== "APPLIED" ||
    !run.build.releaseIdentity ||
    !RELEASE_IDENTITY.test(run.build.releaseIdentity) ||
    run.attestedReleaseIdentity !== run.build.releaseIdentity ||
    buildDigest(run.build) !== run.buildDigest
  )
    return CHANGED;
  if (
    run.build.releaseIdentity !== live.build.releaseIdentity ||
    !matchesBaseline(run, live.baseline)
  )
    return FRESH_TEST;
  if (run.buildDigest === live.baseline.baseBuildDigest) return ALREADY_LIVE;
  if (run.build.packages.length > 0 && !hasCurrentMigrationWitness(run)) {
    return "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.";
  }
  return null;
}

async function completeBuild(tx: Tx, catalog: ModulePackageCatalog, tested: SandboxBuild) {
  const rows = await catalog.findByDigests(tx, tested.packages);
  const modules = new Map(rows.map(({ digest, module }) => [digest, module]));
  let previous: string | undefined;
  for (const digest of tested.packages) {
    const name = modules.get(digest);
    if (name === undefined || (previous !== undefined && previous >= name)) return false;
    previous = name;
  }
  return true;
}

function conflict(message: string) {
  return new ApplicationError("CONFLICT", message);
}

function approvalNotFound() {
  return new ApplicationError("NOT_FOUND", "This approval doesn't exist.");
}

function hasDurableAttempt(build: ModuleBuild) {
  return (
    build.phase === "RELEASE_REQUESTED" ||
    build.phase === "RELEASE_ACTIVATED" ||
    build.phase === "RELEASED" ||
    (build.phase === "RELEASE_FAILED" && build.activationOrder !== null)
  );
}

function requireCurrentRelease(
  approved: ModuleBuild,
  latest: ModuleBuild | null,
  live: ReturnType<typeof liveBuildOf>,
) {
  if (latest?.phase === "RELEASE_ACTIVATED") {
    throw conflict("Live’s last activation is awaiting confirmation.");
  }
  if (latest && (latest.phase !== "RELEASED" || latest.releasedAt === null)) {
    throw conflict("Live’s last activation needs recovery before releasing another build.");
  }
  const baseline = latest
    ? {
        baseReleasedBuildId: latest.id,
        baseBuildDigest: buildDigest({ ...live.build, packages: latest.build.packages }),
      }
    : live.baseline;
  if (buildDigest(approved.build) !== approved.buildDigest) {
    throw conflict(
      "This approval doesn’t match the build it records. Run a new sandbox test and approve that build.",
    );
  }
  if (
    approved.build.releaseIdentity !== live.build.releaseIdentity ||
    !matchesBaseline(approved, baseline)
  ) {
    throw conflict("Live’s build has changed. Run and approve the build again.");
  }
}

const ATTEMPT_CHANGED = "This release attempt changed. Review its status before trying again.";
const RELEASE_IN_PROGRESS = "Another build is being released.";
