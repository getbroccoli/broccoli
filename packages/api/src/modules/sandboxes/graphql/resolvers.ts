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
  SANDBOX_SLOTS,
  type SandboxService,
  slotOrigin,
} from "../../../core/sandboxes";
import { buildApprovalResolvers } from "./buildApprovalResolvers";

const REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;
const LIVE_ONLY = "Sandboxes run only on live.";

/** Live's sandboxes as Settings reaches them; null in a sandbox, which has none. */
export type SandboxesOfLive = {
  /** Null where live serves no slot: the owner then sees its slot not set up. */
  service: SandboxService | null;
  /** Live's release, which every new sandbox runs. */
  release: string;
  approvals: BuildApprovals;
} | null;

export interface SandboxesOverviewParent {
  release: string;
  lifecycle(): Promise<SandboxesOverview>;
}

export function createResolvers(live: SandboxesOfLive): Resolvers {
  const buildResolvers = buildApprovalResolvers(live?.approvals);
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
    sandbox: await service().read(ctx, sandboxId),
  });
  const lifecycle = perRequest((context) => {
    let overview: Promise<SandboxesOverview> | undefined;
    const load = async () => {
      if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
      const ctx = context.getActor();
      if (live.service) return live.service.overview(ctx, context.publicOrigin);
      return notSetUp(ctx, live.release, await context.publicOrigin());
    };
    return { get: () => (overview ??= load()) };
  });

  return {
    ...buildResolvers,
    Query: {
      sandboxes: (_parent, _args, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        requireSandboxCaller(context.getActor());
        return { release: live.release, lifecycle: () => lifecycle(context).get() };
      },
      previewSettings: (_parent, _args, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        const ctx = context.getActor();
        return live.service ? live.service.previewSettings(ctx) : slotlessPreviewSettings(ctx);
      },
      storedSandbox: async (_parent, { id }, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        const ctx = context.getActor();
        if (!live.service) {
          requireSandboxCaller(ctx);
          return null;
        }
        try {
          return await live.service.read(ctx, id);
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
    },
    SandboxesOverview: {
      ...buildResolvers.SandboxesOverview,
      slots: async (overview) => (await overview.lifecycle()).slots,
      items: async (overview) => (await overview.lifecycle()).items,
      packages: async (overview) => (await overview.lifecycle()).packages,
      preview: async (overview, _args, context) => {
        const ctx = context.getActor();
        const { items } = await overview.lifecycle();
        const sandbox = items.find((item) => item.createdByAgent);
        if (!sandbox) return null;
        const facts = await approvalsOf().previewFacts(ctx, sandbox.id);
        return {
          id: sandbox.id,
          sandbox,
          agentOfName: sandbox.createdBy,
          ...facts,
          markedReady: sandbox.readyDigest === facts.buildDigest,
          // shortcut: no ready timestamp is stored, so it stays null until one is.
          readyAt: null,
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
          return await live.service.read(ctx, id);
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
    },
    SandboxMutations: {
      ...buildResolvers.SandboxMutations,
      setPreviewLiveCopy: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SetPreviewLiveCopyPayload"]>(
          async () => ({ settings: await service().setPreviewLiveCopy(context.getActor(), input) }),
          REFUSALS,
        ),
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
      stopSandbox: (_parent, { id }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().stop(ctx, { sandboxId: id });
          return changed(ctx, id);
        }),
      deleteSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["DeleteSandboxPayload"]>(async () => {
          await service().delete(context.getActor(), { sandboxId: id });
          return { sandboxId: id };
        }, REFUSALS),
      openSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["OpenSandboxPayload"]>(() => {
          const browser = graphqlBrowserSession(context);
          return browser?.sessionId
            ? service().reviews.open(context.getActor(), {
                ...browser,
                sandboxId: id,
                publicOrigin: context.publicOrigin,
              })
            : service().openTicket(context.getActor(), { sandboxId: id }, context.publicOrigin);
        }, REFUSALS),
    },
  };
}

/** Live without a slot holds no copy, so the owner reads it off; the service's own owner gate refuses the rest. */
function slotlessPreviewSettings(ctx: SecurityContext) {
  requireBuildOwner(ctx, "Only the owner can change how previews use live data.");
  return { liveCopy: false };
}

/** The overview where live serves no slot, behind the same owner gate as the service's. */
function notSetUp(ctx: SecurityContext, release: string, origin: string) {
  requireSandboxCaller(ctx);
  return {
    release,
    slots: SANDBOX_SLOTS.map((slot) => ({
      slot,
      url: slotOrigin(origin, slot),
      readout: "SLOT_NOT_SET_UP" as const,
      sharedSite: false,
    })),
    items: [],
    packages: [],
  };
}
