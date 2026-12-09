import DataLoader from "dataloader";
import { ApplicationError } from "@getbroccoli/sdk";
import type { PageArgs } from "@getbroccoli/sdk/db";
import { type GraphqlContext, mutationPayload } from "@getbroccoli/sdk/graphql";

import { perRequest, type ResolversTypes, stopAfterReleaseResponse } from "../../../core/graphql";
import {
  type BuildApprovals,
  canStartReleaseAttempt,
  failedMigration,
  type ModuleBuild,
  RELEASE_FAILURES,
  releaseRevert,
  type ReleaseRevertPreview,
  type SandboxBuild,
  type SandboxRunState,
} from "../../../core/sandboxes";

const REFUSALS = ["CONFLICT", "NOT_FOUND", "UNAVAILABLE"] as const;
const REVERT_REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;

type OverviewKey = "live" | "attempt" | "eligibility" | PageArgs;
type ReleaseReadback = Awaited<ReturnType<BuildApprovals["releaseReadback"]>>;
type ApprovalPage = Exclude<ReleaseReadback["pages"][number], Error>;
type OverviewRead = { readback: ReleaseReadback; page?: ApprovalPage };

/** Adds owner-only build reads and actions beside the sandbox lifecycle. */
export function buildApprovalResolvers(approvals: BuildApprovals | undefined) {
  const service = () => {
    if (!approvals) throw new ApplicationError("UNAVAILABLE", "Sandboxes run only on live.");
    return approvals;
  };
  const request = approvalRequest(service);
  const displayName = async (id: string, context: GraphqlContext) => {
    const person = await request(context).people.load(id);
    return person?.name || person?.email || "Former owner";
  };
  return {
    SandboxesOverview: {
      liveBuild: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).overview.load("live")).readback.requireLiveBuild(),
      verifiedLiveBuild: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).overview.load("live")).readback.liveBuild,
      activeRelease: async (_parent: unknown, _args: unknown, context: GraphqlContext) => {
        const { confirmed } = (await request(context).overview.load("live")).readback;
        return confirmed?.phase === "RELEASED" ? releaseAttemptOf(confirmed) : null;
      },
      approvedBuilds: async (
        _parent: unknown,
        { first, after }: { first?: number | null; after?: string | null },
        context: GraphqlContext,
      ) => (await request(context).overview.load({ first: first ?? undefined, after })).page!,
      releaseRefusal: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).overview.load("eligibility")).readback.refusal,
      releaseAttempt: async (
        _parent: unknown,
        { approvedBuildId }: { approvedBuildId?: string | null },
        context: GraphqlContext,
      ) => {
        return releaseAttemptOf(
          approvedBuildId == null
            ? (await request(context).overview.load("attempt")).readback.attempt
            : await service().releaseAttempt(context.getActor(), approvedBuildId),
        );
      },
      revertPreview: async (
        _parent: unknown,
        { releaseId }: { releaseId: string },
        context: GraphqlContext,
      ) => service().revertPreview(context.getActor(), releaseId),
    },
    StoredSandbox: {
      buildApproval: async (
        { id, run }: { id: string; run?: { id: string; state: SandboxRunState } | null },
        _args: unknown,
        context: GraphqlContext,
      ) => {
        const runId = run?.state === "PREPARING" ? null : (run?.id ?? null);
        const value = await service().approvalForSandbox(context.getActor(), id, runId);
        // Reclaim can return a previously approved run to RELEASING.
        if (!value || (value.run.state === "RELEASING" && !value.approval)) return null;
        return {
          runId: value.run.id,
          build: value.run.build,
          buildDigest: value.run.buildDigest,
          startedByAgent: value.run.viaAgentConnection !== null,
          refusal: value.refusal,
          approval: value.approval,
        };
      },
    },
    SandboxBuildContents: {
      packages: ({ packages }: SandboxBuild, _args: unknown, context: GraphqlContext) =>
        Promise.all(packages.map((digest) => request(context).packages.load(digest))),
    },
    ApprovedSandboxBuild: {
      approvedBy: ({ approvedBy }: ModuleBuild, _args: unknown, context: GraphqlContext) =>
        displayName(approvedBy, context),
      approvedByViewer: ({ approvedBy }: ModuleBuild, _args: unknown, context: GraphqlContext) =>
        approvedBy === context.getActor().user?.userId,
      canRelease: async (approval: ModuleBuild, _args: unknown, context: GraphqlContext) => {
        if (!canStartReleaseAttempt(approval)) return false;
        const { overview, pageReadbacks } = request(context);
        const snapshot =
          pageReadbacks.get(approval) ?? (await overview.load("eligibility")).readback;
        return snapshot.canRequest(approval);
      },
      releaseAttempt: releaseAttemptOf,
    },
    SandboxBuildReleaseAttempt: {
      requestedBy: (
        { requestedBy }: Pick<NonNullable<ReturnType<typeof releaseAttemptOf>>, "requestedBy">,
        _args: unknown,
        context: GraphqlContext,
      ) => displayName(requestedBy, context),
    },
    SandboxReleaseRevertPreview: {
      release: (preview: ReleaseRevertPreview) => {
        const attempt = releaseAttemptOf(preview.release);
        if (!attempt) throw new Error("Revert preview has no persisted release attempt");
        return attempt;
      },
    },
    SandboxMutations: {
      approveBuild: (
        _parent: unknown,
        { input }: { input: Parameters<BuildApprovals["approveBuild"]>[1] },
        context: GraphqlContext,
      ) =>
        mutationPayload<ResolversTypes["SandboxBuildApprovePayload"]>(
          async () => ({
            approvedSandboxBuild: await service().approveBuild(context.getActor(), input),
          }),
          REFUSALS,
        ),
      releaseBuild: (
        _parent: unknown,
        { input }: { input: Parameters<BuildApprovals["releaseBuild"]>[1] },
        context: GraphqlContext,
      ) =>
        mutationPayload<ResolversTypes["SandboxBuildReleasePayload"]>(async () => {
          const result = await service().releaseBuild(context.getActor(), input);
          const attempt = releaseAttemptOf(result.attempt);
          if (!attempt) throw new Error("Release request has no persisted attempt");
          if (result.created) {
            stopAfterReleaseResponse(context, {
              buildId: attempt.approval.id,
              releaseId: attempt.id,
            });
          }
          return { attempt };
        }, REFUSALS),
      revertRelease: (
        _parent: unknown,
        { input }: { input: Parameters<BuildApprovals["revertRelease"]>[1] },
        context: GraphqlContext,
      ) =>
        mutationPayload<ResolversTypes["SandboxReleaseRevertPayload"]>(async () => {
          const result = await service().revertRelease(context.getActor(), input);
          const attempt = releaseAttemptOf(result.release);
          if (!attempt) throw new Error("Revert request has no persisted release attempt");
          if (result.created) {
            stopAfterReleaseResponse(context, {
              buildId: attempt.approval.id,
              releaseId: attempt.id,
            });
          }
          return { attempt };
        }, REVERT_REFUSALS),
    },
  };
}

function approvalRequest(service: () => BuildApprovals) {
  return perRequest((context) => {
    const ctx = context.getActor();
    const pageReadbacks = new WeakMap<ModuleBuild, ReleaseReadback>();
    // Sibling overview fields join the same snapshot before resolving nested approval fields.
    const overview = new DataLoader<OverviewKey, OverviewRead>(async (keys) => {
      const pages = keys.filter((key) => typeof key !== "string");
      const readback = await service().releaseReadback(ctx, {
        pages,
        eligibility: pages.length > 0 || keys.includes("eligibility"),
        includeAttempt: keys.some((key) => key !== "live"),
      });
      let pageIndex = 0;
      return keys.map((key) => {
        if (typeof key === "string") return { readback };
        const page = readback.pages[pageIndex++]!;
        if (page instanceof Error) return page;
        for (const { node } of page.edges) pageReadbacks.set(node, readback);
        return { readback, page };
      });
    });
    return {
      overview,
      pageReadbacks,
      packages: new DataLoader(async (keys: readonly string[]) => {
        const rows = await service().packageEntries(ctx, keys);
        return keys.map(
          (digest) =>
            rows.find((row) => row.digest === digest) ?? new Error("A build package is missing"),
        );
      }),
      people: new DataLoader(async (ids: readonly string[]) => {
        const rows = await service().people(ctx, ids);
        return ids.map((id) => rows.find((row) => row.id === id));
      }),
    };
  });
}

function releaseAttemptOf(approval: ModuleBuild | null) {
  if (
    !approval?.releaseId ||
    !approval.phase ||
    !approval.releaseRequestedBy ||
    !approval.releaseRequestedAt
  ) {
    return null;
  }
  const { failure, phase } = approval;
  const refusal: ResolversTypes["SandboxBuildReleaseRefusal"] | null =
    phase === "RELEASE_REFUSED" && (failure === "BACKUP_SPACE" || failure === "LIVE_BUILD_CHANGED")
      ? failure
      : null;
  const failed = phase === "RELEASE_FAILED" ? releaseFailureReadout(approval) : null;
  return {
    id: approval.releaseId,
    approval,
    phase,
    refusal,
    failure: failed?.failure ?? null,
    failedMigration: failed?.failedMigration ?? null,
    requestedBy: approval.releaseRequestedBy,
    requestedAt: approval.releaseRequestedAt,
    releasedAt: approval.releasedAt,
    revert: revertReadout(approval.revert),
  };
}

/** The stored ISO timestamps become the API's Date scalar; the evidence stays internal. */
function revertReadout(stored: ModuleBuild["revert"]) {
  const parsed = releaseRevert.safeParse(stored);
  if (!parsed.success) return null;
  const { requestedBy, requestedAt, refusal, revertedAt } = parsed.data;
  return {
    requestedBy,
    requestedAt: new Date(requestedAt),
    refusal,
    revertedAt: revertedAt === null ? null : new Date(revertedAt),
  };
}

/** Only the failure code, module and migration tags reach the owner, never SQLSTATE or journal. */
function releaseFailureReadout({ failure, failedMigration: stored }: ModuleBuild) {
  const known = RELEASE_FAILURES.find((code) => code === failure);
  if (!known) return null;
  const migration = failedMigration.safeParse(stored);
  return {
    failure: known,
    failedMigration: migration.success
      ? { moduleId: migration.data.moduleId, migrations: migration.data.migrations }
      : null,
  };
}
