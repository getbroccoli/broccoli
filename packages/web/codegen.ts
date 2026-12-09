import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput } from "@getbroccoli/web-sdk/codegen";

const config: CodegenConfig = {
  // Introspection is off, so the schema comes from the API's SDL files: the core, without modules.
  schema: "../api/src/**/*.graphql",
  documents: "src/**/*.graphql",
  ignoreNoDocuments: true,
  generates: { ...documentsOutput("src/__generated__/"), ...cacheOutputs("src/__generated__/") },
};

export default config;
