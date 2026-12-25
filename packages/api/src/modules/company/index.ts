import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { createCompanyService, type CompanyService } from "./app";
import { createBrandLookup } from "../../integrations/brandLookup";
import { createResolvers } from "./graphql";
import { logoFileOperations } from "./logoFileOperations";
import { logoRouter } from "./http";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createCompanyService } from "./app";

// Public types.

/** The company service, built once and shared by the company module and the invites that name the company. */
export function createCompany({
  brandLookupUrl,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  brandLookupUrl: string | null;
}): CompanyService {
  return createCompanyService({ ...dependencies, brandLookup: createBrandLookup(brandLookupUrl) });
}

/** The company the instance belongs to: its name, suggested during setup, and its logo. */
export function companyModule(company: CompanyService): BuiltInModuleManifest {
  return {
    name: "company",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(company),
    events: {
      "instance.owner_claimed": (owner) =>
        company.detectCompanyNameAndLogo(PrincipalSecurityContext.system(), owner),
    },
    router: (resolveSecurity) => logoRouter(company, resolveSecurity),
    fileOperations: () => logoFileOperations(company),
  };
}
