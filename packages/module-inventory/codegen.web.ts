import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput, schemaTypesOutput } from "@getbroccoli/web-sdk/codegen";

const config: CodegenConfig = {
  // Inventory adds no SDL of its own: the labels screen reads the API's core schema.
  schema: ["node_modules/@getbroccoli/api/schema.gen.graphql"],
  documents: "web/**/*.graphql",
  // The labels screen's typed documents, schema types and Apollo cache settings.
  generates: {
    ...documentsOutput("web/__generated__/"),
    ...schemaTypesOutput("web/__generated__/schema.ts"),
    ...cacheOutputs("web/__generated__/"),
  },
};

export default config;
