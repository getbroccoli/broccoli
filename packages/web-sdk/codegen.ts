import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  generates: {
    // The core schema's types, as the web reads them: the API's own, without optional modules.
    "src/graphql/coreSchema.gen.ts": {
      schema: "node_modules/@broccoli/api/schema.gen.graphql",
      plugins: ["typescript"],
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        // Dates stay strings on the web, as in the app's own generated types.
        scalars: { Date: "string", DateTime: "string" },
      },
    },
  },
};

export default config;
