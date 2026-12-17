import { mutationPayload } from "@getbroccoli/sdk/graphql";
import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type { Company, CompanyService } from "../app";
import { logoUrl } from "../http";

export function createResolvers(company: CompanyService): Resolvers {
  return {
    Query: {
      company: async (_parent, _args, context) =>
        toGraphql(await company.getCompany(context.getActor())),
    },
    Company: {
      currency: (view, _args, context) => {
        context.getActor().requireSetupAccess("MANAGE_WORKSPACE");
        return view.currency;
      },
    },
    Mutation: {
      company: () => ({}),
    },
    CompanyMutations: {
      update: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["CompanyUpdatePayload"]>(async () => {
          return { company: toGraphql(await company.update(context.getActor(), input)) };
        }, ["INVALID_INPUT"]),
      setCurrency: (_parent, { currency }, context) =>
        mutationPayload<ResolversTypes["CompanySetCurrencyPayload"]>(async () => {
          return { company: toGraphql(await company.setCurrency(context.getActor(), currency)) };
        }, ["INVALID_INPUT"]),
      removeLogo: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["CompanyMutationPayload"]>(async () => {
          return { company: toGraphql(await company.removeLogo(context.getActor())) };
        }),
    },
  };
}

function toGraphql({ name, currency, suggestedName, logoFileId }: Company) {
  return {
    id: "company",
    name,
    currency,
    suggestedName,
    logoUrl: logoFileId && logoUrl(logoFileId),
  };
}
