import { ApplicationError } from "@getbroccoli/sdk";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  graphqlBrowserSession,
  perRequest,
  type Resolvers,
  type ResolversTypes,
} from "../../../core/graphql";
import {
  OWNER_RESTART_REFUSAL,
  requireBuildOwner,
  requireSandboxCaller,
  type BuildApprovals,
  type SandboxesOverview,
  type SandboxService,
  type SandboxSummary,
} from "../../../core/sandboxes";
import { buildApprovalResolvers } from "./buildApprovalResolvers";

const REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;
const LIVE_ONLY = "Sandboxes run only on live.";

/** The person who built a sandbox, by their user id: their employee's name, else their account's; the employees module fills it. */
export type CreatorNames = (
  ctx: SecurityContext,
  userIds: readonly string[],
) => Promise<Map<string, string>>;

/** Live's sandboxes as Settings reaches them; null in a sandbox, which has none. */
export type SandboxesOfLive = {
  /** Null where live serves no slot: the owner then sees its slot not set up. */
  service: SandboxService | null;
  /** Live's release, which every new sandbox runs. */
  release: string;
  /** Live's app menu paths, which a preview's landing page must add to. */
  appMenuPaths: readonly string[];
  approvals: BuildApprovals;
  /** Names creators by their employee; without it they are named by their account. */
  creatorNames?: CreatorNames;
} | null;

export interface SandboxesOverviewParent {
  lifecycle(): Promise<SandboxesOverview>;
}

export function createResolvers(live: SandboxesOfLive): Resolvers {
  const buildResolvers = buildApprovalResolvers(live?.approvals);
  const liveMenuPaths = live?.appMenuPaths ?? [];
  const approvalsOf = (): BuildApprovals => {
    if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
    return live.approvals;
  };
  const service = (): SandboxService => {
    if (!live?.service) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
    return live.service;
  };
  const payload = (run: () => Promise<{ sandbox: ResolversTypes["StoredSandbox"] }>) =>
    mutationPayload<ResolversTypes["SandboxPayload"]>(run, REFUSALS);
  const changed = async (ctx: SecurityContext, sandboxId: string) => ({
    sandbox: await namedCreator(live, ctx, await service().read(ctx, sandboxId)),
  });
  const lifecycle = perRequest((context) => {
    let overview: Promise<SandboxesOverview> | undefined;
    const load = async () => {
      if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
      const ctx = context.getActor();
      if (live.service) return live.service.overview(ctx);
      requireSandboxCaller(ctx);
      return { items: [] };
    };
    return { get: () => (overview ??= load()) };
  });

  return {
    ...buildResolvers,
    Query: {
      sandboxes: (_parent, _args, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        requireSandboxCaller(context.getActor());
        return { lifecycle: () => lifecycle(context).get() };
      },
    },
    SandboxesOverview: {
      ...buildResolvers.SandboxesOverview,
      preview: async (overview, _args, context) => {
        const ctx = context.getActor();
        const { items } = await overview.lifecycle();
        const found = items.find((item) => item.createdByAgent);
        if (!found) return null;
        const sandbox = await namedCreator(live, ctx, found);
        const facts = await approvalsOf().previewFacts(ctx, sandbox.id);
        const markedReady = sandbox.readyDigest === facts.buildDigest;
        return {
          id: sandbox.id,
          sandbox,
          agentOfName: sandbox.createdBy,
          ...facts,
          markedReady,
          note: markedReady ? sandbox.readyNote : null,
          readyAt: markedReady ? sandbox.readyAt : null,
        };
      },
    },
    Mutation: {
      sandboxes: () => ({}),
    },
    SandboxBuildReleaseAttempt: {
      ...buildResolvers.SandboxBuildReleaseAttempt,
      sandbox: async ({ sandboxRunId }, _args, context) => {
        const ctx = context.getActor();
        const id = await approvalsOf().sandboxIdOfRun(ctx, sandboxRunId);
        if (!id || !live?.service) return null;
        try {
          return await namedCreator(live, ctx, await live.service.read(ctx, id));
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
    },
    SandboxMutations: {
      ...buildResolvers.SandboxMutations,
      restartSandbox: (_parent, { input }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          // Settings restarts as the owner; an agent restarts its preview through its own tools.
          requireBuildOwner(ctx, OWNER_RESTART_REFUSAL);
          await service().startStored(ctx, {
            sandboxId: input.id,
            replaceRunId: input.replaceRunId ?? undefined,
          });
          return changed(ctx, input.id);
        }),
      openSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["OpenSandboxPayload"]>(async () => {
          const browser = graphqlBrowserSession(context);
          const opened = browser?.sessionId
            ? await service().reviews.open(context.getActor(), {
                ...browser,
                sandboxId: id,
                publicOrigin: context.publicOrigin,
                liveMenuPaths,
              })
            : await service().openTicket(
                context.getActor(),
                { sandboxId: id },
                context.publicOrigin,
              );
          return opened.url === null
            ? { url: null, preparing: true }
            : { url: opened.url, preparing: false };
        }, REFUSALS).then((payload) => ({ ...payload, preparing: payload.preparing === true })),
    },
  };
}

/** The sandbox's creator named by their employee, when the employees module fills that in. */
async function namedCreator(
  live: SandboxesOfLive,
  ctx: SecurityContext,
  sandbox: SandboxSummary,
): Promise<SandboxSummary> {
  const name = (await live?.creatorNames?.(ctx, [sandbox.createdByUserId]))?.get(
    sandbox.createdByUserId,
  );
  return name === undefined ? sandbox : { ...sandbox, createdBy: name };
}
