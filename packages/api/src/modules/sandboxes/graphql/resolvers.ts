import { ApplicationError } from "@broccoli/sdk";
import { mutationPayload } from "@broccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type { SandboxService } from "../../../core/sandboxes";

const REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;

/** The owner's sandbox Settings; null `sandboxes` is a sandbox itself, which has none. */
export function createResolvers(sandboxes: SandboxService | null): Resolvers {
  const service = (): SandboxService => {
    if (!sandboxes) throw new ApplicationError("UNAVAILABLE", "Sandboxes run only on live.");
    return sandboxes;
  };
  const payload = (run: () => Promise<{ sandbox: ResolversTypes["StoredSandbox"] }>) =>
    mutationPayload<ResolversTypes["SandboxPayload"]>(run, REFUSALS);

  return {
    Query: {
      sandboxes: (_parent, _args, context) =>
        service().overview(context.getActor(), context.publicOrigin),
      storedSandbox: async (_parent, { id }, context) => {
        try {
          return await service().read(context.getActor(), id);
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
          const actor = context.getActor();
          const { sandboxId } = await service().start(actor, { ...input, slot: "PEOPLE" });
          return { sandbox: await service().read(actor, sandboxId) };
        }),
      stopSandbox: (_parent, { id }, context) =>
        payload(async () => {
          const actor = context.getActor();
          await service().stop(actor, { sandboxId: id });
          return { sandbox: await service().read(actor, id) };
        }),
      openSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["OpenSandboxPayload"]>(
          () => service().openTicket(context.getActor(), { sandboxId: id }, context.publicOrigin),
          REFUSALS,
        ),
    },
  };
}
