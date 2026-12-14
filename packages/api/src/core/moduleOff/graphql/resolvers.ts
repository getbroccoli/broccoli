import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import { type Resolvers, type ResolversTypes, stopAfterResponse } from "../../graphql";
import type { ModuleOffService, ModuleSwitch } from "../app";

const SWITCH_REFUSALS = ["CONFLICT", "NOT_FOUND"] as const;

export function createResolvers(service: ModuleOffService): Resolvers {
  const switchPayload = (
    context: Parameters<typeof stopAfterResponse>[0],
    run: () => Promise<ModuleSwitch>,
  ) =>
    mutationPayload<ResolversTypes["OptionalModulePayload"]>(async () => {
      const { optionalModule, changed } = await run();
      if (changed) stopAfterResponse(context, { moduleId: optionalModule.moduleId });
      return { optionalModule };
    }, SWITCH_REFUSALS);

  return {
    Query: {
      optionalModules: (_parent, _args, context) => service.list(context.getActor()),
    },
    OptionalModule: { origin: ({ origin }) => toEnum(origin) },
    ModuleOff: {
      cause: ({ cause }) => toEnum(cause),
      reason: ({ reason }) => (reason ? toEnum(reason) : null),
    },
    Mutation: { optionalModules: () => ({}) },
    OptionalModulesMutations: {
      turnOff: (_parent, { moduleId }, context) =>
        switchPayload(context, () => service.turnOff(context.getActor(), moduleId)),
      turnOn: (_parent, { moduleId }, context) =>
        switchPayload(context, () => service.turnOn(context.getActor(), moduleId)),
    },
  };
}
