import type { CodegenConfig } from "@graphql-codegen/cli";

import { documentsOutput } from "./codegen/index";

const config: CodegenConfig = {
  // The API's core schema, without optional modules.
  schema: "node_modules/@broccoli/api/schema.gen.graphql",
  documents: "src/**/*.graphql",
  generates: {
    // The core schema's types, as the web reads them, for modules and the SDK's own components.
    "src/graphql/coreSchema.gen.ts": {
      plugins: ["typescript"],
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        // Dates stay strings on the web, as in the generated documents.
        scalars: { Date: "string", DateTime: "string" },
      },
    },
    // The SDK's own components' documents.
    ...documentsOutput("src/__generated__/"),
  },
};

export default config;
