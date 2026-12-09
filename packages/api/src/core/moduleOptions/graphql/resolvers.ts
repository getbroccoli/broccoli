import { mutationPayload } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { RecordHistoryReaderService } from "../../records";
import type { ModuleOptionsService } from "../app";

export function createResolvers(
  service: ModuleOptionsService,
  history: RecordHistoryReaderService,
): Resolvers {
  return {
    Query: {
      moduleOptions: (_parent, _args, context) => service.list(context.getActor()),
    },
    ModuleOptions: {
      history: ({ id }, { first, after }, context) =>
        history.readHistory(context.getActor(), "module_options", id, { first, after }),
    },
    ModuleOption: {
      __resolveType: ({ kind }) => (kind === "text" ? "TextModuleOption" : "IntegerModuleOption"),
    },
    TextModuleOption: { defaultValue: (option) => option.default },
    IntegerModuleOption: { defaultValue: (option) => option.default },
    Mutation: {
      moduleOptions: () => ({}),
    },
    ModuleOptionsMutations: {
      update: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ModuleOptionsUpdatePayload"]>(
          async () => ({
            moduleOptions: await service.update(context.getActor(), {
              moduleId: input.moduleId,
              values: input.valuesJson,
            }),
          }),
          ["INVALID_INPUT", "CONFLICT"],
        ),
    },
  };
}
