import DataLoader from "dataloader";
import { ApplicationError } from "@broccoli/sdk";
import { type GraphqlContext, mutationPayload } from "@broccoli/sdk/graphql";

import { perRequest, type ResolversTypes, stopAfterReleaseResponse } from "../../../core/graphql";
import {
  type BuildApprovals,
  type ModuleBuild,
  type SandboxBuild,
  type SandboxRunState,
} from "../../../core/sandboxes";

const REFUSALS = ["CONFLICT", "NOT_FOUND", "UNAVAILABLE"] as const;

/** Adds owner-only build reads and actions beside the sandbox lifecycle. */
export function buildApprovalResolvers(approvals: BuildApprovals | undefined) {
  const service = () => {
    if (!approvals) throw new ApplicationError("UNAVAILABLE", "Sandboxes run only on live.");
    return approvals;
  };
  const request = perRequest((context) => {
    const ctx = context.getActor();
    let releaseReadback: ReturnType<BuildApprovals["releaseReadback"]> | undefined;
    return {
      release: () => (releaseReadback ??= service().releaseReadback(ctx)),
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
  const displayName = async (id: string, context: GraphqlContext) => {
    const person = await request(context).people.load(id);
    return person?.name || person?.email || "Former owner";
  };
  return {
    SandboxesOverview: {
      liveBuild: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).release()).liveBuild ?? service().liveBuild(context.getActor()),
      activeRelease: async (_parent: unknown, _args: unknown, context: GraphqlContext) => {
        const { confirmed } = await request(context).release();
        return confirmed?.phase === "RELEASED" ? releaseAttemptOf(confirmed) : null;
      },
      approvedBuilds: (
        _parent: unknown,
        { first, after }: { first?: number | null; after?: string | null },
        context: GraphqlContext,
      ) => service().approvals(context.getActor(), { first: first ?? undefined, after }),
      releaseRefusal: async (_parent: unknown, _args: unknown, context: GraphqlContext) =>
        (await request(context).release()).refusal,
      releaseAttempt: async (
        _parent: unknown,
        { approvedBuildId }: { approvedBuildId?: string | null },
        context: GraphqlContext,
      ) => {
        return releaseAttemptOf(
          approvedBuildId == null
            ? (await request(context).release()).attempt
            : await service().releaseAttempt(context.getActor(), approvedBuildId),
        );
      },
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
      canRelease: async (approval: ModuleBuild, _args: unknown, context: GraphqlContext) =>
        (await request(context).release()).canRequest(approval),
      releaseAttempt: releaseAttemptOf,
    },
    SandboxBuildReleaseAttempt: {
      requestedBy: (
        { requestedBy }: Pick<NonNullable<ReturnType<typeof releaseAttemptOf>>, "requestedBy">,
        _args: unknown,
        context: GraphqlContext,
      ) => displayName(requestedBy, context),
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
    },
  };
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
  return {
    id: approval.releaseId,
    approval,
    phase,
    refusal,
    requestedBy: approval.releaseRequestedBy,
    requestedAt: approval.releaseRequestedAt,
    releasedAt: approval.releasedAt,
  };
}
