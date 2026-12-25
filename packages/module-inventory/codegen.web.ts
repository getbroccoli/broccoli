import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput, schemaTypesOutput } from "../web-sdk/codegen/index";

const config: CodegenConfig = {
  // Inventory adds no SDL of its own: its own screens read the API's core schema.
  schema: ["node_modules/@getbroccoli/api/schema.gen.graphql"],
  documents: "web/**/*.graphql",
  // Those screens' typed documents, schema types and Apollo cache settings.
  generates: {
    ...documentsOutput("web/__generated__/"),
    ...schemaTypesOutput("web/__generated__/schema.ts"),
    ...cacheOutputs("web/__generated__/"),
  },
};

export default config;
