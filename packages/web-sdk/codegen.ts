import type { CodegenConfig } from "@graphql-codegen/cli";

import { documentsOutput, schemaTypesOutput } from "./codegen/index";

const config: CodegenConfig = {
  // The API's core schema, without optional modules.
  schema: "node_modules/@broccoli/api/schema.gen.graphql",
  documents: "src/**/*.graphql",
  generates: {
    // The core schema's types, for modules and the SDK's own components.
    ...schemaTypesOutput("src/graphql/coreSchema.gen.ts"),
    // The SDK's own components' documents.
    ...documentsOutput("src/__generated__/"),
  },
};

export default config;
