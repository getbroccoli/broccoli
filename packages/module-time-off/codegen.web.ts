import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput, schemaTypesOutput } from "@getbroccoli/web-sdk/codegen";

const config: CodegenConfig = {
  // Time off's SDL on the schema it extends: the API's own, without optional modules.
  schema: ["node_modules/@getbroccoli/api/schema.gen.graphql", "src/**/*.graphql"],
  documents: "web/**/*.graphql",
  // Its screens' typed documents, schema types and Apollo cache settings.
  generates: {
    ...documentsOutput("web/__generated__/"),
    ...schemaTypesOutput("web/__generated__/schema.ts"),
    ...cacheOutputs("web/__generated__/"),
  },
};

export default config;
