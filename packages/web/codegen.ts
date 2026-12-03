import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput } from "@broccoli/web-sdk/codegen";

const config: CodegenConfig = {
  // Introspection is off, so the schema comes from the API's and the modules' SDL files.
  schema: "../{api,module-*}/src/**/*.graphql",
  documents: "src/**/*.graphql",
  ignoreNoDocuments: true,
  generates: { ...documentsOutput("src/__generated__/"), ...cacheOutputs("src/__generated__/") },
};

export default config;
