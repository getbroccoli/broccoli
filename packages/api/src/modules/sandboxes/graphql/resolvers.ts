import { ApplicationError } from "@broccoli/sdk";
import { mutationPayload } from "@broccoli/sdk/graphql";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import {
  requireSandboxCaller,
  SANDBOX_SLOTS,
  type SandboxPackage,
  type SandboxService,
  slotOrigin,
} from "../../../core/sandboxes";

const REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;
const LIVE_ONLY = "Sandboxes run only on live.";

/** Live's sandboxes as Settings reaches them; null in a sandbox, which has none. */
export type SandboxesOfLive = {
  /** Null where live serves no slot: the owner then sees both slots not set up. */
  service: SandboxService | null;
  /** Live's release, which every new sandbox runs. */
  release: string;
} | null;

export function createResolvers(live: SandboxesOfLive): Resolvers {
  const service = (): SandboxService => {
    if (!live?.service) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
    return live.service;
  };
  const payload = (run: () => Promise<{ sandbox: ResolversTypes["StoredSandbox"] }>) =>
    mutationPayload<ResolversTypes["SandboxPayload"]>(run, REFUSALS);
  const changed = async (ctx: SecurityContext, sandboxId: string) => ({
    sandbox: await service().read(ctx, sandboxId),
  });

  return {
    Query: {
      sandboxes: async (_parent, _args, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        const ctx = context.getActor();
        if (!live.service) return notSetUp(ctx, live.release, await context.publicOrigin());
        const overview = await live.service.overview(ctx, context.publicOrigin);
        const packages = await live.service.listPackages(ctx);
        return { ...overview, packages: packages.map(packageChoiceOf) };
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
    Mutation: {
      sandboxes: () => ({}),
    },
    SandboxMutations: {
      createSandbox: (_parent, { input }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          const { sandboxId } = await service().start(ctx, {
            name: input.name,
            startingData: input.startingData,
            packageIds: input.packageIds ?? [],
            replaceRunId: input.replaceRunId ?? undefined,
            slot: "PEOPLE",
          });
          return changed(ctx, sandboxId);
        }),
      restartSandbox: (_parent, { input }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().startStored(ctx, {
            sandboxId: input.id,
            packageIds: input.packageIds ?? undefined,
            replaceRunId: input.replaceRunId ?? undefined,
          });
          return changed(ctx, input.id);
        }),
      resetSandbox: (_parent, { id }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().reset(ctx, { sandboxId: id });
          return changed(ctx, id);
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
        mutationPayload<ResolversTypes["OpenSandboxPayload"]>(
          () => service().openTicket(context.getActor(), { sandboxId: id }, context.publicOrigin),
          REFUSALS,
        ),
    },
  };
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
    })),
    items: [],
    packages: [],
  };
}

function packageChoiceOf(entry: SandboxPackage) {
  return {
    id: entry.packageId,
    module: entry.module,
    version: entry.version,
    digest: entry.digest,
    submittedAt: entry.submittedAt,
    submittedBy: entry.submittedBy.displayName,
  };
}
