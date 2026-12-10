import DataLoader from "dataloader";
import { ApplicationError } from "@getbroccoli/sdk";
import type { PageArgs } from "@getbroccoli/sdk/db";
import { type GraphqlContext, mutationPayload } from "@getbroccoli/sdk/graphql";

import { perRequest, type ResolversTypes, stopAfterReleaseResponse } from "../../../core/graphql";
import {
  type BuildApprovals,
  failedMigration,
  type ModuleBuild,
  PreviewChangedError,
  publishOutcomeOf,
  RELEASE_FAILURES,
  releaseRevert,
  requireBuildOwner,
  type ReleaseRevertPreview,
  type SandboxBuild,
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
      lastPublishAttempt: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        releaseAttemptOf((await request(context).overview.load("attempt")).readback.attempt),
      publishAttempts: async (
        _parent: unknown,
        { first, after }: { first?: number | null; after?: string | null },
        context: GraphqlContext,
      ) => {
        const { page } = await request(context).overview.load({ first: first ?? undefined, after });
        return {
          ...page!,
          edges: page!.edges.map((edge) => ({ ...edge, node: releaseAttemptOf(edge.node)! })),
        };
      },
      autoPublish: (_parent: unknown, _args: unknown, context: GraphqlContext) => {
        requireBuildOwner(context.getActor(), "Only the owner can review publishing.");
        return false;
      },
      releaseRefusal: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).overview.load("eligibility")).readback.refusal,
      revertPreview: async (
        _parent: unknown,
        { releaseId }: { releaseId: string },
        context: GraphqlContext,
      ) => service().revertPreview(context.getActor(), releaseId),
    },
    SandboxBuildContents: {
      packages: ({ packages }: SandboxBuild, _args: unknown, context: GraphqlContext) =>
        Promise.all(packages.map((digest) => request(context).packages.load(digest))),
    },
    SandboxBuildReleaseAttempt: {
      requestedBy: (
        { requestedBy }: Pick<ReleaseAttemptParent, "requestedBy">,
        _args: unknown,
        context: GraphqlContext,
      ) => displayName(requestedBy, context),
      requestedByViewer: (
        { requestedBy }: Pick<ReleaseAttemptParent, "requestedBy">,
        _args: unknown,
        context: GraphqlContext,
      ) => requestedBy === context.getActor().user?.userId,
    },
    SandboxReleaseRevertPreview: {
      release: (preview: ReleaseRevertPreview) => {
        const attempt = releaseAttemptOf(preview.release);
        if (!attempt) throw new Error("Revert preview has no persisted release attempt");
        return attempt;
      },
    },
    SandboxMutations: {
      publishVersion: async (
        _parent: unknown,
        { input }: { input: Parameters<BuildApprovals["publishVersion"]>[1] },
        context: GraphqlContext,
      ) => {
        try {
          return await mutationPayload<ResolversTypes["SandboxVersionPublishPayload"]>(async () => {
            const result = await service().publishVersion(context.getActor(), input);
            const attempt = releaseAttemptOf(result.attempt);
            if (!attempt) throw new Error("Publish request has no persisted attempt");
            if (result.created) {
              stopAfterReleaseResponse(context, {
                buildId: attempt.buildId,
                releaseId: attempt.id,
              });
            }
            return { attempt };
          }, REFUSALS);
        } catch (error) {
          if (!(error instanceof PreviewChangedError)) throw error;
          return {
            error: { __typename: "SandboxPreviewChangedError" as const, message: error.message },
          };
        }
      },
      setAutoPublish: (_parent: unknown, _args: unknown, context: GraphqlContext) => {
        requireBuildOwner(context.getActor(), "Only the owner can change publishing.");
        return {
          error: {
            __typename: "ConflictError" as const,
            message: "Publishing by the agent isn’t available yet.",
          },
        };
      },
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
              buildId: attempt.buildId,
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

/** A publish attempt as its fields resolve it. */
export type ReleaseAttemptParent = NonNullable<ReturnType<typeof releaseAttemptOf>>;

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
    buildId: approval.id,
    build: approval.build,
    sandboxRunId: approval.testedInRun,
    buildDigest: approval.buildDigest,
    module: approval.module,
    version: approval.version,
    outcome: publishOutcomeOf({
      phase,
      revert: releaseRevert.safeParse(approval.revert).data ?? null,
    }),
    requestedByAgent: approval.requestedByAgent,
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
